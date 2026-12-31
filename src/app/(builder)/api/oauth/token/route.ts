import '@/chaibuilder.server'
import {
  getRequestOrigin,
  oauthCorsPreflightResponse,
  oauthErrorResponse,
  oauthJsonResponse,
} from '@/lib/mcp-oauth/constants'
import {
  authenticateOAuthClient,
  consumeAuthorizationCode,
  consumeRefreshToken,
  issueTokenPair,
  revokeTokenFamily,
} from '@/lib/mcp-oauth/store'
import { isResourceAllowed, parseClientCredentials } from '@/lib/mcp-oauth/validation'
import { resolveChaiAppUserAccess } from 'chaipro/nextjs/server'

export const dynamic = 'force-dynamic'

async function parseTokenBody(request: Request): Promise<Record<string, string> | null> {
  const contentType = request.headers.get('content-type')?.toLowerCase() ?? ''
  const raw = await request.text()
  if (!raw.trim()) return {}

  if (contentType.includes('application/json')) {
    try {
      const parsed = JSON.parse(raw)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
      const out: Record<string, string> = {}
      for (const [key, value] of Object.entries(parsed)) {
        if (typeof value === 'string') out[key] = value
      }
      return out
    } catch {
      return null
    }
  }

  const params = new URLSearchParams(raw)
  const out: Record<string, string> = {}
  for (const [key, value] of params.entries()) {
    out[key] = value
  }
  return out
}

/**
 * OAuth 2.1 Token Endpoint supporting `authorization_code` (with mandatory PKCE S256)
 * and `refresh_token` (with rotation and reuse detection).
 */
export async function POST(request: Request) {
  const body = await parseTokenBody(request)
  if (!body) {
    return oauthErrorResponse('invalid_request', 'Malformed token request body.', 400)
  }

  const creds = parseClientCredentials(request, body)
  const auth = await authenticateOAuthClient(creds.clientId, creds.clientSecret)
  if (!auth.ok) {
    const status = creds.authMethod === 'client_secret_basic' ? 401 : 400
    const extraHeaders =
      status === 401 ? { 'WWW-Authenticate': 'Basic realm="chaibuilder-mcp"' } : undefined
    return oauthErrorResponse('invalid_client', auth.description, status, extraHeaders)
  }

  const { client } = auth
  const grantType = body.grant_type
  const origin = getRequestOrigin(request)

  if (body.resource && !isResourceAllowed(body.resource, origin)) {
    return oauthErrorResponse(
      'invalid_target',
      'The requested resource is not served by this MCP endpoint.',
      400,
    )
  }

  try {
    if (grantType === 'authorization_code') {
      if (!client.grantTypes.includes('authorization_code')) {
        return oauthErrorResponse(
          'unauthorized_client',
          'Client is not authorized for authorization_code grant.',
          400,
        )
      }

      const code = body.code?.trim()
      const codeVerifier = body.code_verifier?.trim()
      if (!code || !codeVerifier) {
        return oauthErrorResponse(
          'invalid_request',
          'code and code_verifier are required for authorization_code grant.',
          400,
        )
      }

      const consumed = await consumeAuthorizationCode({
        code,
        clientId: client.clientId,
        redirectUri: body.redirect_uri,
        codeVerifier,
        resource: body.resource,
      })

      if (!consumed.ok) {
        return oauthErrorResponse(consumed.error, consumed.description, 400)
      }

      const access = await resolveChaiAppUserAccess({
        appId: consumed.grant.appId,
        userId: consumed.grant.userId,
      })
      if (!access) {
        return oauthErrorResponse(
          'invalid_grant',
          'User is no longer an active member of this site.',
          400,
        )
      }

      const tokens = await issueTokenPair(consumed.grant)
      return oauthJsonResponse(tokens, 200)
    }

    if (grantType === 'refresh_token') {
      if (!client.grantTypes.includes('refresh_token')) {
        return oauthErrorResponse(
          'unauthorized_client',
          'Client is not authorized for refresh_token grant.',
          400,
        )
      }

      const refreshToken = body.refresh_token?.trim()
      if (!refreshToken) {
        return oauthErrorResponse('invalid_request', 'refresh_token is required.', 400)
      }

      const rotated = await consumeRefreshToken({
        refreshToken,
        clientId: client.clientId,
        requestedScope: body.scope,
        resource: body.resource,
      })

      if (!rotated.ok) {
        return oauthErrorResponse(rotated.error, rotated.description, 400)
      }

      const access = await resolveChaiAppUserAccess({
        appId: rotated.grant.appId,
        userId: rotated.grant.userId,
      })
      if (!access) {
        await revokeTokenFamily(rotated.grant.familyId)
        return oauthErrorResponse(
          'invalid_grant',
          'User is no longer an active member of this site.',
          400,
        )
      }

      const tokens = await issueTokenPair(rotated.grant)
      return oauthJsonResponse(tokens, 200)
    }

    return oauthErrorResponse(
      'unsupported_grant_type',
      'Supported grant_type values are "authorization_code" and "refresh_token".',
      400,
    )
  } catch (error) {
    console.error('[mcp-oauth] Token exchange failed:', error)
    return oauthErrorResponse('server_error', 'Failed to process token request.', 500)
  }
}

export function OPTIONS() {
  return oauthCorsPreflightResponse('POST, OPTIONS')
}
