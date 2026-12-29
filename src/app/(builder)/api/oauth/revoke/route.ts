import {
  oauthCorsPreflightResponse,
  oauthErrorResponse,
  oauthJsonResponse,
} from '@/lib/mcp-oauth/constants'
import { authenticateOAuthClient, revokeOAuthToken } from '@/lib/mcp-oauth/store'
import { parseClientCredentials } from '@/lib/mcp-oauth/validation'

export const dynamic = 'force-dynamic'

async function parseRevokeBody(request: Request): Promise<Record<string, string> | null> {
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
 * RFC 7009 OAuth 2.0 Token Revocation endpoint.
 */
export async function POST(request: Request) {
  const body = await parseRevokeBody(request)
  if (!body) {
    return oauthErrorResponse('invalid_request', 'Malformed revocation request body.', 400)
  }

  const creds = parseClientCredentials(request, body)
  const auth = await authenticateOAuthClient(creds.clientId, creds.clientSecret)
  if (!auth.ok) {
    const status = creds.authMethod === 'client_secret_basic' ? 401 : 400
    const extraHeaders =
      status === 401 ? { 'WWW-Authenticate': 'Basic realm="chaibuilder-mcp"' } : undefined
    return oauthErrorResponse('invalid_client', auth.description, status, extraHeaders)
  }

  const token = body.token?.trim()
  if (!token) {
    return oauthErrorResponse('invalid_request', 'token is required.', 400)
  }

  try {
    await revokeOAuthToken({ token, clientId: auth.client.clientId })
    return oauthJsonResponse({}, 200)
  } catch (error) {
    console.error('[mcp-oauth] Token revocation failed:', error)
    return oauthErrorResponse('server_error', 'Failed to revoke token.', 500)
  }
}

export function OPTIONS() {
  return oauthCorsPreflightResponse('POST, OPTIONS')
}
