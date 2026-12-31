import { buildOriginURL, getServerSideURL } from '@/utilities/getURL'

export const ACCESS_TOKEN_PREFIX = 'cb_at_'
export const REFRESH_TOKEN_PREFIX = 'cb_rt_'

export const AUTH_CODE_TTL_MS = 5 * 60 * 1000 // 5 minutes
export const ACCESS_TOKEN_TTL_SECONDS = 60 * 60 // 1 hour
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60 // 30 days
export const CONSENT_TOKEN_TTL_MS = 15 * 60 * 1000 // 15 minutes

export const MCP_OAUTH_SCOPES = ['mcp:read', 'mcp:write', 'mcp:publish'] as const
export type McpOAuthScope = (typeof MCP_OAUTH_SCOPES)[number]

export const SCOPE_DETAILS: Record<
  McpOAuthScope,
  { label: string; description: string; requiredPermissions: readonly string[] }
> = {
  'mcp:read': {
    label: 'Read site content',
    description: 'Inspect pages, blocks, SEO metadata, revisions, redirects, design tokens, and media.',
    requiredPermissions: ['app:read', 'pages:read'],
  },
  'mcp:write': {
    label: 'Edit drafts & assets',
    description:
      'Create and update draft pages, blocks, SEO fields, design tokens, redirects, and upload media.',
    requiredPermissions: ['pages:update', 'pages:create', 'theme:edit', 'assets:create'],
  },
  'mcp:publish': {
    label: 'Publish to live site',
    description: 'Publish or unpublish pages and site theme changes to the live website.',
    requiredPermissions: ['pages:publish', 'theme:publish', 'app:publish'],
  },
}

const READ_PERMISSIONS = [
  'app:read',
  'pages:read',
  'partials:read',
  'assets:read',
  'library:read',
  'design_tokens:read',
  'redirects:read',
  'revisions:read',
  'trash:read',
  'domains:read',
  'blog:read',
  'legal:read',
  'ai:read',
  'mcp:use',
] as const

const WRITE_PERMISSIONS = [
  ...READ_PERMISSIONS,
  'app:update',
  'pages:create',
  'pages:update',
  'pages:delete',
  'pages:change_type',
  'pages:force_takeover',
  'pages:edit_seo',
  'partials:create',
  'partials:update',
  'partials:delete',
  'assets:create',
  'assets:update',
  'assets:delete',
  'library:create',
  'library:update',
  'library:delete',
  'theme:edit',
  'design_tokens:create',
  'design_tokens:edit',
  'design_tokens:delete',
  'redirects:create',
  'redirects:update',
  'redirects:delete',
  'revisions:restore',
  'revisions:delete',
  'trash:restore',
  'trash:delete_permanently',
  'blog:create',
  'blog:update',
  'legal:create',
  'legal:update',
  'ai:use',
  'ai:generate_image',
  'ai:generate_theme',
] as const

const PUBLISH_PERMISSIONS = [
  'app:publish',
  'app:publish_theme',
  'pages:publish',
  'pages:unpublish',
  'partials:publish',
  'partials:unpublish',
  'theme:publish',
  'design_tokens:publish',
  'blog:publish',
  'legal:publish',
] as const

/**
 * Maps granted OAuth scopes to ChaiBuilder `delegatedPermissions`.
 *
 * Effective permissions are `user.permissions ∩ delegatedPermissions`. When all three
 * scopes are granted we return `null` (no extra ceiling beyond the user's own `app_users`
 * permissions) so custom host/plugin MCP tools also work out of the box.
 */
export function scopesToDelegatedPermissions(scopes: readonly McpOAuthScope[]): string[] | null {
  const set = new Set(scopes)
  if (set.has('mcp:read') && set.has('mcp:write') && set.has('mcp:publish')) {
    return null
  }

  const perms = new Set<string>(['mcp:use'])
  if (set.has('mcp:read')) {
    for (const p of READ_PERMISSIONS) perms.add(p)
  }
  if (set.has('mcp:write')) {
    for (const p of WRITE_PERMISSIONS) perms.add(p)
  }
  if (set.has('mcp:publish')) {
    for (const p of READ_PERMISSIONS) perms.add(p)
    for (const p of PUBLISH_PERMISSIONS) perms.add(p)
  }
  return [...perms]
}

/**
 * Whether a user's resolved permissions allow granting a given OAuth scope.
 * Wildcards (`*` and `group:*`) are respected to match ChaiBuilder's permission model.
 */
export function userHasAnyPermissionForScope(
  userPermissions: readonly string[],
  scope: McpOAuthScope,
): boolean {
  if (userPermissions.includes('*')) return true
  const needed = SCOPE_DETAILS[scope].requiredPermissions
  return needed.some((perm) => {
    if (userPermissions.includes(perm)) return true
    const group = perm.split(':')[0]
    return userPermissions.includes(`${group}:*`)
  })
}

export function filterScopesForUserPermissions(
  scopes: readonly McpOAuthScope[],
  userPermissions: readonly string[],
): McpOAuthScope[] {
  return scopes.filter((scope) => userHasAnyPermissionForScope(userPermissions, scope))
}

export type HeadersLike = { get(name: string): string | null }

/** Derive the public origin (`https://example.com`) for an incoming request. */
export function getRequestOrigin(request: { headers: HeadersLike; url: string }): string {
  const trustProxy = process.env.CHAI_TRUST_PROXY_HEADERS === 'true'
  const forwardedHost = trustProxy
    ? request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
    : null
  const host = forwardedHost || request.headers.get('host')?.trim() || null
  const forwardedProto = request.headers.get('x-forwarded-proto')

  let protocol: string | null = null
  try {
    protocol = new URL(request.url).protocol
  } catch {
    protocol = null
  }

  if (host) {
    return buildOriginURL({ host, protocol, forwardedProto })
  }

  try {
    return new URL(request.url).origin
  } catch {
    return getServerSideURL().replace(/\/$/, '')
  }
}

export function getMcpResourceUrl(origin: string): string {
  return `${origin.replace(/\/$/, '')}/api/mcp`
}

export function getProtectedResourceMetadataUrl(origin: string): string {
  return `${origin.replace(/\/$/, '')}/.well-known/oauth-protected-resource/api/mcp`
}

export const OAUTH_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Authorization, MCP-Protocol-Version, Mcp-Session-Id',
  'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id',
}

export function oauthCorsPreflightResponse(methods = 'GET, POST, OPTIONS'): Response {
  return new Response(null, {
    status: 204,
    headers: {
      ...OAUTH_CORS_HEADERS,
      'Access-Control-Allow-Methods': methods,
    },
  })
}

export function oauthJsonResponse(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      Pragma: 'no-cache',
      ...OAUTH_CORS_HEADERS,
      ...extraHeaders,
    },
  })
}

export function oauthErrorResponse(
  error: string,
  errorDescription: string,
  status = 400,
  extraHeaders?: Record<string, string>,
): Response {
  return oauthJsonResponse(
    {
      error,
      error_description: errorDescription,
    },
    status,
    extraHeaders,
  )
}
