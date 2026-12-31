import '@/chaibuilder.server'
import {
  SCOPE_DETAILS,
  filterScopesForUserPermissions,
  getRequestOrigin,
} from '@/lib/mcp-oauth/constants'
import { signConsentPayload } from '@/lib/mcp-oauth/crypto'
import { getOAuthClient, getSiteDisplayName } from '@/lib/mcp-oauth/store'
import {
  buildRedirectUrl,
  isResourceAllowed,
  isValidCodeChallenge,
  normalizeResourceUrl,
  parseRequestedScopes,
  redirectUriMatches,
} from '@/lib/mcp-oauth/validation'
import { adminUrl } from '@/utilities/adminRoute'
import { getMeUser } from '@/utilities/getMeUser'
import { getServerSideURL } from '@/utilities/getURL'
import { resolveChaiAppUserAccess } from 'chaipro/nextjs/server'
import { resolveAppId } from 'chaipro/payload'
import { headers } from 'next/headers'
import Image from 'next/image'
import { redirect } from 'next/navigation'

export const dynamic = 'force-dynamic'

type SearchParams = Record<string, string | string[] | undefined>

function firstParam(params: SearchParams, key: string): string | undefined {
  const value = params[key]
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value[0]
  return undefined
}

function formatRedirectTarget(redirectUri: string): string {
  try {
    const parsed = new URL(redirectUri)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
      ? `${parsed.origin}${parsed.pathname}`
      : `${parsed.protocol}//${parsed.host}${parsed.pathname}`
  } catch {
    return redirectUri
  }
}

function ErrorView({ title, message }: { title: string; message: string }) {
  return (
    <main className="oauth-shell">
      <section className="oauth-card">
        <div className="oauth-brand">
          <Image src="/favicon.svg" alt="ChaiBuilder Logo" width={28} height={28} unoptimized />
          <span className="oauth-brand-name">ChaiBuilder</span>
          <span className="oauth-badge">MCP OAuth</span>
        </div>
        <h1>{title}</h1>
        <div className="oauth-error-box">{message}</div>
        <p className="oauth-footnote">
          Close this tab and retry connecting from your MCP client.
        </p>
      </section>
    </main>
  )
}

export default async function OAuthAuthorizePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>
}) {
  const params = await searchParams
  const clientId = firstParam(params, 'client_id')?.trim()
  const requestedRedirectUri = firstParam(params, 'redirect_uri')?.trim()
  const responseType = firstParam(params, 'response_type')?.trim()
  const codeChallenge = firstParam(params, 'code_challenge')?.trim()
  const codeChallengeMethod = firstParam(params, 'code_challenge_method')?.trim()
  const state = firstParam(params, 'state') ?? null
  const rawScope = firstParam(params, 'scope') ?? null
  const rawResource = firstParam(params, 'resource')?.trim() ?? null

  // Phase 1: Validate client_id and redirect_uri. Errors here MUST NOT redirect.
  if (!clientId) {
    return (
      <ErrorView
        title="Invalid authorization request"
        message="Missing required client_id parameter."
      />
    )
  }

  const client = await getOAuthClient(clientId)
  if (!client) {
    return (
      <ErrorView
        title="Unknown MCP client"
        message="This client is not registered with this site. Disconnect and reconnect in your MCP client to register automatically."
      />
    )
  }

  let redirectUri: string | null = null
  if (requestedRedirectUri) {
    if (client.redirectUris.some((reg) => redirectUriMatches(requestedRedirectUri, reg))) {
      redirectUri = requestedRedirectUri
    }
  } else if (client.redirectUris.length === 1) {
    redirectUri = client.redirectUris[0]
  }

  if (!redirectUri) {
    return (
      <ErrorView
        title="Invalid redirect URI"
        message="The redirect_uri does not match any URI registered for this MCP client."
      />
    )
  }

  // Phase 2: Validate OAuth 2.1 request parameters. Errors here redirect back to client.
  if (responseType !== 'code') {
    redirect(
      buildRedirectUrl(redirectUri, {
        error: 'unsupported_response_type',
        error_description: 'Only response_type=code is supported.',
        state,
      }),
    )
  }

  if (!codeChallenge || !isValidCodeChallenge(codeChallenge) || codeChallengeMethod !== 'S256') {
    redirect(
      buildRedirectUrl(redirectUri, {
        error: 'invalid_request',
        error_description: 'PKCE with code_challenge_method=S256 is required.',
        state,
      }),
    )
  }

  const headerStore = await headers()
  const origin = getRequestOrigin({ headers: headerStore, url: getServerSideURL() })

  if (rawResource && !isResourceAllowed(rawResource, origin)) {
    redirect(
      buildRedirectUrl(redirectUri, {
        error: 'invalid_target',
        error_description: 'The requested resource is not served by this MCP endpoint.',
        state,
      }),
    )
  }

  // Phase 3: Require an authenticated Payload user; redirect to login preserving query.
  const { user } = await getMeUser()
  if (!user) {
    const returnQuery = new URLSearchParams()
    for (const [key, value] of Object.entries(params)) {
      if (typeof value === 'string') returnQuery.set(key, value)
      else if (Array.isArray(value) && value[0] !== undefined) returnQuery.set(key, value[0])
    }
    const returnTo = `/oauth/authorize?${returnQuery.toString()}`
    redirect(`${adminUrl('login')}?redirect=${encodeURIComponent(returnTo)}`)
  }

  // Phase 4: Verify active site membership and resolve permissions.
  const appId = await resolveAppId()
  const [access, siteName] = await Promise.all([
    resolveChaiAppUserAccess({ appId, userId: String(user.id) }),
    getSiteDisplayName(appId),
  ])

  const clientLabel = client.clientName || client.clientId
  const normalizedResource = rawResource ? normalizeResourceUrl(rawResource) : null
  const requestedScopes = parseRequestedScopes(rawScope)

  const consentToken = signConsentPayload({
    userId: String(user.id),
    appId,
    clientId: client.clientId,
    redirectUri,
    codeChallenge,
    state,
    resource: normalizedResource,
    requestedScopes,
  })

  if (!access) {
    return (
      <main className="oauth-shell">
        <section className="oauth-card">
          <div className="oauth-brand">
            <Image src="/favicon.svg" alt="ChaiBuilder Logo" width={28} height={28} unoptimized />
            <span className="oauth-brand-name">ChaiBuilder</span>
            <span className="oauth-badge">MCP OAuth</span>
          </div>
          <h1>No access to {siteName}</h1>
          <div className="oauth-error-box">
            You are signed in as <strong>{user.email}</strong>, which is not an active member of
            this site. Ask a site admin to assign you a role in the admin panel.
          </div>
          <form method="POST" action="/api/oauth/authorize" className="oauth-actions">
            <input type="hidden" name="consent_token" value={consentToken} />
            <button
              type="submit"
              name="decision"
              value="deny"
              className="oauth-btn oauth-btn-secondary"
            >
              Return to {clientLabel}
            </button>
          </form>
        </section>
      </main>
    )
  }

  const allowedScopes = new Set(filterScopesForUserPermissions(requestedScopes, access.permissions))

  return (
    <main className="oauth-shell">
      <section className="oauth-card">
        <div className="oauth-brand">
          <Image src="/favicon.svg" alt="ChaiBuilder Logo" width={28} height={28} unoptimized />
          <span className="oauth-brand-name">ChaiBuilder</span>
          <span className="oauth-badge">MCP OAuth</span>
        </div>

        <h1>Connect {clientLabel}</h1>
        <p className="oauth-subtitle">
          <strong>{clientLabel}</strong> wants to connect to <strong>{siteName}</strong> via MCP
          using your account permissions.
        </p>

        <div className="oauth-meta">
          <div className="oauth-meta-row">
            <span className="oauth-meta-label">Site</span>
            <span className="oauth-meta-value">{siteName}</span>
          </div>
          <div className="oauth-meta-row">
            <span className="oauth-meta-label">Signed in as</span>
            <span className="oauth-meta-value">
              {user.email} ({access.role})
            </span>
          </div>
          <div className="oauth-meta-row">
            <span className="oauth-meta-label">Callback</span>
            <span className="oauth-meta-value">{formatRedirectTarget(redirectUri)}</span>
          </div>
        </div>

        <form method="POST" action="/api/oauth/authorize">
          <input type="hidden" name="consent_token" value={consentToken} />

          <p className="oauth-section-title">Permissions to grant</p>
          <ul className="oauth-scopes">
            {requestedScopes.map((scope) => {
              const info = SCOPE_DETAILS[scope]
              const permitted = allowedScopes.has(scope)
              return (
                <li key={scope}>
                  <label className={`oauth-scope-item${permitted ? '' : ' disabled'}`}>
                    <input
                      type="checkbox"
                      name="scopes"
                      value={scope}
                      defaultChecked={permitted}
                      disabled={!permitted}
                    />
                    <span>
                      <span className="oauth-scope-label">{info.label}</span>
                      <span className="oauth-scope-desc">
                        {permitted
                          ? info.description
                          : `Unavailable for your "${access.role}" role.`}
                      </span>
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>

          <div className="oauth-actions">
            <button
              type="submit"
              name="decision"
              value="deny"
              className="oauth-btn oauth-btn-secondary"
            >
              Deny
            </button>
            <button
              type="submit"
              name="decision"
              value="allow"
              className="oauth-btn oauth-btn-primary"
            >
              Allow access
            </button>
          </div>
        </form>

        <p className="oauth-footnote">
          Edits land as drafts until published, and every change is versioned. Access is always
          capped by your <code>{access.role}</code> role.
        </p>
      </section>
    </main>
  )
}
