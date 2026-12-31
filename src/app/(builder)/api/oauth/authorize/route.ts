import '@/chaibuilder.server'
import {
  MCP_OAUTH_SCOPES,
  filterScopesForUserPermissions,
  getRequestOrigin,
  oauthErrorResponse,
  type McpOAuthScope,
} from '@/lib/mcp-oauth/constants'
import { verifyConsentPayload } from '@/lib/mcp-oauth/crypto'
import { createAuthorizationCode, getOAuthClient } from '@/lib/mcp-oauth/store'
import { buildRedirectUrl, redirectUriMatches } from '@/lib/mcp-oauth/validation'
import configPromise from '@payload-config'
import { resolveChaiAppUserAccess } from 'chaipro/nextjs/server'
import { resolveAppId } from 'chaipro/payload'
import { getPayload } from 'payload'

export const dynamic = 'force-dynamic'

const VALID_SCOPES = new Set<string>(MCP_OAUTH_SCOPES)

function redirect303(location: string): Response {
  return new Response(null, {
    status: 303,
    headers: {
      Location: location,
      'Cache-Control': 'no-store',
      Pragma: 'no-cache',
    },
  })
}

/**
 * Processes the OAuth consent form submitted from `/oauth/authorize`.
 *
 * Uses a standard HTML form POST + `303 See Other` redirect (explicitly switching
 * POST -> GET) so browsers follow callbacks to `https://`, `http://127.0.0.1:<port>`,
 * and native custom schemes (`cursor://`, `vscode://`, `claude://`) without XHR/CORS
 * interference.
 *
 * Note: Never set `Content-Security-Policy: form-action 'self'` on `/oauth/authorize` —
 * Chromium enforces `form-action` across POST redirect chains and silently blocks
 * cross-origin OAuth callbacks.
 */
export async function POST(request: Request) {
  // Defense-in-depth CSRF check alongside the HMAC-signed consent token.
  const originHeader = request.headers.get('origin')
  if (originHeader && originHeader !== getRequestOrigin(request)) {
    return oauthErrorResponse('invalid_request', 'Cross-origin consent submission rejected.', 403)
  }

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return oauthErrorResponse('invalid_request', 'Invalid form submission.', 400)
  }

  const consentToken = String(formData.get('consent_token') ?? '')
  const decision = String(formData.get('decision') ?? 'deny')
  const consent = verifyConsentPayload(consentToken)
  if (!consent) {
    return oauthErrorResponse(
      'invalid_request',
      'Authorization session expired or invalid. Please reconnect from your MCP client.',
      400,
    )
  }

  // Verify the logged-in Payload session matches the user bound into the consent token.
  const payload = await getPayload({ config: await configPromise })
  const { user } = await payload.auth({ headers: request.headers })
  if (!user || String(user.id) !== consent.userId) {
    return oauthErrorResponse('access_denied', 'Signed-in user does not match authorization session.', 401)
  }

  const appId = await resolveAppId()
  if (appId !== consent.appId) {
    return oauthErrorResponse('invalid_request', 'Site context mismatch.', 400)
  }

  // Re-verify client registration and redirect_uri before issuing any redirect.
  const client = await getOAuthClient(consent.clientId)
  if (!client || !client.redirectUris.some((reg) => redirectUriMatches(consent.redirectUri, reg))) {
    return oauthErrorResponse('invalid_client', 'Client or redirect_uri is no longer valid.', 400)
  }

  if (decision !== 'allow') {
    return redirect303(
      buildRedirectUrl(consent.redirectUri, {
        error: 'access_denied',
        error_description: 'The user denied the authorization request.',
        state: consent.state,
      }),
    )
  }

  const access = await resolveChaiAppUserAccess({ appId, userId: String(user.id) })
  if (!access) {
    return redirect303(
      buildRedirectUrl(consent.redirectUri, {
        error: 'access_denied',
        error_description: 'Your account is not an active member of this site.',
        state: consent.state,
      }),
    )
  }

  const allowedForUser = new Set(
    filterScopesForUserPermissions(consent.requestedScopes, access.permissions),
  )

  const submittedScopes = formData
    .getAll('scopes')
    .map((v) => String(v))
    .filter((v): v is McpOAuthScope => VALID_SCOPES.has(v) && allowedForUser.has(v as McpOAuthScope))

  const grantedScopes = [...new Set(submittedScopes)]
  if (grantedScopes.length === 0) {
    return redirect303(
      buildRedirectUrl(consent.redirectUri, {
        error: 'access_denied',
        error_description: 'No permissions were granted.',
        state: consent.state,
      }),
    )
  }

  const code = await createAuthorizationCode({
    clientId: client.clientId,
    userId: String(user.id),
    appId,
    redirectUri: consent.redirectUri,
    codeChallenge: consent.codeChallenge,
    scopes: grantedScopes,
    resource: consent.resource,
  })

  return redirect303(
    buildRedirectUrl(consent.redirectUri, {
      code,
      state: consent.state,
    }),
  )
}
