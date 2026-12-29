// @vitest-environment node
import { randomBytes, randomUUID } from 'node:crypto'
import { sql, type MigrateUpArgs } from '@payloadcms/db-sqlite'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import config from '@/payload.config'
import { POST as mcpPost, OPTIONS as mcpOptions } from '@/app/(builder)/api/mcp/route'
import { GET as prmRootGet } from '@/app/.well-known/oauth-protected-resource/route'
import { GET as prmMcpGet } from '@/app/.well-known/oauth-protected-resource/api/mcp/route'
import { GET as asMetadataGet } from '@/app/.well-known/oauth-authorization-server/route'
import { POST as registerPost } from '@/app/(builder)/api/oauth/register/route'
import { POST as authorizePost } from '@/app/(builder)/api/oauth/authorize/route'
import { POST as tokenPost } from '@/app/(builder)/api/oauth/token/route'
import { POST as revokePost } from '@/app/(builder)/api/oauth/revoke/route'
import { sha256Base64Url, signConsentPayload } from '@/lib/mcp-oauth/crypto'
import { isValidRedirectUri, redirectUriMatches } from '@/lib/mcp-oauth/validation'
import type { McpOAuthScope } from '@/lib/mcp-oauth/constants'

const ORIGIN = 'https://site.example.com'

function makePkce() {
  const verifier = randomBytes(32).toString('base64url')
  const challenge = sha256Base64Url(verifier)
  return { verifier, challenge }
}

function mcpJsonRpc(method: string, id = 1, params: Record<string, unknown> = {}) {
  return JSON.stringify({ jsonrpc: '2.0', id, method, params })
}

describe('MCP OAuth 2.1 flow', () => {
  let payload: Payload
  let db: MigrateUpArgs['db']
  const appId = `test-oauth-app-${randomUUID()}`
  const previousAppKey = process.env.CHAIBUILDER_APP_KEY
  const previousSecret = process.env.PAYLOAD_SECRET

  let adminUserId: string
  let adminCookie: string
  let adminApiKey: string

  beforeAll(async () => {
    process.env.CHAIBUILDER_APP_KEY = appId
    process.env.PAYLOAD_SECRET = 'test-oauth-secret-key-for-vitest'

    payload = await getPayload({ config: await config })
    db = (payload.db as unknown as { drizzle: MigrateUpArgs['db'] }).drizzle

    await db.run(sql`INSERT INTO "apps" ("id", "name") VALUES (${appId}, 'OAuth Test Site')`)

    const email = `oauth-admin-${Date.now()}@example.com`
    const password = 'test-password-123'
    adminApiKey = randomUUID()
    const created = await payload.create({
      collection: 'users',
      data: {
        email,
        password,
        enableAPIKey: true,
        apiKey: adminApiKey,
        appRole: 'admin',
      },
    })
    adminUserId = String(created.id)

    const loginRes = await payload.login({
      collection: 'users',
      data: { email, password },
    })
    expect(loginRes.token).toBeTruthy()
    adminCookie = `payload-token=${loginRes.token}`
  })

  afterAll(async () => {
    await db.run(sql`DELETE FROM "mcp_oauth_tokens" WHERE "appId" = ${appId}`)
    await db.run(sql`DELETE FROM "mcp_oauth_codes" WHERE "appId" = ${appId}`)
    await db.run(sql`DELETE FROM "app_users" WHERE "app" = ${appId}`)
    await db.run(sql`DELETE FROM "apps" WHERE "id" = ${appId}`)
    if (adminUserId) {
      await payload.delete({ collection: 'users', id: adminUserId }).catch(() => {})
    }
    if (previousAppKey === undefined) delete process.env.CHAIBUILDER_APP_KEY
    else process.env.CHAIBUILDER_APP_KEY = previousAppKey
    if (previousSecret === undefined) delete process.env.PAYLOAD_SECRET
    else process.env.PAYLOAD_SECRET = previousSecret
  })

  describe('redirect URI validation (RFC 7591 & RFC 8252)', () => {
    it('allows https, loopback http, and custom native schemes; rejects unsafe URIs', () => {
      expect(isValidRedirectUri('https://claude.ai/api/mcp/auth_callback')).toBe(true)
      expect(isValidRedirectUri('http://127.0.0.1:54321/callback')).toBe(true)
      expect(isValidRedirectUri('http://localhost:8080/oauth')).toBe(true)
      expect(isValidRedirectUri('cursor://anysphere.cursor-mcp/oauth/callback')).toBe(true)
      expect(isValidRedirectUri('vscode://ms-vscode.mcp/callback')).toBe(true)

      expect(isValidRedirectUri('http://evil.example.com/callback')).toBe(false)
      expect(isValidRedirectUri('https://claude.ai/callback#fragment')).toBe(false)
      expect(isValidRedirectUri('javascript:alert(1)')).toBe(false)
      expect(isValidRedirectUri('data:text/html,hi')).toBe(false)
    })

    it('relaxes port only for loopback hosts per RFC 8252 §7.3', () => {
      expect(
        redirectUriMatches('http://127.0.0.1:61234/callback', 'http://127.0.0.1:3000/callback'),
      ).toBe(true)
      expect(
        redirectUriMatches('http://localhost:9999/cb', 'http://localhost/cb'),
      ).toBe(true)
      expect(
        redirectUriMatches('http://127.0.0.1:9999/other', 'http://127.0.0.1:3000/callback'),
      ).toBe(false)
      expect(
        redirectUriMatches('http://127.0.0.1:9999/cb', 'http://localhost:9999/cb'),
      ).toBe(false)
      expect(
        redirectUriMatches('https://app.example.com:8443/cb', 'https://app.example.com/cb'),
      ).toBe(false)
    })
  })

  describe('discovery metadata & 401 challenge', () => {
    it('advertises RFC 9728 resource_metadata on unauthenticated /api/mcp requests', async () => {
      const res = await mcpPost(
        new Request(`${ORIGIN}/api/mcp`, {
          method: 'POST',
          headers: {
            host: 'site.example.com',
            'x-forwarded-proto': 'https',
            'content-type': 'application/json',
          },
          body: mcpJsonRpc('initialize'),
        }),
      )

      expect(res.status).toBe(401)
      const wwwAuth = res.headers.get('www-authenticate') ?? ''
      expect(wwwAuth).toContain('Bearer')
      expect(wwwAuth).toContain(
        `resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/api/mcp"`,
      )
      expect(res.headers.get('access-control-expose-headers')).toContain('WWW-Authenticate')

      const preflight = mcpOptions()
      expect(preflight.status).toBe(204)
      expect(preflight.headers.get('access-control-allow-origin')).toBe('*')
    })

    it('serves RFC 9728 protected resource metadata on both root and /api/mcp paths', async () => {
      for (const handler of [prmRootGet, prmMcpGet]) {
        const res = handler(
          new Request(`${ORIGIN}/.well-known/oauth-protected-resource`, {
            headers: { host: 'site.example.com', 'x-forwarded-proto': 'https' },
          }),
        )
        expect(res.status).toBe(200)
        const json = await res.json()
        expect(json).toEqual({
          resource: `${ORIGIN}/api/mcp`,
          authorization_servers: [ORIGIN],
          bearer_methods_supported: ['header'],
          scopes_supported: ['mcp:read', 'mcp:write', 'mcp:publish'],
        })
      }
    })

    it('serves RFC 8414 authorization server metadata', async () => {
      const res = asMetadataGet(
        new Request(`${ORIGIN}/.well-known/oauth-authorization-server`, {
          headers: { host: 'site.example.com', 'x-forwarded-proto': 'https' },
        }),
      )
      expect(res.status).toBe(200)
      const json = await res.json()
      expect(json.issuer).toBe(ORIGIN)
      expect(json.authorization_endpoint).toBe(`${ORIGIN}/oauth/authorize`)
      expect(json.token_endpoint).toBe(`${ORIGIN}/api/oauth/token`)
      expect(json.registration_endpoint).toBe(`${ORIGIN}/api/oauth/register`)
      expect(json.revocation_endpoint).toBe(`${ORIGIN}/api/oauth/revoke`)
      expect(json.code_challenge_methods_supported).toEqual(['S256'])
      expect(json.grant_types_supported).toEqual(['authorization_code', 'refresh_token'])
    })
  })

  describe('end-to-end DCR -> authorize -> token -> MCP -> refresh -> revoke', () => {
    async function registerClient(overrides: Record<string, unknown> = {}) {
      const res = await registerPost(
        new Request(`${ORIGIN}/api/oauth/register`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            client_name: 'Test MCP Client',
            redirect_uris: ['http://127.0.0.1:4567/callback'],
            token_endpoint_auth_method: 'none',
            ...overrides,
          }),
        }),
      )
      return res
    }

    async function approveConsent(args: {
      clientId: string
      redirectUri: string
      codeChallenge: string
      state?: string
      scopes?: McpOAuthScope[]
      decision?: 'allow' | 'deny'
    }) {
      const requestedScopes: McpOAuthScope[] = args.scopes ?? [
        'mcp:read',
        'mcp:write',
        'mcp:publish',
      ]
      const consentToken = signConsentPayload({
        userId: adminUserId,
        appId,
        clientId: args.clientId,
        redirectUri: args.redirectUri,
        codeChallenge: args.codeChallenge,
        state: args.state ?? 'csrf-state-123',
        resource: `${ORIGIN}/api/mcp`,
        requestedScopes,
      })

      const form = new URLSearchParams()
      form.set('consent_token', consentToken)
      form.set('decision', args.decision ?? 'allow')
      for (const s of requestedScopes) form.append('scopes', s)

      return authorizePost(
        new Request(`${ORIGIN}/api/oauth/authorize`, {
          method: 'POST',
          headers: {
            host: 'site.example.com',
            'x-forwarded-proto': 'https',
            origin: ORIGIN,
            cookie: adminCookie,
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
        }),
      )
    }

    it('rejects invalid DCR payloads', async () => {
      const res = await registerClient({ redirect_uris: ['http://evil.example.com/cb'] })
      expect(res.status).toBe(400)
      const json = await res.json()
      expect(json.error).toBe('invalid_redirect_uri')
    })

    it('completes full public-client PKCE flow, authenticates /api/mcp, rotates refresh token, and revokes', async () => {
      // 1. Dynamic Client Registration (public client)
      const regRes = await registerClient()
      expect(regRes.status).toBe(201)
      const client = await regRes.json()
      expect(client.client_id).toMatch(/^cb_client_/)
      expect(client.client_secret).toBeUndefined()

      // 2. Consent approval with ephemeral loopback port (RFC 8252 §7.3)
      const pkce = makePkce()
      const runtimeRedirect = 'http://127.0.0.1:59876/callback'
      const authRes = await approveConsent({
        clientId: client.client_id,
        redirectUri: runtimeRedirect,
        codeChallenge: pkce.challenge,
        state: 'state-xyz',
      })
      expect(authRes.status).toBe(302)
      const callbackUrl = new URL(authRes.headers.get('location')!)
      expect(callbackUrl.origin + callbackUrl.pathname).toBe(runtimeRedirect)
      expect(callbackUrl.searchParams.get('state')).toBe('state-xyz')
      const code = callbackUrl.searchParams.get('code')!
      expect(code).toMatch(/^cb_code_/)

      // 3. Reject wrong PKCE verifier (does not consume code before verification!)
      const badPkceRes = await tokenPost(
        new Request(`${ORIGIN}/api/oauth/token`, {
          method: 'POST',
          headers: {
            host: 'site.example.com',
            'x-forwarded-proto': 'https',
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            client_id: client.client_id,
            code,
            redirect_uri: runtimeRedirect,
            code_verifier: 'wrong-verifier-that-is-definitely-at-least-43-characters-long',
            resource: `${ORIGIN}/api/mcp`,
          }).toString(),
        }),
      )
      expect(badPkceRes.status).toBe(400)
      expect((await badPkceRes.json()).error).toBe('invalid_grant')

      // 4. Exchange authorization code with valid PKCE verifier
      const tokRes = await tokenPost(
        new Request(`${ORIGIN}/api/oauth/token`, {
          method: 'POST',
          headers: {
            host: 'site.example.com',
            'x-forwarded-proto': 'https',
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            client_id: client.client_id,
            code,
            redirect_uri: runtimeRedirect,
            code_verifier: pkce.verifier,
            resource: `${ORIGIN}/api/mcp`,
          }).toString(),
        }),
      )
      expect(tokRes.status).toBe(200)
      const tokens = await tokRes.json()
      expect(tokens.token_type).toBe('Bearer')
      expect(tokens.access_token).toMatch(/^cb_at_/)
      expect(tokens.refresh_token).toMatch(/^cb_rt_/)
      expect(tokens.expires_in).toBe(3600)
      expect(tokens.scope).toBe('mcp:read mcp:write mcp:publish')

      // 5. Call /api/mcp with OAuth access token -> tools/list succeeds
      const listRes = await mcpPost(
        new Request(`${ORIGIN}/api/mcp`, {
          method: 'POST',
          headers: {
            host: 'site.example.com',
            'x-forwarded-proto': 'https',
            authorization: `Bearer ${tokens.access_token}`,
            'content-type': 'application/json',
            accept: 'application/json, text/event-stream',
          },
          body: mcpJsonRpc('tools/list', 1),
        }),
      )
      expect(listRes.status).toBe(200)
      const listJson = await listRes.json()
      const toolNames = (listJson.result?.tools ?? []).map((t: { name: string }) => t.name)
      expect(toolNames).toContain('get_pages_list')
      expect(toolNames).toContain('publish_page')

      // 6. Rotate refresh token
      const refreshRes = await tokenPost(
        new Request(`${ORIGIN}/api/oauth/token`, {
          method: 'POST',
          headers: {
            host: 'site.example.com',
            'x-forwarded-proto': 'https',
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            grant_type: 'refresh_token',
            client_id: client.client_id,
            refresh_token: tokens.refresh_token,
            resource: `${ORIGIN}/api/mcp`,
          }).toString(),
        }),
      )
      expect(refreshRes.status).toBe(200)
      const refreshed = await refreshRes.json()
      expect(refreshed.access_token).toMatch(/^cb_at_/)
      expect(refreshed.refresh_token).not.toBe(tokens.refresh_token)

      // 7. Reusing the rotated refresh token revokes the ENTIRE family!
      const reuseRes = await tokenPost(
        new Request(`${ORIGIN}/api/oauth/token`, {
          method: 'POST',
          headers: {
            host: 'site.example.com',
            'x-forwarded-proto': 'https',
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            grant_type: 'refresh_token',
            client_id: client.client_id,
            refresh_token: tokens.refresh_token,
          }).toString(),
        }),
      )
      expect(reuseRes.status).toBe(400)
      expect((await reuseRes.json()).error).toBe('invalid_grant')

      // Even the newly minted access token in that family is now revoked.
      const afterReuseMcp = await mcpPost(
        new Request(`${ORIGIN}/api/mcp`, {
          method: 'POST',
          headers: {
            host: 'site.example.com',
            'x-forwarded-proto': 'https',
            authorization: `Bearer ${refreshed.access_token}`,
            'content-type': 'application/json',
          },
          body: mcpJsonRpc('tools/list', 2),
        }),
      )
      expect(afterReuseMcp.status).toBe(401)
    })

    it('clamps visible MCP tools when granted only mcp:read scope and honors revocation', async () => {
      const regRes = await registerClient({
        token_endpoint_auth_method: 'client_secret_basic',
        redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
      })
      expect(regRes.status).toBe(201)
      const client = await regRes.json()
      expect(client.client_secret).toMatch(/^cb_cs_/)

      const pkce = makePkce()
      const authRes = await approveConsent({
        clientId: client.client_id,
        redirectUri: 'https://claude.ai/api/mcp/auth_callback',
        codeChallenge: pkce.challenge,
        scopes: ['mcp:read'],
      })
      const code = new URL(authRes.headers.get('location')!).searchParams.get('code')!

      const basicAuth = Buffer.from(`${client.client_id}:${client.client_secret}`).toString('base64')
      const tokRes = await tokenPost(
        new Request(`${ORIGIN}/api/oauth/token`, {
          method: 'POST',
          headers: {
            host: 'site.example.com',
            'x-forwarded-proto': 'https',
            authorization: `Basic ${basicAuth}`,
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            code,
            redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
            code_verifier: pkce.verifier,
          }).toString(),
        }),
      )
      expect(tokRes.status).toBe(200)
      const tokens = await tokRes.json()
      expect(tokens.scope).toBe('mcp:read')

      const listRes = await mcpPost(
        new Request(`${ORIGIN}/api/mcp`, {
          method: 'POST',
          headers: {
            host: 'site.example.com',
            'x-forwarded-proto': 'https',
            authorization: `Bearer ${tokens.access_token}`,
            'content-type': 'application/json',
            accept: 'application/json, text/event-stream',
          },
          body: mcpJsonRpc('tools/list', 1),
        }),
      )
      expect(listRes.status).toBe(200)
      const toolNames = ((await listRes.json()).result?.tools ?? []).map(
        (t: { name: string }) => t.name,
      )
      expect(toolNames).toContain('get_pages_list')
      expect(toolNames).not.toContain('publish_page')
      expect(toolNames).not.toContain('add_blocks')

      // Revoke refresh token -> revokes the family including access token
      const revokeRes = await revokePost(
        new Request(`${ORIGIN}/api/oauth/revoke`, {
          method: 'POST',
          headers: {
            authorization: `Basic ${basicAuth}`,
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({ token: tokens.refresh_token }).toString(),
        }),
      )
      expect(revokeRes.status).toBe(200)

      const afterRevoke = await mcpPost(
        new Request(`${ORIGIN}/api/mcp`, {
          method: 'POST',
          headers: {
            host: 'site.example.com',
            'x-forwarded-proto': 'https',
            authorization: `Bearer ${tokens.access_token}`,
            'content-type': 'application/json',
          },
          body: mcpJsonRpc('tools/list', 2),
        }),
      )
      expect(afterRevoke.status).toBe(401)
    })

    it('redirects with access_denied when user denies consent, and preserves API-key auth', async () => {
      const regRes = await registerClient()
      const client = await regRes.json()
      const pkce = makePkce()

      const denyRes = await approveConsent({
        clientId: client.client_id,
        redirectUri: 'http://127.0.0.1:4567/callback',
        codeChallenge: pkce.challenge,
        state: 'deny-state',
        decision: 'deny',
      })
      expect(denyRes.status).toBe(302)
      const denyUrl = new URL(denyRes.headers.get('location')!)
      expect(denyUrl.searchParams.get('error')).toBe('access_denied')
      expect(denyUrl.searchParams.get('state')).toBe('deny-state')

      // Legacy per-user Payload API key still works on /api/mcp
      const apiKeyRes = await mcpPost(
        new Request(`${ORIGIN}/api/mcp`, {
          method: 'POST',
          headers: {
            host: 'site.example.com',
            'x-forwarded-proto': 'https',
            authorization: `Bearer ${adminApiKey}`,
            'content-type': 'application/json',
            accept: 'application/json, text/event-stream',
          },
          body: mcpJsonRpc('tools/list', 1),
        }),
      )
      expect(apiKeyRes.status).toBe(200)
      const tools = ((await apiKeyRes.json()).result?.tools ?? []).map(
        (t: { name: string }) => t.name,
      )
      expect(tools).toContain('get_pages_list')
    })
  })
})
