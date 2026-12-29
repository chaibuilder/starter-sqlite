import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE \`mcp_oauth_clients\` (
  	\`clientId\` text PRIMARY KEY NOT NULL,
  	\`clientSecretHash\` text,
  	\`clientName\` text,
  	\`clientUri\` text,
  	\`logoUri\` text,
  	\`redirectUris\` text NOT NULL,
  	\`grantTypes\` text NOT NULL,
  	\`responseTypes\` text NOT NULL,
  	\`tokenEndpointAuthMethod\` text DEFAULT 'client_secret_post' NOT NULL,
  	\`scope\` text,
  	\`createdAt\` text DEFAULT (datetime('now')) NOT NULL
  );
  `)
  await db.run(sql`CREATE TABLE \`mcp_oauth_codes\` (
  	\`codeHash\` text PRIMARY KEY NOT NULL,
  	\`familyId\` text NOT NULL,
  	\`clientId\` text NOT NULL,
  	\`userId\` text NOT NULL,
  	\`appId\` text NOT NULL,
  	\`redirectUri\` text NOT NULL,
  	\`codeChallenge\` text NOT NULL,
  	\`codeChallengeMethod\` text DEFAULT 'S256' NOT NULL,
  	\`scope\` text DEFAULT '' NOT NULL,
  	\`resource\` text,
  	\`expiresAt\` text NOT NULL,
  	\`usedAt\` text,
  	\`createdAt\` text DEFAULT (datetime('now')) NOT NULL,
  	FOREIGN KEY (\`clientId\`) REFERENCES \`mcp_oauth_clients\`(\`clientId\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`mcp_oauth_codes_client_idx\` ON \`mcp_oauth_codes\` (\`clientId\`);`)
  await db.run(sql`CREATE INDEX \`mcp_oauth_codes_expires_idx\` ON \`mcp_oauth_codes\` (\`expiresAt\`);`)
  await db.run(sql`CREATE TABLE \`mcp_oauth_tokens\` (
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`familyId\` text NOT NULL,
  	\`tokenHash\` text NOT NULL,
  	\`tokenType\` text NOT NULL,
  	\`clientId\` text NOT NULL,
  	\`userId\` text NOT NULL,
  	\`appId\` text NOT NULL,
  	\`scope\` text DEFAULT '' NOT NULL,
  	\`resource\` text,
  	\`expiresAt\` text NOT NULL,
  	\`revokedAt\` text,
  	\`lastUsedAt\` text,
  	\`createdAt\` text DEFAULT (datetime('now')) NOT NULL,
  	FOREIGN KEY (\`clientId\`) REFERENCES \`mcp_oauth_clients\`(\`clientId\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`mcp_oauth_tokens_hash_idx\` ON \`mcp_oauth_tokens\` (\`tokenHash\`);`)
  await db.run(sql`CREATE INDEX \`mcp_oauth_tokens_family_idx\` ON \`mcp_oauth_tokens\` (\`familyId\`);`)
  await db.run(sql`CREATE INDEX \`mcp_oauth_tokens_user_app_idx\` ON \`mcp_oauth_tokens\` (\`userId\`,\`appId\`);`)
  await db.run(sql`CREATE INDEX \`mcp_oauth_tokens_client_idx\` ON \`mcp_oauth_tokens\` (\`clientId\`);`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP TABLE \`mcp_oauth_tokens\`;`)
  await db.run(sql`DROP TABLE \`mcp_oauth_codes\`;`)
  await db.run(sql`DROP TABLE \`mcp_oauth_clients\`;`)
}
