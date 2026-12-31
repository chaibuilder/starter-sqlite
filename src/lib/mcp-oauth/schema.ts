import { sql } from 'drizzle-orm'
import { index, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

/**
 * OAuth 2.1 tables for MCP authentication.
 *
 * Registered via Payload's `sqliteAdapter({ beforeSchemaInit: [..., mcpOAuthSchemaHookSqlite] })`
 * so both Drizzle push (dev/tests) and Payload migrations (`/setup` and production upgrades)
 * manage these tables alongside Payload and ChaiBuilder tables.
 *
 * Secrets, authorization codes, access tokens, and refresh tokens are stored strictly as
 * SHA-256 hex digests — raw credentials never touch the database.
 */

export const mcpOAuthClients = sqliteTable('mcp_oauth_clients', {
  clientId: text('clientId').primaryKey().notNull(),
  clientSecretHash: text('clientSecretHash'),
  clientName: text('clientName'),
  clientUri: text('clientUri'),
  logoUri: text('logoUri'),
  redirectUris: text('redirectUris').notNull(),
  grantTypes: text('grantTypes').notNull(),
  responseTypes: text('responseTypes').notNull(),
  tokenEndpointAuthMethod: text('tokenEndpointAuthMethod').default('client_secret_post').notNull(),
  scope: text('scope'),
  createdAt: text('createdAt')
    .default(sql`(datetime('now'))`)
    .notNull(),
})

export const mcpOAuthCodes = sqliteTable(
  'mcp_oauth_codes',
  {
    codeHash: text('codeHash').primaryKey().notNull(),
    familyId: text('familyId').notNull(),
    clientId: text('clientId')
      .notNull()
      .references(() => mcpOAuthClients.clientId, { onDelete: 'cascade' }),
    userId: text('userId').notNull(),
    appId: text('appId').notNull(),
    redirectUri: text('redirectUri').notNull(),
    codeChallenge: text('codeChallenge').notNull(),
    codeChallengeMethod: text('codeChallengeMethod').default('S256').notNull(),
    scope: text('scope').default('').notNull(),
    resource: text('resource'),
    expiresAt: text('expiresAt').notNull(),
    usedAt: text('usedAt'),
    createdAt: text('createdAt')
      .default(sql`(datetime('now'))`)
      .notNull(),
  },
  (table) => [
    index('mcp_oauth_codes_client_idx').on(table.clientId),
    index('mcp_oauth_codes_expires_idx').on(table.expiresAt),
  ],
)

export const mcpOAuthTokens = sqliteTable(
  'mcp_oauth_tokens',
  {
    id: text('id').primaryKey().notNull(),
    familyId: text('familyId').notNull(),
    tokenHash: text('tokenHash').notNull(),
    tokenType: text('tokenType').notNull(),
    clientId: text('clientId')
      .notNull()
      .references(() => mcpOAuthClients.clientId, { onDelete: 'cascade' }),
    userId: text('userId').notNull(),
    appId: text('appId').notNull(),
    scope: text('scope').default('').notNull(),
    resource: text('resource'),
    expiresAt: text('expiresAt').notNull(),
    revokedAt: text('revokedAt'),
    lastUsedAt: text('lastUsedAt'),
    createdAt: text('createdAt')
      .default(sql`(datetime('now'))`)
      .notNull(),
  },
  (table) => [
    uniqueIndex('mcp_oauth_tokens_hash_idx').on(table.tokenHash),
    index('mcp_oauth_tokens_family_idx').on(table.familyId),
    index('mcp_oauth_tokens_user_app_idx').on(table.userId, table.appId),
    index('mcp_oauth_tokens_client_idx').on(table.clientId),
  ],
)

export const mcpOAuthTables = {
  mcpOAuthClients,
  mcpOAuthCodes,
  mcpOAuthTokens,
}

/**
 * Payload `sqliteAdapter` `beforeSchemaInit` hook that merges the MCP OAuth tables
 * into Payload's Drizzle schema.
 */
export function mcpOAuthSchemaHookSqlite<TSchema extends { tables: Record<string, unknown> }>({
  schema,
}: {
  schema: TSchema
}): TSchema {
  return {
    ...schema,
    tables: {
      ...schema.tables,
      ...mcpOAuthTables,
    },
  }
}
