import {
  ACCESS_TOKEN_PREFIX,
  MCP_OAUTH_SCOPES,
  getMcpResourceUrl,
  type HeadersLike,
  type McpOAuthScope,
} from './constants'

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])
const BLOCKED_SCHEMES = new Set([
  'javascript:',
  'data:',
  'vbscript:',
  'file:',
  'blob:',
  'about:',
])
const VALID_SCOPE_SET = new Set<string>(MCP_OAUTH_SCOPES)
const CODE_CHALLENGE_RE = /^[A-Za-z0-9_-]{43,128}$/

export function isLoopbackHost(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname.toLowerCase())
}

/**
 * Validates a redirect URI registered via DCR (RFC 7591 + RFC 8252).
 *
 * Allows:
 * - `https://` URLs
 * - `http://` ONLY on loopback hosts (`localhost`, `127.0.0.1`, `[::1]`)
 * - Custom native app URI schemes (`cursor://`, `vscode://`, `claude://`, etc.)
 *
 * Rejects fragments (`#`) per RFC 6749 §3.1.2 and dangerous script/data schemes.
 */
export function isValidRedirectUri(raw: string): boolean {
  if (!raw || typeof raw !== 'string' || raw.length > 2048) return false
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return false
  }
  if (url.hash) return false

  const protocol = url.protocol.toLowerCase()
  if (BLOCKED_SCHEMES.has(protocol)) return false
  if (protocol === 'https:') return Boolean(url.hostname)
  if (protocol === 'http:') return isLoopbackHost(url.hostname)

  // Custom native URI scheme (RFC 8252 §7.1): e.g. cursor://, vscode://, claude://
  return /^[a-z][a-z0-9+.-]*:$/.test(protocol)
}

/**
 * Validates a requested `redirect_uri` against a registered URI.
 *
 * Per RFC 8252 §7.3, loopback URIs (`localhost`, `127.0.0.1`, `[::1]`) may use
 * any ephemeral port while scheme, hostname, pathname, and query must match
 * exactly. Non-loopback URIs require exact string equality.
 */
export function redirectUriMatches(requested: string, registered: string): boolean {
  if (requested === registered) return true

  let req: URL
  let reg: URL
  try {
    req = new URL(requested)
    reg = new URL(registered)
  } catch {
    return false
  }

  if (!isLoopbackHost(req.hostname) || !isLoopbackHost(reg.hostname)) {
    return false
  }

  return (
    req.protocol === reg.protocol &&
    req.hostname.toLowerCase() === reg.hostname.toLowerCase() &&
    req.pathname === reg.pathname &&
    req.search === reg.search
  )
}

export function isValidCodeChallenge(value: string): boolean {
  return CODE_CHALLENGE_RE.test(value)
}

export function normalizeResourceUrl(raw: string): string | null {
  try {
    const url = new URL(raw)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    if (url.hash || url.search) return null
    const pathname = url.pathname.replace(/\/+$/, '') || ''
    return `${url.protocol}//${url.host.toLowerCase()}${pathname}`
  } catch {
    return null
  }
}

/**
 * RFC 8707 / MCP resource indicator validation: accepts this site's `/api/mcp`
 * resource URL or its origin.
 */
export function isResourceAllowed(requestedResource: string, origin: string): boolean {
  const normalizedRequested = normalizeResourceUrl(requestedResource)
  const normalizedMcp = normalizeResourceUrl(getMcpResourceUrl(origin))
  const normalizedOrigin = normalizeResourceUrl(origin)
  if (!normalizedRequested || !normalizedMcp || !normalizedOrigin) return false
  return normalizedRequested === normalizedMcp || normalizedRequested === normalizedOrigin
}

/**
 * Parses a space-delimited OAuth scope string into supported MCP scopes.
 *
 * When a client omits `scope` or sends only unrecognized client-specific scopes,
 * falls back to all supported scopes (the consent UI still caps grants to the
 * user's own `app_users` role and lets the user uncheck elevated scopes).
 */
export function parseRequestedScopes(rawScope?: string | null): McpOAuthScope[] {
  if (!rawScope?.trim()) return [...MCP_OAUTH_SCOPES]

  const matched = rawScope
    .trim()
    .split(/\s+/)
    .filter((token): token is McpOAuthScope => VALID_SCOPE_SET.has(token))

  if (matched.length === 0) return [...MCP_OAUTH_SCOPES]
  return [...new Set(matched)]
}

/** Checks that every scope in `requested` is present in `granted`. */
export function parseSubsetScopes(
  rawScope: string | null | undefined,
  grantedScopes: readonly McpOAuthScope[],
): McpOAuthScope[] | null {
  if (!rawScope?.trim()) return [...grantedScopes]
  const grantedSet = new Set<string>(grantedScopes)
  const parts = rawScope.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return [...grantedScopes]
  if (parts.some((p) => !grantedSet.has(p))) return null
  return [...new Set(parts as McpOAuthScope[])]
}

export type ParsedClientCredentials = {
  clientId: string | null
  clientSecret: string | null
  authMethod: 'client_secret_basic' | 'client_secret_post' | 'none'
}

function decodeBasicComponent(raw: string): string {
  try {
    return decodeURIComponent(raw.replace(/\+/g, ' '))
  } catch {
    return raw
  }
}

/**
 * Extracts OAuth client credentials from HTTP Basic header or request body
 * (`client_secret_basic`, `client_secret_post`, or public `none`).
 */
export function parseClientCredentials(
  request: Pick<Request, 'headers'>,
  body: Record<string, string | undefined>,
): ParsedClientCredentials {
  const authHeader = request.headers.get('authorization')?.trim()
  if (authHeader && /^basic\s+/i.test(authHeader)) {
    const encoded = authHeader.slice(6).trim()
    try {
      const decoded = Buffer.from(encoded, 'base64').toString('utf8')
      const colonIdx = decoded.indexOf(':')
      if (colonIdx > 0) {
        const clientId = decodeBasicComponent(decoded.slice(0, colonIdx))
        const clientSecret = decodeBasicComponent(decoded.slice(colonIdx + 1))
        return {
          clientId: clientId || null,
          clientSecret: clientSecret || null,
          authMethod: 'client_secret_basic',
        }
      }
    } catch {
      return { clientId: null, clientSecret: null, authMethod: 'client_secret_basic' }
    }
  }

  const clientId = body.client_id?.trim() || null
  const clientSecret = body.client_secret?.trim() || null
  return {
    clientId,
    clientSecret,
    authMethod: clientSecret ? 'client_secret_post' : 'none',
  }
}

export function extractBearerToken(request: { headers: HeadersLike }): string | null {
  const header = request.headers.get('authorization')?.trim()
  if (!header) return null
  const match = /^bearer\s+(\S+)$/i.exec(header)
  return match?.[1] ?? null
}

export function isOAuthAccessToken(token: string | null | undefined): token is string {
  return typeof token === 'string' && token.startsWith(ACCESS_TOKEN_PREFIX)
}

/** Build an OAuth redirect URL with query parameters appended cleanly. */
export function buildRedirectUrl(
  redirectUri: string,
  params: Record<string, string | null | undefined>,
): string {
  const url = new URL(redirectUri)
  for (const [key, value] of Object.entries(params)) {
    if (value != null && value !== '') {
      url.searchParams.set(key, value)
    }
  }
  return url.toString()
}
