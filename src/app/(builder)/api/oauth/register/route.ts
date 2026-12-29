import {
  oauthCorsPreflightResponse,
  oauthErrorResponse,
  oauthJsonResponse,
} from '@/lib/mcp-oauth/constants'
import { registerOAuthClient, type RegisterClientInput } from '@/lib/mcp-oauth/store'

export const dynamic = 'force-dynamic'

/**
 * RFC 7591 Dynamic Client Registration endpoint for MCP clients.
 */
export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return oauthErrorResponse('invalid_client_metadata', 'Request body must be valid JSON.', 400)
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return oauthErrorResponse(
      'invalid_client_metadata',
      'Request body must be a JSON object.',
      400,
    )
  }

  try {
    const result = await registerOAuthClient(body as RegisterClientInput)
    if (!result.ok) {
      return oauthErrorResponse(result.error, result.description, 400)
    }
    return oauthJsonResponse(result.client, 201)
  } catch (error) {
    console.error('[mcp-oauth] Client registration failed:', error)
    return oauthErrorResponse('server_error', 'Failed to register OAuth client.', 500)
  }
}

export function OPTIONS() {
  return oauthCorsPreflightResponse('POST, OPTIONS')
}
