import {
  getRequestOrigin,
  oauthCorsPreflightResponse,
  oauthJsonResponse,
} from '@/lib/mcp-oauth/constants'
import { buildAuthorizationServerMetadata } from '@/lib/mcp-oauth/metadata'

export const dynamic = 'force-dynamic'

export function GET(request: Request) {
  const origin = getRequestOrigin(request)
  return oauthJsonResponse(buildAuthorizationServerMetadata(origin), 200, {
    'Cache-Control': 'public, max-age=300',
  })
}

export function OPTIONS() {
  return oauthCorsPreflightResponse('GET, OPTIONS')
}
