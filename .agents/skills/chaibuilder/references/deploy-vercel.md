# Deploy ChaiBuilder to Vercel

You are deploying the user's ChaiBuilder project to Vercel, at the user's request.

## CONTEXT (why the steps look the way they do)
- The ChaiBuilder SQLite project uses Next.js (`16.4.6`), Payload CMS (`3.88.0`), `@payloadcms/db-sqlite`, and `@libsql/client`.
- Required production variables are `DATABASE_URL`, `DATABASE_AUTH_TOKEN`, `PAYLOAD_SECRET`, `CHAIBUILDER_APP_KEY`, and `NEXT_PUBLIC_SERVER_URL`.
- `src/proxy.ts` calls `isConfigured()` from `src/lib/is-configured.ts` (`DATABASE_URL`, `PAYLOAD_SECRET`, `CHAIBUILDER_APP_KEY`). If any of these three variables is unset, every route redirects to `/setup`.
- `src/payload.config.ts` disables `prodMigrations` intentionally so `next build` never runs migrations or hangs on interactive prompts.
- Running `payload.db.migrate` inside `/setup` on Vercel can time out on cold remote database connections. Migrate and seed remotely from the local machine instead, then deploy once.
- `src/app/(setup)/lib/create-app-record.ts` inserts rows into `apps`, `apps_online`, `app_users`, `app_pages`, and `app_pages_online` with the exact shapes used by `/setup` and the ChaiBuilder CLI. It has no Next.js or Payload imports, so `tsx` runs it directly.
- Payload `3.88.0` hashes passwords with `crypto.pbkdf2Sync(password, salt, 25000, 512, 'sha256')` and a 32-byte hex salt (`randomBytes(32).toString('hex')`).
- `src/collections/Users.ts` keeps `users.role` as `'none'` for site owners. It grants site-admin access through `app_users.role = 'admin'` with `permissions = '["*"]'`.
- Without `BUCKET_NAME`, `AWS_ACCESS_KEY_ID`, and `AWS_SECRET_ACCESS_KEY`, uploaded media goes to local disk and disappears on every deploy.

## RULES
1. Run the steps below in order, exactly as written.
2. Show live step progress as each step starts and finishes: use the host agent's native step-progress tool (for example `update_steps` or `TodoWrite`) when available, and print the compact checklist plus one short status sentence at phase boundaries or when pausing for user input.
3. If a command fails, print the matching line from ERRORS and stop.
4. Never print `.env` contents (it holds secrets).
5. Never pass secret values (tokens, passwords, `PAYLOAD_SECRET`) as visible CLI arguments or print them to chat. Pass secrets through `chmod 600` temp files or stdin, and delete temp files immediately after use.
6. Never overwrite an existing user row or database password. Stop if the email already exists.
7. Run one production deploy only after migrations, seeding, and Vercel production environment variables are complete (except in the `/setup` browser fallback branch).
8. Never invent keys, secrets, passwords, emails, or target resources. Always stop at Step 2 and wait for the user's reply before editing files, writing `.env`, or touching remote resources.

## CHECKLIST
Symbols: ⬜ not started · ⏳ running · ✅ done. Update and reprint after each step:
```
⬜ Pre-flight checks
⬜ Ask inputs
⬜ Provision database
⬜ Run remote migrations
⬜ Seed admin user and site
⬜ Configure Vercel environment variables
⬜ Deploy to Vercel
⬜ Verify
⬜ Final output
```

---

## STEP 1 — Pre-flight checks
Detect the package manager from the lockfile in the project root:
- `pnpm-lock.yaml` → `<pm>` is `pnpm`
- `package-lock.json` → `<pm>` is `npm` (use `npx` for local binaries)
- `yarn.lock` → `<pm>` is `yarn`

Confirm these required files exist:
- `src/payload.config.ts`
- `src/chaibuilder.config.ts`
- `src/proxy.ts`
- `src/app/(setup)/lib/create-app-record.ts`
- `src/app/(setup)/lib/db.ts`
- `src/migrations/index.ts`

Check CLI tools, `.vercelignore`, `PAYLOAD_ADMIN_ROUTE`, and build:
```bash
which vercel && vercel whoami
which turso || echo "TURSO_CLI_MISSING"
test -f .vercelignore && cat .vercelignore || echo "VERCELIGNORE_MISSING"
grep -q '^PAYLOAD_ADMIN_ROUTE=' .env 2>/dev/null && echo "CUSTOM_ADMIN_ROUTE_SET" || echo "ADMIN_ROUTE=/admin"
<pm> build
```
- If `vercel` is missing, print the "Vercel CLI missing" error and stop.
- If `vercel whoami` fails, print the "Vercel not logged in" error and stop.
- If `<pm> build` fails, print the "Build failed" error and stop.
- Do not stop if `turso` is missing; record that `turso` is unavailable for Step 2.
- Record `<admin-route>` from `PAYLOAD_ADMIN_ROUTE` (default `/admin`) without printing other `.env` values.
- Confirm `.vercelignore` excludes `.env`, `.env.*`, `*.db`, `*.db-wal`, and `*.db-shm`. If missing or incomplete, record it so it is created or updated before any `vercel deploy`.

## STEP 2 — Ask inputs (HARD STOP)
Give a 2–3 line summary of what Step 1 found (CLI availability, `.vercelignore` status, `<admin-route>`, and build status).
Read the default project name from `package.json` (`name`) or the folder name. Ask every missing decision in ONE structured prompt:
- **Project name** (`<project-name>`): Vercel project name (default: folder name).
- **Site name** (`<app-name>`): Display name stored in `apps.name` (default: `<project-name>`).
- **Admin email** (`<admin-email>`): Login email for the first admin account.
- **Admin password**: Ask the user for a password of at least 4 characters (offer Option A: user enters it into a mode-`600` temp file and replies `done`, or Option B: user supplies it here without echoing it back).
- **Custom domain** (optional): Production origin URL (default: `https://<project-name>.vercel.app`).
- **Database option**:
  - `Turso CLI auto-create (Recommended)` — offer as default only when `turso` is installed and `turso auth whoami` succeeds.
  - `Existing libSQL URL and token` — user supplies a `libsql://` URL and auth token (offer Option A: user places them in a mode-`600` temp file, or Option B: user provides them without echoing).
  - `Browser /setup fallback` — deploy once unconfigured and finish in the browser at `/setup`.

**HARD STOP: End your turn and wait for the user's reply before running Step 3.** Never invent credentials, passwords, admin emails, database URLs, or target Vercel projects.

If the user selects `Browser /setup fallback`, skip Steps 4 through 8.

## STEP 3 — Provision database
Create a private temp directory for secrets:
```bash
TMP_DIR="$(mktemp -d)"
chmod 700 "$TMP_DIR"
```
Delete `$TMP_DIR` (`rm -rf "$TMP_DIR"`) on exit, success, or error.

Follow the selected branch:
- **Turso CLI auto-create:**
  1. Choose a lowercase database name from `<project-name>` (for example `<db-name>`).
  2. Create the database and save URL and token without printing the token:
     ```bash
     turso db create <db-name>
     turso db show <db-name> --url | tr -d '\r\n' > "$TMP_DIR/db-url"
     turso db tokens create <db-name> | tr -d '\r\n' > "$TMP_DIR/db-token"
     chmod 600 "$TMP_DIR/db-url" "$TMP_DIR/db-token"
     ```
  3. Confirm the URL starts with `libsql://`. If not, delete `$TMP_DIR`, print the "Database connection failed" error, and stop.
- **Existing libSQL URL and token:**
  1. Write the URL and token without trailing newlines into `$TMP_DIR/db-url` and `$TMP_DIR/db-token` (mode `600`).
  2. Test connectivity with `openDb` from `src/app/(setup)/lib/db.ts`:
     ```bash
     DATABASE_URL="$(cat "$TMP_DIR/db-url")" \
     DATABASE_AUTH_TOKEN="$(cat "$TMP_DIR/db-token")" \
     <pm> exec tsx -e "import { openDb } from './src/app/(setup)/lib/db'; const c = openDb({ url: process.env.DATABASE_URL!, authToken: process.env.DATABASE_AUTH_TOKEN }); c.execute('SELECT 1').then(() => { console.log('DB_OK'); c.close(); }).catch((e) => { console.error(e.message); process.exit(1); });"
     ```
  3. If the check fails, delete `$TMP_DIR`, print the "Database connection failed" error, and stop.
- **Browser /setup fallback:**
  1. Ensure `.vercelignore` exists and excludes `.env`, `.env.*`, `*.db`, `*.db-wal`, and `*.db-shm` before deploying so local `.env` and SQLite files are never uploaded.
  2. Run `vercel link --yes --project <project-name>`. Note: `vercel link` may append `.env*` to `.gitignore`, create `.env.local`, or print a non-fatal Git repo connection warning; run `git status --short` after linking and keep `.gitignore` clean and `.env.local` uncommitted.
  3. Run `vercel deploy --prod --yes` with no database environment variables set (`src/proxy.ts` redirects all routes to `/setup`).
  4. Delete `$TMP_DIR`.
  5. Tell the user to open `<deployment-url>/setup`, finish the wizard, paste the generated variables in Vercel **Settings → Environment Variables**, and redeploy once.
  6. Go directly to Step 9 (Final output) and note setup completed via `/setup`.

## STEP 4 — Run remote migrations
Generate `PAYLOAD_SECRET` without printing it:
```bash
openssl rand -hex 32 | tr -d '\r\n' > "$TMP_DIR/payload-secret"
chmod 600 "$TMP_DIR/payload-secret"
```
Run the migrations from `src/migrations/` against the remote libSQL database:
```bash
DATABASE_URL="$(cat "$TMP_DIR/db-url")" \
DATABASE_AUTH_TOKEN="$(cat "$TMP_DIR/db-token")" \
PAYLOAD_SECRET="$(cat "$TMP_DIR/payload-secret")" \
PAYLOAD_DB_PUSH=false \
<pm> payload migrate
```
If the command fails, delete `$TMP_DIR`, print the "Migration failed" error, and stop.

## STEP 5 — Seed admin user and site
Save the admin password to `$TMP_DIR/admin-password` (mode `600`, no trailing newline) without printing it. Write a temporary script `$TMP_DIR/seed.mts`:
```ts
import { pbkdf2Sync, randomBytes, randomUUID } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.cwd()
const { createAppRecord, findUserIdByEmail } = await import(
  pathToFileURL(resolve(root, 'src/app/(setup)/lib/create-app-record.ts')).href
)
const { openDb } = await import(
  pathToFileURL(resolve(root, 'src/app/(setup)/lib/db.ts')).href
)

const email = process.env.SEED_ADMIN_EMAIL!.trim().toLowerCase()
const appName = process.env.SEED_APP_NAME!.trim()
const password = process.env.SEED_ADMIN_PASSWORD!
const client = openDb({
  url: process.env.DATABASE_URL!,
  authToken: process.env.DATABASE_AUTH_TOKEN || undefined,
})

try {
  const existing = await findUserIdByEmail(client, email)
  if (existing) {
    throw new Error('USER_EXISTS')
  }
  const userId = randomUUID()
  const salt = randomBytes(32).toString('hex')
  const hash = pbkdf2Sync(password, salt, 25000, 512, 'sha256').toString('hex')
  await client.execute({
    sql: `INSERT INTO users (id, email, salt, hash, role) VALUES (?, ?, ?, ?, ?)`,
    args: [userId, email, salt, hash, 'none'],
  })
  const { appId } = await createAppRecord(client, { appName, userId })
  writeFileSync(process.env.SEED_APP_KEY_FILE!, appId, { mode: 0o600 })
  console.log('SEED_OK')
} finally {
  client.close()
}
```
Run the script from the project root:
```bash
DATABASE_URL="$(cat "$TMP_DIR/db-url")" \
DATABASE_AUTH_TOKEN="$(cat "$TMP_DIR/db-token")" \
SEED_APP_NAME="<app-name>" \
SEED_ADMIN_EMAIL="<admin-email>" \
SEED_ADMIN_PASSWORD="$(cat "$TMP_DIR/admin-password")" \
SEED_APP_KEY_FILE="$TMP_DIR/app-key" \
<pm> exec tsx "$TMP_DIR/seed.mts"
```
Delete `$TMP_DIR/admin-password` and `$TMP_DIR/seed.mts` immediately after the command exits.
- If the script reports `USER_EXISTS`, delete `$TMP_DIR`, print the "User exists" error, and stop.
- If seeding fails for any other reason, delete `$TMP_DIR`, print the "Seed failed" error, and stop.

## STEP 6 — Configure Vercel environment variables
Ensure `.vercelignore` exists and excludes `.env`, `.env.*`, `*.db`, `*.db-wal`, and `*.db-shm` before deploying so local `.env` and SQLite files are never uploaded.

Link the project to Vercel:
```bash
vercel link --yes --project <project-name>
git status --short
```
Note: `vercel link` may append `.env*` to `.gitignore`, create `.env.local`, or print a non-fatal Git repo connection warning. Keep `.gitignore` clean and `.env.local` uncommitted.
Write the canonical production origin URL (use the custom domain if the user provided one):
```bash
printf '%s' 'https://<project-name>.vercel.app' > "$TMP_DIR/server-url"
chmod 600 "$TMP_DIR/server-url"
```
Upload all five production environment variables from `$TMP_DIR` through stdin redirection so secrets never appear in shell output:
```bash
vercel env add DATABASE_URL production --sensitive --yes < "$TMP_DIR/db-url"
vercel env add DATABASE_AUTH_TOKEN production --sensitive --yes < "$TMP_DIR/db-token"
vercel env add PAYLOAD_SECRET production --sensitive --yes < "$TMP_DIR/payload-secret"
vercel env add CHAIBUILDER_APP_KEY production --sensitive --yes < "$TMP_DIR/app-key"
vercel env add NEXT_PUBLIC_SERVER_URL production --no-sensitive --yes < "$TMP_DIR/server-url"
```
If a variable already exists, ask the user before replacing it (`vercel env rm <NAME> production --yes`, then add the new value).

Delete all temporary secret files immediately:
```bash
rm -rf "$TMP_DIR"
```
If `BUCKET_NAME` is not set in Vercel production env, record a reminder for Step 9 to follow [configure-storage-bucket.md](./configure-storage-bucket.md).

## STEP 7 — Deploy to Vercel
Run one production deploy:
```bash
vercel deploy --prod --yes
```
Record the production deployment URL (`<deployment-url>`) printed by the CLI.
- If the deploy fails, print the "Deploy failed" error and stop.
- If Vercel assigns a production URL different from `NEXT_PUBLIC_SERVER_URL`, tell the user to update `NEXT_PUBLIC_SERVER_URL` in Vercel **Settings → Environment Variables** and redeploy once.

## STEP 8 — Verify
Check HTTP responses and runtime logs (using `<admin-route>`, default `/admin`):
```bash
curl -sS -o /dev/null -w "/ -> %{http_code} %{redirect_url}\n" "<deployment-url>/"
curl -sS -o /dev/null -w "<admin-route>/login -> %{http_code}\n" "<deployment-url><admin-route>/login"
vercel logs --deployment "<deployment-url>" --query 'level:error' --since 10m --non-interactive
```
Confirm:
- `/` returns HTTP `200` and `redirect_url` is empty (no redirect to `/setup`).
- `<admin-route>/login` returns HTTP `200`.
- `vercel logs` shows no startup, database, or migration errors.
- `$TMP_DIR` no longer exists.

If `/` redirects to `/setup`, print the "Redirects to setup" error and stop.
If `/` or `/setup` returns HTTP `500` referencing a local `file:./*.db` path, print the "Local .env uploaded" error and stop.

## STEP 9 — Final output
Print this summary table and completion line (add a short `Warnings / Notes` section below if any check failed, skipped, or requires follow-up):

| Item | Value |
|---|---|
| Live URL | `<deployment-url>` |
| Admin Login | `<deployment-url><admin-route>/login` |
| Editor | `<deployment-url><admin-route>/editor` |
| Database | Remote libSQL (`DATABASE_URL` set as sensitive secret) |
| Env vars set | `DATABASE_URL`, `DATABASE_AUTH_TOKEN`, `PAYLOAD_SECRET`, `CHAIBUILDER_APP_KEY`, `NEXT_PUBLIC_SERVER_URL` |
| Verification | `/` HTTP 200 (no `/setup` redirect), `<admin-route>/login` HTTP 200 |
| Optional next guides | [configure-storage-bucket.md](./configure-storage-bucket.md) (if `BUCKET_NAME` is unset), [connect-mcp.md](./connect-mcp.md) (for `/api/mcp`) |

**ChaiBuilder is deployed to Vercel and ready at `<deployment-url><admin-route>/login`.**

---

## ERRORS (print one line, then stop)
- Vercel CLI missing: `vercel CLI is not installed. Run "npm i -g vercel" and retry.`
- Vercel not logged in: `vercel CLI is not signed in. Run "vercel login" and retry.`
- Build failed: `<pm> build failed locally. Fix the build errors before deploying to Vercel.`
- Local .env uploaded: `ERROR: Local .env was uploaded to Vercel (500 on / or /setup). Add .env, .env.*, and *.db to .vercelignore and redeploy.`
- Database connection failed: `Could not connect to the libSQL database. Check DATABASE_URL and DATABASE_AUTH_TOKEN and retry.`
- Migration failed: `Remote "payload migrate" failed. Check database credentials and ensure PAYLOAD_DB_PUSH is not true.`
- User exists: `An account with <admin-email> already exists in this database. Use another email or finish via /setup.`
- Seed failed: `Could not seed the admin user or site record. Verify migrations ran and check database permissions.`
- Env var failed: `Could not set Vercel environment variables. Verify project linking with "vercel link" and retry.`
- Deploy failed: `Vercel production deploy failed. Run "vercel logs --deployment <deployment-url> --non-interactive" and inspect the build log.`
- Redirects to setup: `Live site redirected to /setup. Confirm DATABASE_URL, PAYLOAD_SECRET, and CHAIBUILDER_APP_KEY exist in Vercel Production env and redeploy.`
