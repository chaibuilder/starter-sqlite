// Any setup scripts you might need go here

// Load .env files
import 'dotenv/config'

// Integration tests must never write to the real (remote) DATABASE_URL from
// .env. Point Payload at a disposable local SQLite file with schema push on so
// tables are created on the fresh file (wiped per run in vitest.globalSetup).
process.env.DATABASE_URL = 'file:./.test.payload.db'
delete process.env.DATABASE_AUTH_TOKEN
process.env.PAYLOAD_DB_PUSH = 'true'

// A configured site's .env must not leak into tests either: with these set,
// `isConfigured()` is true (setup actions refuse to run), the app key points at
// a site that does not exist in the test database, and uploads would go to the
// real bucket. Tests that need one of these set it themselves, as CI (no .env) does.
for (const key of [
  'PAYLOAD_SECRET',
  'CHAIBUILDER_APP_KEY',
  'NEXT_PUBLIC_SERVER_URL',
  'BUCKET_NAME',
  'AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY',
  'S3_REGION',
  'S3_ENDPOINT',
  'OPENROUTER_API_KEY',
  'AI_GATEWAY_API_KEY',
  'OPENAI_COMPATIBLE_API_KEY',
]) {
  delete process.env[key]
}
