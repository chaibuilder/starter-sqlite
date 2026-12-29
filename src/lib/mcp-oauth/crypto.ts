import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { CONSENT_TOKEN_TTL_MS, type McpOAuthScope } from './constants'

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

export function sha256Base64Url(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('base64url')
}

/** Constant-time string equality check (safe for secrets, digests, and PKCE). */
export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

export function generateOpaqueToken(prefix = '', byteLength = 32): string {
  return `${prefix}${randomBytes(byteLength).toString('base64url')}`
}

/** RFC 7636 §4.1 code_verifier syntax: 43-128 unreserved URI characters. */
const CODE_VERIFIER_RE = /^[A-Za-z0-9._~-]{43,128}$/

/** Verify an OAuth 2.1 PKCE S256 challenge. */
export function verifyPkceS256(codeVerifier: string, codeChallenge: string): boolean {
  if (!CODE_VERIFIER_RE.test(codeVerifier) || !codeChallenge) return false
  const computed = sha256Base64Url(codeVerifier)
  return safeEqual(computed, codeChallenge)
}

export type ConsentTokenPayload = {
  userId: string
  appId: string
  clientId: string
  redirectUri: string
  codeChallenge: string
  state: string | null
  resource: string | null
  requestedScopes: McpOAuthScope[]
  exp: number
}

function getConsentHmacKey(): Buffer {
  const secret = process.env.PAYLOAD_SECRET || 'chai-unconfigured-placeholder-secret'
  return createHash('sha256').update(`chai-mcp-oauth-consent-v1:${secret}`, 'utf8').digest()
}

/**
 * Signs the authorization request parameters rendered into the consent form so the
 * subsequent POST cannot tamper with `redirect_uri`, `code_challenge`, `client_id`,
 * or forge a consent submission across sessions (CSRF protection).
 */
export function signConsentPayload(
  payload: Omit<ConsentTokenPayload, 'exp'>,
  ttlMs = CONSENT_TOKEN_TTL_MS,
): string {
  const full: ConsentTokenPayload = {
    ...payload,
    exp: Date.now() + ttlMs,
  }
  const encoded = Buffer.from(JSON.stringify(full), 'utf8').toString('base64url')
  const sig = createHmac('sha256', getConsentHmacKey()).update(encoded).digest('base64url')
  return `${encoded}.${sig}`
}

export function verifyConsentPayload(token: string): ConsentTokenPayload | null {
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [encoded, sig] = parts
  if (!encoded || !sig) return null

  const expectedSig = createHmac('sha256', getConsentHmacKey()).update(encoded).digest('base64url')
  if (!safeEqual(sig, expectedSig)) return null

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as ConsentTokenPayload
    if (
      !parsed ||
      typeof parsed.userId !== 'string' ||
      typeof parsed.appId !== 'string' ||
      typeof parsed.clientId !== 'string' ||
      typeof parsed.redirectUri !== 'string' ||
      typeof parsed.codeChallenge !== 'string' ||
      typeof parsed.exp !== 'number' ||
      !Array.isArray(parsed.requestedScopes)
    ) {
      return null
    }
    if (Date.now() > parsed.exp) return null
    return parsed
  } catch {
    return null
  }
}
