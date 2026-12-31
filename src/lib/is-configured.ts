/**
 * Whether required environment variables are present so the app can query its
 * database (pure env check with no database access).
 */
export function isConfigured(): boolean {
  return Boolean(
    process.env.DATABASE_URL && process.env.PAYLOAD_SECRET && process.env.CHAIBUILDER_APP_KEY,
  )
}
