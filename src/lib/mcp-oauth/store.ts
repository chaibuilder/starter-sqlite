import { randomUUID } from 'node:crypto'
import type { SQLiteAdapter } from '@payloadcms/db-sqlite'
import { and, eq, isNull, sql } from 'drizzle-orm'
import type { LibSQLDatabase } from 'drizzle-orm/libsql'
import { getPayload } from 'payload'
import configPromise from '@payload-config'
import {
  ACCESS_TOKEN_PREFIX,
  ACCESS_TOKEN_TTL_SECONDS,
  AUTH_CODE_TTL_MS,
  MCP_OAUTH_SCOPES,
  REFRESH_TOKEN_PREFIX,
  REFRESH_TOKEN_TTL_SECONDS,
  type McpOAuthScope,
} from './constants'
import { generateOpaqueToken, safeEqual, sha256Hex, verifyPkceS256 } from './crypto'
import { mcpOAuthClients, mcpOAuthCodes, mcpOAuthTokens } from './schema'
import {
  isValidRedirectUri,
  normalizeResourceUrl,
  parseRequestedScopes,
  parseSubsetScopes,
} from './validation'

type OAuthDb = LibSQLDatabase<Record<string, unknown>>

async function getOAuthDb(): Promise<OAuthDb> {
  const payload = await getPayload({ config: await configPromise })
  return (payload.db as unknown as SQLiteAdapter).drizzle as unknown as OAuthDb
}

export type OAuthClientRecord = {
  clientId: string
  clientSecretHash: string | null
  clientName: string | null
  clientUri: string | null
  logoUri: string | null
  redirectUris: string[]
  grantTypes: string[]
  responseTypes: string[]
  tokenEndpointAuthMethod: 'none' | 'client_secret_post' | 'client_secret_basic'
  scope: string | null
  createdAt: string
}

export type RegisterClientInput = {
  redirect_uris: unknown
  client_name?: unknown
  client_uri?: unknown
  logo_uri?: unknown
  grant_types?: unknown
  response_types?: unknown
  token_endpoint_auth_method?: unknown
  scope?: unknown
}

export type RegisterClientResult =
  | {
      ok: true
      client: {
        client_id: string
        client_id_issued_at: number
        client_secret?: string
        client_secret_expires_at?: number
        redirect_uris: string[]
        client_name?: string
        client_uri?: string
        logo_uri?: string
        grant_types: string[]
        response_types: string[]
        token_endpoint_auth_method: 'none' | 'client_secret_post' | 'client_secret_basic'
        scope?: string
      }
    }
  | { ok: false; error: string; description: string }

const ALLOWED_AUTH_METHODS = new Set(['none', 'client_secret_post', 'client_secret_basic'])
const ALLOWED_GRANT_TYPES = new Set(['authorization_code', 'refresh_token'])
const ALLOWED_RESPONSE_TYPES = new Set(['code'])

function parseJsonArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

function optionalHttpUrl(value: unknown, field: string): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null || value === '') return { ok: true, value: null }
  if (typeof value !== 'string' || value.length > 2048) {
    return { ok: false, error: `${field} must be a valid URL.` }
  }
  try {
    const parsed = new URL(value)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, error: `${field} must use http or https.` }
    }
    return { ok: true, value: parsed.toString() }
  } catch {
    return { ok: false, error: `${field} must be a valid URL.` }
  }
}

/** RFC 7591 Dynamic Client Registration. */
export async function registerOAuthClient(
  input: RegisterClientInput,
): Promise<RegisterClientResult> {
  if (
    !Array.isArray(input.redirect_uris) ||
    input.redirect_uris.length === 0 ||
    input.redirect_uris.length > 10
  ) {
    return {
      ok: false,
      error: 'invalid_redirect_uri',
      description: 'redirect_uris must be a non-empty array of at most 10 valid redirect URIs.',
    }
  }

  const redirectUris: string[] = []
  for (const uri of input.redirect_uris) {
    if (typeof uri !== 'string' || !isValidRedirectUri(uri)) {
      return {
        ok: false,
        error: 'invalid_redirect_uri',
        description: `Invalid redirect_uri: ${String(uri)}`,
      }
    }
    redirectUris.push(uri)
  }

  const rawAuthMethod =
    input.token_endpoint_auth_method === undefined
      ? 'none'
      : String(input.token_endpoint_auth_method)
  if (!ALLOWED_AUTH_METHODS.has(rawAuthMethod)) {
    return {
      ok: false,
      error: 'invalid_client_metadata',
      description:
        'token_endpoint_auth_method must be one of "none", "client_secret_post", or "client_secret_basic".',
    }
  }
  const tokenEndpointAuthMethod = rawAuthMethod as
    | 'none'
    | 'client_secret_post'
    | 'client_secret_basic'

  const rawGrants =
    input.grant_types === undefined ? ['authorization_code', 'refresh_token'] : input.grant_types
  if (
    !Array.isArray(rawGrants) ||
    rawGrants.length === 0 ||
    !rawGrants.includes('authorization_code') ||
    rawGrants.some((g) => typeof g !== 'string' || !ALLOWED_GRANT_TYPES.has(g))
  ) {
    return {
      ok: false,
      error: 'invalid_client_metadata',
      description: 'grant_types must include "authorization_code" (and optionally "refresh_token").',
    }
  }
  const grantTypes = [...new Set(rawGrants as string[])]

  const rawResponses = input.response_types === undefined ? ['code'] : input.response_types
  if (
    !Array.isArray(rawResponses) ||
    rawResponses.length === 0 ||
    rawResponses.some((r) => typeof r !== 'string' || !ALLOWED_RESPONSE_TYPES.has(r))
  ) {
    return {
      ok: false,
      error: 'invalid_client_metadata',
      description: 'response_types must only contain "code".',
    }
  }
  const responseTypes = ['code']

  const clientName =
    typeof input.client_name === 'string' && input.client_name.trim()
      ? input.client_name.trim().slice(0, 120)
      : null

  const clientUriCheck = optionalHttpUrl(input.client_uri, 'client_uri')
  if (!clientUriCheck.ok) {
    return { ok: false, error: 'invalid_client_metadata', description: clientUriCheck.error }
  }
  const logoUriCheck = optionalHttpUrl(input.logo_uri, 'logo_uri')
  if (!logoUriCheck.ok) {
    return { ok: false, error: 'invalid_client_metadata', description: logoUriCheck.error }
  }

  const scope =
    typeof input.scope === 'string' && input.scope.trim()
      ? parseRequestedScopes(input.scope).join(' ')
      : MCP_OAUTH_SCOPES.join(' ')

  const clientId = `cb_client_${randomUUID()}`
  const issuedAt = Math.floor(Date.now() / 1000)
  const isConfidential = tokenEndpointAuthMethod !== 'none'
  const clientSecret = isConfidential ? generateOpaqueToken('cb_cs_', 32) : undefined
  const clientSecretHash = clientSecret ? sha256Hex(clientSecret) : null

  const db = await getOAuthDb()
  await db.insert(mcpOAuthClients).values({
    clientId,
    clientSecretHash,
    clientName,
    clientUri: clientUriCheck.value,
    logoUri: logoUriCheck.value,
    redirectUris: JSON.stringify(redirectUris),
    grantTypes: JSON.stringify(grantTypes),
    responseTypes: JSON.stringify(responseTypes),
    tokenEndpointAuthMethod,
    scope,
  })

  return {
    ok: true,
    client: {
      client_id: clientId,
      client_id_issued_at: issuedAt,
      ...(clientSecret ? { client_secret: clientSecret, client_secret_expires_at: 0 } : {}),
      redirect_uris: redirectUris,
      ...(clientName ? { client_name: clientName } : {}),
      ...(clientUriCheck.value ? { client_uri: clientUriCheck.value } : {}),
      ...(logoUriCheck.value ? { logo_uri: logoUriCheck.value } : {}),
      grant_types: grantTypes,
      response_types: responseTypes,
      token_endpoint_auth_method: tokenEndpointAuthMethod,
      scope,
    },
  }
}

export async function getOAuthClient(clientId: string): Promise<OAuthClientRecord | null> {
  if (!clientId) return null
  const db = await getOAuthDb()
  const rows = await db
    .select()
    .from(mcpOAuthClients)
    .where(eq(mcpOAuthClients.clientId, clientId))
    .limit(1)

  const row = rows[0]
  if (!row) return null

  return {
    clientId: row.clientId,
    clientSecretHash: row.clientSecretHash,
    clientName: row.clientName,
    clientUri: row.clientUri,
    logoUri: row.logoUri,
    redirectUris: parseJsonArray(row.redirectUris),
    grantTypes: parseJsonArray(row.grantTypes),
    responseTypes: parseJsonArray(row.responseTypes),
    tokenEndpointAuthMethod: (ALLOWED_AUTH_METHODS.has(row.tokenEndpointAuthMethod)
      ? row.tokenEndpointAuthMethod
      : 'none') as OAuthClientRecord['tokenEndpointAuthMethod'],
    scope: row.scope,
    createdAt: row.createdAt,
  }
}

/** Authenticates a registered client according to its registered auth method. */
export async function authenticateOAuthClient(
  clientId: string | null,
  clientSecret: string | null,
): Promise<{ ok: true; client: OAuthClientRecord } | { ok: false; description: string }> {
  if (!clientId) {
    return { ok: false, description: 'Missing client_id.' }
  }

  const client = await getOAuthClient(clientId)
  if (!client) {
    return { ok: false, description: 'Unknown client_id.' }
  }

  if (client.clientSecretHash) {
    if (!clientSecret) {
      return { ok: false, description: 'Missing client_secret for confidential client.' }
    }
    if (!safeEqual(sha256Hex(clientSecret), client.clientSecretHash)) {
      return { ok: false, description: 'Invalid client credentials.' }
    }
  }

  return { ok: true, client }
}

export type CreateAuthCodeInput = {
  clientId: string
  userId: string
  appId: string
  redirectUri: string
  codeChallenge: string
  scopes: McpOAuthScope[]
  resource: string | null
}

/** Creates a single-use authorization code (5-minute TTL) and stores only its SHA-256 hash. */
export async function createAuthorizationCode(input: CreateAuthCodeInput): Promise<string> {
  const code = generateOpaqueToken('cb_code_', 32)
  const codeHash = sha256Hex(code)
  const familyId = randomUUID()
  const expiresAt = new Date(Date.now() + AUTH_CODE_TTL_MS).toISOString()

  const db = await getOAuthDb()
  await db.insert(mcpOAuthCodes).values({
    codeHash,
    familyId,
    clientId: input.clientId,
    userId: input.userId,
    appId: input.appId,
    redirectUri: input.redirectUri,
    codeChallenge: input.codeChallenge,
    codeChallengeMethod: 'S256',
    scope: input.scopes.join(' '),
    resource: input.resource,
    expiresAt,
  })

  return code
}

export type GrantContext = {
  familyId: string
  clientId: string
  userId: string
  appId: string
  scopes: McpOAuthScope[]
  resource: string | null
}

/** Revokes every access and refresh token belonging to a grant family. */
export async function revokeTokenFamily(familyId: string): Promise<void> {
  const db = await getOAuthDb()
  const now = new Date().toISOString()
  await db
    .update(mcpOAuthTokens)
    .set({ revokedAt: now })
    .where(and(eq(mcpOAuthTokens.familyId, familyId), isNull(mcpOAuthTokens.revokedAt)))
}

/**
 * Atomically consumes a single-use authorization code and verifies PKCE S256,
 * client binding, redirect_uri, and resource indicator.
 *
 * Replaying an already-used code immediately revokes all tokens issued under its
 * grant family (RFC 6749 §10.5).
 */
export async function consumeAuthorizationCode(args: {
  code: string
  clientId: string
  redirectUri?: string
  codeVerifier: string
  resource?: string
}): Promise<{ ok: true; grant: GrantContext } | { ok: false; error: string; description: string }> {
  const codeHash = sha256Hex(args.code)
  const db = await getOAuthDb()

  const rows = await db
    .select()
    .from(mcpOAuthCodes)
    .where(eq(mcpOAuthCodes.codeHash, codeHash))
    .limit(1)

  const row = rows[0]
  if (!row) {
    return { ok: false, error: 'invalid_grant', description: 'Invalid authorization code.' }
  }

  if (row.usedAt) {
    await revokeTokenFamily(row.familyId)
    return {
      ok: false,
      error: 'invalid_grant',
      description: 'Authorization code has already been used.',
    }
  }

  if (row.clientId !== args.clientId) {
    return {
      ok: false,
      error: 'invalid_grant',
      description: 'Authorization code was issued to a different client.',
    }
  }

  if (Date.now() > Date.parse(row.expiresAt)) {
    return { ok: false, error: 'invalid_grant', description: 'Authorization code has expired.' }
  }

  if (args.redirectUri !== undefined && args.redirectUri !== row.redirectUri) {
    return { ok: false, error: 'invalid_grant', description: 'redirect_uri mismatch.' }
  }

  if (args.resource && row.resource) {
    const normalizedReq = normalizeResourceUrl(args.resource)
    const normalizedBound = normalizeResourceUrl(row.resource)
    if (!normalizedReq || !normalizedBound || normalizedReq !== normalizedBound) {
      return {
        ok: false,
        error: 'invalid_target',
        description: 'resource does not match the authorized resource.',
      }
    }
  }

  if (!verifyPkceS256(args.codeVerifier, row.codeChallenge)) {
    return { ok: false, error: 'invalid_grant', description: 'Invalid PKCE code_verifier.' }
  }

  // Atomic single-use claim: only one concurrent exchange can win.
  const now = new Date().toISOString()
  const claimed = await db
    .update(mcpOAuthCodes)
    .set({ usedAt: now })
    .where(and(eq(mcpOAuthCodes.codeHash, codeHash), isNull(mcpOAuthCodes.usedAt)))
    .returning({ codeHash: mcpOAuthCodes.codeHash })

  if (claimed.length === 0) {
    await revokeTokenFamily(row.familyId)
    return {
      ok: false,
      error: 'invalid_grant',
      description: 'Authorization code has already been used.',
    }
  }

  return {
    ok: true,
    grant: {
      familyId: row.familyId,
      clientId: row.clientId,
      userId: row.userId,
      appId: row.appId,
      scopes: parseRequestedScopes(row.scope),
      resource: row.resource,
    },
  }
}

export type IssuedTokenPair = {
  access_token: string
  token_type: 'Bearer'
  expires_in: number
  refresh_token: string
  scope: string
}

/** Mints an access + refresh token pair and stores only their SHA-256 hashes. */
export async function issueTokenPair(grant: GrantContext): Promise<IssuedTokenPair> {
  const accessToken = generateOpaqueToken(ACCESS_TOKEN_PREFIX, 32)
  const refreshToken = generateOpaqueToken(REFRESH_TOKEN_PREFIX, 32)
  const nowMs = Date.now()
  const accessExpiresAt = new Date(nowMs + ACCESS_TOKEN_TTL_SECONDS * 1000).toISOString()
  const refreshExpiresAt = new Date(nowMs + REFRESH_TOKEN_TTL_SECONDS * 1000).toISOString()
  const scopeStr = grant.scopes.join(' ')

  const db = await getOAuthDb()
  await db.insert(mcpOAuthTokens).values([
    {
      id: randomUUID(),
      familyId: grant.familyId,
      tokenHash: sha256Hex(accessToken),
      tokenType: 'access',
      clientId: grant.clientId,
      userId: grant.userId,
      appId: grant.appId,
      scope: scopeStr,
      resource: grant.resource,
      expiresAt: accessExpiresAt,
    },
    {
      id: randomUUID(),
      familyId: grant.familyId,
      tokenHash: sha256Hex(refreshToken),
      tokenType: 'refresh',
      clientId: grant.clientId,
      userId: grant.userId,
      appId: grant.appId,
      scope: scopeStr,
      resource: grant.resource,
      expiresAt: refreshExpiresAt,
    },
  ])

  return {
    access_token: accessToken,
    token_type: 'Bearer',
    expires_in: ACCESS_TOKEN_TTL_SECONDS,
    refresh_token: refreshToken,
    scope: scopeStr,
  }
}

/**
 * Validates and atomically consumes a refresh token for rotation.
 *
 * Presenting an already-rotated/revoked refresh token revokes the entire grant
 * family (OAuth 2.1 refresh token reuse detection).
 */
export async function consumeRefreshToken(args: {
  refreshToken: string
  clientId: string
  requestedScope?: string
  resource?: string
}): Promise<{ ok: true; grant: GrantContext } | { ok: false; error: string; description: string }> {
  const tokenHash = sha256Hex(args.refreshToken)
  const db = await getOAuthDb()

  const rows = await db
    .select()
    .from(mcpOAuthTokens)
    .where(and(eq(mcpOAuthTokens.tokenHash, tokenHash), eq(mcpOAuthTokens.tokenType, 'refresh')))
    .limit(1)

  const row = rows[0]
  if (!row || row.clientId !== args.clientId) {
    return { ok: false, error: 'invalid_grant', description: 'Invalid refresh token.' }
  }

  if (row.revokedAt) {
    await revokeTokenFamily(row.familyId)
    return {
      ok: false,
      error: 'invalid_grant',
      description: 'Refresh token has already been used or revoked.',
    }
  }

  if (Date.now() > Date.parse(row.expiresAt)) {
    return { ok: false, error: 'invalid_grant', description: 'Refresh token has expired.' }
  }

  if (args.resource && row.resource) {
    const normalizedReq = normalizeResourceUrl(args.resource)
    const normalizedBound = normalizeResourceUrl(row.resource)
    if (!normalizedReq || !normalizedBound || normalizedReq !== normalizedBound) {
      return {
        ok: false,
        error: 'invalid_target',
        description: 'resource does not match the authorized resource.',
      }
    }
  }

  const grantedScopes = parseRequestedScopes(row.scope)
  const narrowedScopes = parseSubsetScopes(args.requestedScope, grantedScopes)
  if (!narrowedScopes) {
    return {
      ok: false,
      error: 'invalid_scope',
      description: 'Requested scope exceeds the originally granted scope.',
    }
  }

  const now = new Date().toISOString()
  const rotated = await db
    .update(mcpOAuthTokens)
    .set({ revokedAt: now, lastUsedAt: now })
    .where(and(eq(mcpOAuthTokens.id, row.id), isNull(mcpOAuthTokens.revokedAt)))
    .returning({ id: mcpOAuthTokens.id })

  if (rotated.length === 0) {
    await revokeTokenFamily(row.familyId)
    return {
      ok: false,
      error: 'invalid_grant',
      description: 'Refresh token has already been used or revoked.',
    }
  }

  return {
    ok: true,
    grant: {
      familyId: row.familyId,
      clientId: row.clientId,
      userId: row.userId,
      appId: row.appId,
      scopes: narrowedScopes,
      resource: row.resource,
    },
  }
}

export type VerifiedAccessToken = {
  tokenId: string
  familyId: string
  clientId: string
  userId: string
  appId: string
  scopes: McpOAuthScope[]
  resource: string | null
}

export type VerifyAccessTokenResult =
  | { ok: true; token: VerifiedAccessToken }
  | { ok: false; reason: 'invalid' | 'revoked' | 'expired' | 'wrong_app' }

/** Verifies an opaque OAuth Bearer access token (`cb_at_...`) against the DB. */
export async function verifyOAuthAccessToken(
  rawToken: string,
  expectedAppId: string,
): Promise<VerifyAccessTokenResult> {
  const tokenHash = sha256Hex(rawToken)
  const db = await getOAuthDb()

  const rows = await db
    .select()
    .from(mcpOAuthTokens)
    .where(and(eq(mcpOAuthTokens.tokenHash, tokenHash), eq(mcpOAuthTokens.tokenType, 'access')))
    .limit(1)

  const row = rows[0]
  if (!row) return { ok: false, reason: 'invalid' }
  if (row.revokedAt) return { ok: false, reason: 'revoked' }
  if (Date.now() > Date.parse(row.expiresAt)) return { ok: false, reason: 'expired' }
  if (row.appId !== expectedAppId) return { ok: false, reason: 'wrong_app' }

  return {
    ok: true,
    token: {
      tokenId: row.id,
      familyId: row.familyId,
      clientId: row.clientId,
      userId: row.userId,
      appId: row.appId,
      scopes: parseRequestedScopes(row.scope),
      resource: row.resource,
    },
  }
}

/**
 * RFC 7009 token revocation. Revoking a refresh token revokes the entire grant
 * family (including active access tokens); revoking an access token revokes that
 * token immediately.
 */
export async function revokeOAuthToken(args: {
  token: string
  clientId: string
}): Promise<void> {
  const tokenHash = sha256Hex(args.token)
  const db = await getOAuthDb()

  const rows = await db
    .select({
      id: mcpOAuthTokens.id,
      familyId: mcpOAuthTokens.familyId,
      tokenType: mcpOAuthTokens.tokenType,
      clientId: mcpOAuthTokens.clientId,
    })
    .from(mcpOAuthTokens)
    .where(eq(mcpOAuthTokens.tokenHash, tokenHash))
    .limit(1)

  const row = rows[0]
  if (!row || row.clientId !== args.clientId) return

  if (row.tokenType === 'refresh') {
    await revokeTokenFamily(row.familyId)
    return
  }

  const now = new Date().toISOString()
  await db
    .update(mcpOAuthTokens)
    .set({ revokedAt: now })
    .where(and(eq(mcpOAuthTokens.id, row.id), isNull(mcpOAuthTokens.revokedAt)))
}

/** Looks up the display name of the current ChaiBuilder site from `apps`. */
export async function getSiteDisplayName(appId: string): Promise<string> {
  try {
    const db = await getOAuthDb()
    const rows = await db.all<{ name: string | null }>(
      sql`SELECT "name" FROM "apps" WHERE "id" = ${appId} LIMIT 1`,
    )
    const name = rows[0]?.name?.trim()
    return name || 'ChaiBuilder Site'
  } catch {
    return 'ChaiBuilder Site'
  }
}
