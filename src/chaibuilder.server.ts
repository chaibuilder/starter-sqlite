import { AsyncLocalStorage } from 'node:async_hooks'
import config from '@/chaibuilder.config'
import {
  getRequestOrigin,
  scopesToDelegatedPermissions,
  type HeadersLike,
  type McpOAuthScope,
} from '@/lib/mcp-oauth/constants'
import { verifyOAuthAccessToken } from '@/lib/mcp-oauth/store'
import { extractBearerToken, isOAuthAccessToken } from '@/lib/mcp-oauth/validation'
import {
  getRegisteredChaiContextResolver,
  resolveChaiAppUserAccess,
  setChaiContextResolver,
} from 'chaipro/nextjs/server'
import { createPayloadChaiBuilder, resolveAppId } from 'chaipro/payload'
import type { ChaiIncomingRequest } from 'chaipro/nextjs/server'

export type McpRequestAuthState = {
  authMethod: 'oauth' | 'payload'
  oauthError?: 'invalid' | 'revoked' | 'expired' | 'wrong_app' | 'not_member'
  clientId?: string
  tokenId?: string
  scopes?: McpOAuthScope[]
}

const mcpAuthScope = new AsyncLocalStorage<{ allowOAuthToken: boolean }>()
const mcpRequestAuthStates = new WeakMap<HeadersLike, McpRequestAuthState>()

/**
 * The ChaiBuilder server handle for this app. Every server entry point imports `getChaiBuilder`
 * from here; creating the handle is what registers the request context, so there is no
 * separate registration step to forget.
 *
 * Everything the context needs comes from Payload: identity from the auth cookie or
 * `Authorization` header, tenant from `CHAIBUILDER_APP_KEY`, draft state, and the site origin.
 * What a user may do comes from their `app_users` membership — a Payload login by itself grants
 * no builder access.
 */
const payloadBuilder = createPayloadChaiBuilder(config)
const payloadContextResolver = getRegisteredChaiContextResolver()

if (payloadContextResolver) {
  setChaiContextResolver(async (args) => {
    const scope = mcpAuthScope.getStore()
    const request = args.request

    // Only accept MCP OAuth access tokens (`cb_at_...`) on the `/api/mcp` surface.
    // Non-MCP routes never run inside `mcpAuthScope` and stay strictly on Payload auth.
    if (scope?.allowOAuthToken && request) {
      const bearer = extractBearerToken(request)
      if (isOAuthAccessToken(bearer)) {
        const appId = await resolveAppId()
        const siteUrl = getRequestOrigin(request)
        const verified = await verifyOAuthAccessToken(bearer, appId)

        if (!verified.ok) {
          mcpRequestAuthStates.set(request.headers, {
            authMethod: 'oauth',
            oauthError: verified.reason,
          })
          return {
            appId,
            siteUrl,
            draft: true,
            userId: null,
          }
        }

        const access = await resolveChaiAppUserAccess({
          appId,
          userId: verified.token.userId,
        })

        if (!access) {
          mcpRequestAuthStates.set(request.headers, {
            authMethod: 'oauth',
            oauthError: 'not_member',
            clientId: verified.token.clientId,
            tokenId: verified.token.tokenId,
          })
          return {
            appId,
            siteUrl,
            draft: true,
            userId: verified.token.userId,
          }
        }

        mcpRequestAuthStates.set(request.headers, {
          authMethod: 'oauth',
          clientId: verified.token.clientId,
          tokenId: verified.token.tokenId,
          scopes: verified.token.scopes,
        })

        return {
          appId,
          siteUrl,
          draft: true,
          userId: verified.token.userId,
          role: access.role,
          permissions: access.permissions,
          delegatedPermissions: scopesToDelegatedPermissions(verified.token.scopes),
          surface: 'mcp',
        }
      }

      mcpRequestAuthStates.set(request.headers, { authMethod: 'payload' })
    }

    return payloadContextResolver(args)
  })
}

export const { getChaiBuilder } = payloadBuilder

/**
 * Resolves a ChaiBuilder instance for an incoming `/api/mcp` request. Accepts both
 * OAuth 2.1 Bearer access tokens (`cb_at_...`) and Payload API keys / JWTs.
 */
export function getMcpChaiBuilder(request: ChaiIncomingRequest) {
  return mcpAuthScope.run({ allowOAuthToken: true }, () =>
    payloadBuilder.getChaiBuilder({}, request),
  )
}

/** Diagnostic / audit metadata recorded while authenticating an `/api/mcp` request. */
export function getMcpRequestAuthState(request: Request): McpRequestAuthState | undefined {
  return mcpRequestAuthStates.get(request.headers)
}
