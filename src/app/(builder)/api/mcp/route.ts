import { getMcpChaiBuilder, getMcpRequestAuthState } from '@/chaibuilder.server'
import {
  OAUTH_CORS_HEADERS,
  getProtectedResourceMetadataUrl,
  getRequestOrigin,
  oauthCorsPreflightResponse,
} from '@/lib/mcp-oauth/constants'
import { createChaiMcpRouteHandlers } from 'chaipro/mcp'

type ChaiMcpRouteOptions = Parameters<typeof createChaiMcpRouteHandlers>[0]

/**
 * Model Context Protocol (MCP) endpoint for this site, mounted at `/api/mcp`.
 *
 * Point an MCP client (Claude, Cursor, VS Code, …) at `<your-site>/api/mcp`.
 * Unauthenticated requests return a 401 with an RFC 9728 `resource_metadata`
 * pointer so OAuth-capable clients automatically launch the sign-in and consent
 * flow at `/oauth/authorize`. Per-user Payload API keys also remain supported
 * for headless/scripted clients.
 *
 * @see https://www.chaibuilder.com/docs/ai/mcp-setup
 */
const handlers = createChaiMcpRouteHandlers({
  serverInfo: {
    name: 'chaibuilder',
    version: '1.0.0',
  },
  resourceMetadataUrl: (request) => getProtectedResourceMetadataUrl(getRequestOrigin(request)),
  // The instance is typed against this app's resolved config; the MCP handler only needs the
  // shared `ChaiBuilderInstance<any>` surface, so we widen the resolver to its expected type.
  getChaiBuilder: ((request) =>
    getMcpChaiBuilder(request)) as ChaiMcpRouteOptions['getChaiBuilder'],
  extra: (request) => {
    const authState = getMcpRequestAuthState(request)
    if (!authState) return {}
    return {
      authMethod: authState.authMethod,
      ...(authState.clientId ? { clientId: authState.clientId } : {}),
      ...(authState.tokenId ? { tokenId: authState.tokenId } : {}),
      ...(authState.scopes ? { scopes: authState.scopes } : {}),
    }
  },
  onAuthFailure: ({ reason, request, userId, missingPermission }) => {
    const authState = getMcpRequestAuthState(request)
    let cause: string
    if (reason === 'forbidden') {
      cause = `user ${userId} lacks the "${missingPermission}" permission`
    } else if (!request.headers.get('authorization')) {
      cause = 'no Authorization header was sent (advertising OAuth resource_metadata)'
    } else if (authState?.authMethod === 'oauth') {
      switch (authState.oauthError) {
        case 'expired':
          cause = 'OAuth access token has expired'
          break
        case 'revoked':
          cause = 'OAuth access token has been revoked'
          break
        case 'wrong_app':
          cause = 'OAuth access token belongs to a different site (CHAIBUILDER_APP_KEY)'
          break
        case 'not_member':
          cause = `OAuth user ${userId} is no longer an active member of this site`
          break
        default:
          cause = 'OAuth access token is invalid'
      }
    } else if (!userId) {
      cause =
        'the credential did not match any user: reconnect via OAuth, or check your API key, ' +
        'that "Enable API Key" is saved on the user, and that `payload migrate` has been run'
    } else {
      cause = `user ${userId} is not an active member of this site (CHAIBUILDER_APP_KEY)`
    }
    console.warn(`[mcp] Refused ${request.method} /api/mcp: ${cause}.`)
  },
})

function withCors(response: Response): Response {
  const headers = new Headers(response.headers)
  for (const [key, value] of Object.entries(OAUTH_CORS_HEADERS)) {
    headers.set(key, value)
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

export async function GET(request: Request) {
  return withCors(await handlers.GET(request))
}

export async function POST(request: Request) {
  return withCors(await handlers.POST(request))
}

export async function DELETE(request: Request) {
  return withCors(await handlers.DELETE(request))
}

export function OPTIONS() {
  return oauthCorsPreflightResponse('GET, POST, DELETE, OPTIONS')
}
