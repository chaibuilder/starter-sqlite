import { MCP_OAUTH_SCOPES, getMcpResourceUrl } from './constants'

/** RFC 9728 OAuth 2.0 Protected Resource Metadata for `/api/mcp`. */
export function buildProtectedResourceMetadata(origin: string) {
  const base = origin.replace(/\/$/, '')
  return {
    resource: getMcpResourceUrl(base),
    authorization_servers: [base],
    bearer_methods_supported: ['header'],
    scopes_supported: [...MCP_OAUTH_SCOPES],
  }
}

/** RFC 8414 OAuth 2.0 Authorization Server Metadata for MCP OAuth 2.1. */
export function buildAuthorizationServerMetadata(origin: string) {
  const base = origin.replace(/\/$/, '')
  return {
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/api/oauth/token`,
    registration_endpoint: `${base}/api/oauth/register`,
    revocation_endpoint: `${base}/api/oauth/revoke`,
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    revocation_endpoint_auth_methods_supported: [
      'none',
      'client_secret_post',
      'client_secret_basic',
    ],
    code_challenge_methods_supported: ['S256'],
    scopes_supported: [...MCP_OAUTH_SCOPES],
  }
}
