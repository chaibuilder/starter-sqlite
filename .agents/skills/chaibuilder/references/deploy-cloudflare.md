# Deploy ChaiBuilder to Cloudflare Workers

You are adapting and deploying the user's ChaiBuilder project to Cloudflare Workers, at the user's request.

## CONTEXT (why the steps look the way they do)
- A default ChaiBuilder project does not ship `cloudflare.config.ts`, `vite.config.ts`, `src/vinext/`, or `scripts/vinext/` out of the box. You must add them before building for Workers.
- The ChaiBuilder Cloudflare Workers stack runs `vinext` on Vite 8 with `@cloudflare/vite-plugin`, `nodejs_compat`, compatibility date `2026-11-10`, and the `cf` CLI (`cf deploy --prebuilt`).
- Local SQLite files (`file:./payload.db`) do not exist on Workers. SQLite-based ChaiBuilder projects use `@payloadcms/db-sqlite` with `@libsql/client` (`createLibsqlDB` from `chaipro/db/libsql`). Use a remote libSQL/Turso database with `DATABASE_URL` and `DATABASE_AUTH_TOKEN` declared as `bindings.secret()`.
- `chaipro/db/d1` exports `createD1Db` (deprecated alias `createD1DB`) for ChaiBuilder's Drizzle handle, but `@payloadcms/db-sqlite` expects `@libsql/client` instead of a D1 binding. Keep remote libSQL/Turso unless you replace Payload's DB adapter.
- Media storage options on Workers:
  - **R2 binding (recommended):** install `@payloadcms/storage-r2` matching the project's Payload version (`3.88.0`), bind `MEDIA_BUCKET`, and register `R2ClientUploadHandler` in `admin.dependencies` before running `pnpm generate:importmap`. Without that import-map entry, `/admin` renders blank.
  - **S3-compatible credentials:** keep `@payloadcms/storage-s3` and declare `BUCKET_NAME`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_REGION`, and `S3_ENDPOINT` as `bindings.secret()`.
- `src/collections/Media.ts` already defines `prefix` with a function default `() => getMediaStoragePrefix()`, so `media.prefix` stays in the schema across adapters. Pass `alwaysInsertFields: true` on `r2Storage` to keep parity.
- Only secrets declared with `bindings.secret()` in `cloudflare.config.ts` appear on `process.env` inside the Worker.
- Workers cannot load native addons (`sharp` or `konva`'s Node `canvas` entry). Server builds swap `sharp` to `src/vinext/sharp-stub.ts` (`export default undefined`), so uploads made on Workers have no resized variants.
- `workerd` forbids `crypto.getRandomValues` (and `nanoid`) in global scope. `src/app/(frontend)/[[...slug]]/page.tsx` currently calls `registerProjectFonts()`, `loadWebBlocks()`, and `registerCustomBlocks()` at module top level; move them into a lazy per-isolate helper awaited inside request handlers.
- PBKDF2 gap: Projects on Payload `3.88.0`, which hashes passwords with `25000` PBKDF2-SHA256 iterations (under `workerd`'s `100000` cap). If you upgrade to Payload `3.90.0+` (`600000` iterations, prefix `pbkdf2-sha256-v1:`), add `src/vinext/crypto.workers.ts` with `@noble/hashes` and the `pbkdf2CryptoOnServer()` Vite transform, and use the Workers Paid plan (about 0.6 s CPU per login).
- Page-style dedup gap: `src/vinext/platform-setup.workers.ts` uses `setChaiGlobalCssSource` to read `public/chaistyles.css` from the `ASSETS` binding instead of disk. `chaipro@0.5.4` does not export `setChaiGlobalCssSource`, whereas `chaipro@0.6.1+` exports `setChaiGlobalCssSource` from `chaipro/nextjs/server`. Inspect `node_modules/chaipro/dist/nextjs/server.d.ts` in Step 1 to confirm for the installed version. Without it, Workers page renders fall back to unfiltered inline CSS.
- Cloudflare caps uploaded Worker sourcemaps at 60 MiB. Set `sourcemap: false` on the `rsc` and `ssr` Vite environments.
- Every custom domain attached in the dashboard must also appear in `cloudflare.config.ts` under `domains`, or the next `cf deploy` detaches it.

## RULES
1. Run the steps below in order, exactly as written.
2. Show live step progress as each step starts and finishes: use the host agent's native step-progress tool (for example `update_steps` or `TodoWrite`) when available, and print the compact checklist plus one short status sentence at phase boundaries or when pausing for user input.
3. If a command fails, print the matching line from ERRORS and stop.
4. Never print `.env` contents (it holds secrets).
5. Never commit secret files, `.dev.vars`, or temporary secret JSON files. Pass secrets through `chmod 600` temp files and delete them on exit.
6. Never use `file:` SQLite URLs on Workers. Always declare and upload remote `DATABASE_URL` and `DATABASE_AUTH_TOKEN`.
7. Confirm `R2ClientUploadHandler` appears in `src/app/(payload)/admin/importMap.js` whenever R2 storage is enabled.
8. Never invent keys, secrets, passwords, emails, or target resources. Always stop at Step 2 and wait for the user's reply before editing files, writing `.env`, or touching remote resources.

## CHECKLIST
Symbols: ⬜ not started · ⏳ running · ✅ done. Update and reprint after each step:
```
⬜ Pre-flight checks
⬜ Ask inputs
⬜ Install Workers dependencies
⬜ Add Workers config and swap modules
⬜ Prepare lazy registration and storage
⬜ Provision Cloudflare and database resources
⬜ Migrate and seed remote database
⬜ Build Worker
⬜ Deploy Worker with secrets
⬜ Verify
⬜ Final output
```

---

## STEP 1 — Pre-flight checks
Detect the package manager from the lockfile in the project root:
- `pnpm-lock.yaml` → `<pm>` is `pnpm`
- `package-lock.json` → `<pm>` is `npm` (use `npx` for local binaries)
- `yarn.lock` → `<pm>` is `yarn`

Read `package.json` and confirm:
- Payload version (`payload`, `@payloadcms/db-sqlite`, `@payloadcms/storage-s3` — currently `3.88.0`).
- React version (`react` and `react-dom` — `19.3.1` works with `vinext`).
- `scripts/generate-chaistyles.mjs`, `src/payload.config.ts`, `src/chaibuilder.config.ts`, and `src/app/(frontend)/[[...slug]]/page.tsx` exist.
- Check whether `cloudflare.config.ts`, `vite.config.ts`, or `src/vinext/` already exist so you do not overwrite custom edits.

Check CLI availability, `PAYLOAD_ADMIN_ROUTE`, and `setChaiGlobalCssSource` export:
```bash
which cf || echo "CF_MISSING"
which turso || echo "TURSO_CLI_MISSING"
grep -q '^PAYLOAD_ADMIN_ROUTE=' .env 2>/dev/null && echo "CUSTOM_ADMIN_ROUTE_SET" || echo "ADMIN_ROUTE=/admin"
grep -q "setChaiGlobalCssSource" node_modules/chaipro/dist/nextjs/server.d.ts 2>/dev/null && echo "GLOBAL_CSS_SOURCE_EXPORTED=true" || echo "GLOBAL_CSS_SOURCE_EXPORTED=false"
```
Record `<admin-route>` (default `/admin`) without printing other `.env` values. If `payload` is `3.90.0` or newer, record that `src/vinext/crypto.workers.ts` and `@noble/hashes` are required in Steps 3 and 4.

## STEP 2 — Ask inputs (HARD STOP)
Give a 2–3 line summary of what Step 1 found (installed `chaipro` / `payload` versions, `cf` / `turso` availability, `setChaiGlobalCssSource` export status, `<admin-route>`, and whether Workers files already exist).
Ask every missing decision in ONE structured prompt:
- **Worker name** (`<worker-name>`): Cloudflare Worker name (default: `package.json` `name`).
- **Custom domain** (optional): Production domain to declare in `domains` (default: none, use `*.workers.dev`).
- **Production URL** (`<server-url>`): `https://<domain>` or `https://<worker-name>.<account-subdomain>.workers.dev`.
- **Media storage option**:
  - `Cloudflare R2 binding (Recommended)` — creates or uses R2 bucket `<bucket-name>` with `@payloadcms/storage-r2`.
  - `S3-compatible credentials` — keeps `@payloadcms/storage-s3` with Worker secrets.
- **Database option**:
  - `Turso CLI auto-create (Recommended)` (only when `turso` is installed and `turso auth whoami` succeeds).
  - `Existing libSQL URL and token` (offer Option A: user writes values into a mode-`600` temp file and replies `done`, or Option B: user provides them without echoing).
- **Site name** (`<app-name>`), **admin email** (`<admin-email>`), and **admin password** (for initial seeding if the database is empty; offer safe secret entry as above).

**HARD STOP: End your turn and wait for the user's reply before running Step 3.** Never invent credentials, passwords, emails, database URLs, or target Cloudflare resources.

## STEP 3 — Install Workers dependencies
Install the Workers build and deploy packages:
```bash
<pm> add -D vinext@^1.4.4 @vinext/cloudflare@^1.3.3 @cloudflare/vite-plugin@2.0.0-beta.v.12 @tailwindcss/vite@4.3.3 vite@8.3.0 cf@1.0.0-beta.28
```
If the user selected **Cloudflare R2 binding**, install the R2 adapter matching the project's Payload version:
```bash
<pm> add @payloadcms/storage-r2@3.88.0
```
If the project uses Payload `3.90.0` or newer, also install `@noble/hashes`:
```bash
<pm> add @noble/hashes@^2.4.0
```
If using `pnpm`, allow the `workerd` install script in `pnpm-workspace.yaml` if `pnpm` blocks it during install.

Check `cf`:
```bash
npx cf --version
```
If `cf` requires login, ask the user to authenticate before Step 6.

## STEP 4 — Add Workers config and swap modules
Keep `next.config.ts` and `postcss.config.js` untouched so Next.js and Vercel builds continue to work. Add these files:

1. **`src/vinext/cloudflare-workers.d.ts`** — minimal module declaration for `tsc`:
   ```ts
   declare module 'cloudflare:workers' {
     export const env: Record<string, unknown>
   }
   ```
2. **`src/vinext/sharp-stub.ts`** — replaces native `sharp` in the server build:
   ```ts
   const sharp = undefined
   export default sharp
   ```
3. **`src/vinext/media-storage.workers.ts`** (only when using the R2 binding):
   ```ts
   import { r2Storage } from '@payloadcms/storage-r2'
   import { env } from 'cloudflare:workers'
   import type { Plugin } from 'payload'
   import { getAppStoragePrefix } from '@/utilities/getAppStoragePrefix'

   type R2Bucket = Parameters<typeof r2Storage>[0]['bucket']

   export function mediaStorage(): Plugin {
     const bucket = (env as { MEDIA_BUCKET?: R2Bucket }).MEDIA_BUCKET
     return r2Storage({
       enabled: Boolean(bucket),
       alwaysInsertFields: true,
       bucket: bucket as R2Bucket,
       collections: {
         media: {
           prefix: `${getAppStoragePrefix()}/`,
         },
       },
     })
   }
   ```
   Also add **`src/lib/media-storage.ts`** exporting the existing `s3Storage` plugin block from `src/payload.config.ts`, so Node builds keep S3/disk behavior and Vite swaps `src/lib/media-storage` to `src/vinext/media-storage.workers.ts` on Workers.
4. **`src/vinext/crypto.workers.ts`** (only if Payload is `3.90.0+`): wrap `node:crypto` and override `pbkdf2` and `pbkdf2Sync` to call `@noble/hashes/pbkdf2.js` (`sha256` / `sha512`) above `100_000` iterations.
5. **`cloudflare.config.ts`** — declare the Worker, bindings, observability, custom domains (if any), and secrets:
   ```ts
   import { bindings, defineConfig, defineWorker } from 'cf/config'

   export default defineConfig({
     worker: defineWorker({
       name: '<worker-name>',
       entrypoint: 'vinext/server/fetch-handler',
       compatibilityDate: '2026-11-10',
       compatibilityFlags: ['nodejs_compat'],
       // List every custom domain here or cf deploy detaches it.
       // domains: ['<custom-domain>'],
       observability: {
         enabled: true,
         logs: { enabled: true, invocationLogs: true },
         traces: { enabled: true },
       },
       assets: {
         htmlHandling: 'none',
         notFoundHandling: 'none',
         runWorkerFirst: ['/*', '!/_next/static/*', '!/*/_next/static/*'],
       },
       env: {
         ASSETS: bindings.assets(),
         VINEXT_KV_CACHE: bindings.kv({ id: '<kv-namespace-id>' }),
         // Include only when the R2 binding option is selected:
         MEDIA_BUCKET: bindings.r2({ name: '<bucket-name>', dev: { remote: true } }),
         DATABASE_URL: bindings.secret(),
         DATABASE_AUTH_TOKEN: bindings.secret(),
         PAYLOAD_SECRET: bindings.secret(),
         CHAIBUILDER_APP_KEY: bindings.secret(),
         NEXT_PUBLIC_SERVER_URL: bindings.secret(),
         // Include when using S3 credentials instead of the R2 binding:
         // BUCKET_NAME: bindings.secret(),
         // AWS_ACCESS_KEY_ID: bindings.secret(),
         // AWS_SECRET_ACCESS_KEY: bindings.secret(),
         // S3_REGION: bindings.secret(),
         // S3_ENDPOINT: bindings.secret(),
       },
     }),
   })
   ```
   Fill `<kv-namespace-id>` in Step 6.
6. **`vite.config.ts`** — configure `vinext`, `@tailwindcss/vite`, `@cloudflare/vite-plugin`, `kvDataAdapter()`, server module swaps, `konva` browser entry on server, `clientCjsDeps`, `clientExclude`, `css: { postcss: {} }`, and `sourcemap: false` on `rsc` and `ssr`. Include `pbkdf2CryptoOnServer()` only if Payload is `3.90.0+`.
   - Map `workersModules` keys: `sharp` → `./src/vinext/sharp-stub.ts` and (when using R2) `src/lib/media-storage` → `./src/vinext/media-storage.workers.ts`.
   - Set `clientCjsDeps`: `react/compiler-runtime`, `payload > ajv`, `payload > bson-objectid`, `payload > deepmerge`, `payload > pluralize`, `payload > sanitize-filename`, `@payloadcms/ui > md5`, `@payloadcms/ui > object-to-formdata`, `@payloadcms/richtext-lexical > escape-html`.
   - Set `clientExclude`: `payload`, `@payloadcms/next`, `@payloadcms/ui`, `@payloadcms/richtext-lexical`, `@payloadcms/plugin-seo`, `@payloadcms/plugin-cloud-storage`, `@next/third-parties`.
   - Add `"build:vinext": "node scripts/generate-chaistyles.mjs && vite build"` to `package.json`.
   - Add `.dev.vars`, `.cloudflare/`, `.vinext/`, and `dist/` to `.gitignore`.

Do not add `src/vinext/platform-setup.workers.ts` unless the installed `chaipro` package exports `setChaiGlobalCssSource` from `chaipro/nextjs/server`.

## STEP 5 — Prepare lazy registration and storage
1. Move module-level registration out of `src/app/(frontend)/[[...slug]]/page.tsx` into a lazy per-isolate helper `src/lib/chai-blocks.ts` (`ensureChaiBlocks()`). Call `await ensureChaiBlocks()` inside `generateMetadata`, the default `Page` handler, and `src/app/(builder)/api/mcp/route.ts`. This prevents global-scope `crypto.getRandomValues` / `nanoid` errors in `workerd`.
2. Update `src/payload.config.ts`:
   - If using the **R2 binding**, import `mediaStorage` from `@/lib/media-storage` and register `mediaStorage()` in `plugins`.
   - Add `R2ClientUploadHandler` to `admin.dependencies` in `src/payload.config.ts`.
   - Run `<pm> generate:importmap` and confirm `R2ClientUploadHandler` exists in `src/app/(payload)/admin/importMap.js`.
   - If configuring email/SMTP, check `typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers'` and avoid module-load network calls (leave `email` as `undefined` without SMTP, or pass `skipVerify: true`).

## STEP 6 — Provision Cloudflare and database resources
1. Create a Workers KV namespace for `VINEXT_KV_CACHE` (in the Cloudflare dashboard or with `cf`) and write its id into `cloudflare.config.ts`.
2. If using the **R2 binding**, create the bucket:
   ```bash
   npx cf r2 buckets create <bucket-name>
   ```
3. Create a private temp directory and provision the remote libSQL/Turso database:
   ```bash
   TMP_DIR="$(mktemp -d)"
   chmod 700 "$TMP_DIR"
   turso db create <db-name>
   turso db show <db-name> --url | tr -d '\r\n' > "$TMP_DIR/db-url"
   turso db tokens create <db-name> | tr -d '\r\n' > "$TMP_DIR/db-token"
   chmod 600 "$TMP_DIR/db-url" "$TMP_DIR/db-token"
   ```
   If the user chose an existing libSQL database, write its URL and token into `$TMP_DIR/db-url` and `$TMP_DIR/db-token` (mode `600`).

## STEP 7 — Migrate and seed remote database
Generate `PAYLOAD_SECRET`:
```bash
openssl rand -hex 32 | tr -d '\r\n' > "$TMP_DIR/payload-secret"
chmod 600 "$TMP_DIR/payload-secret"
```
Run Payload migrations remotely from the local machine:
```bash
DATABASE_URL="$(cat "$TMP_DIR/db-url")" \
DATABASE_AUTH_TOKEN="$(cat "$TMP_DIR/db-token")" \
PAYLOAD_SECRET="$(cat "$TMP_DIR/payload-secret")" \
PAYLOAD_DB_PUSH=false \
<pm> payload migrate
```
If the database is empty, seed the admin user (Payload `3.88.0` uses `pbkdf2Sync(password, salt, 25000, 512, 'sha256')` with a `randomBytes(32).toString('hex')` salt) and call `createAppRecord` from `src/app/(setup)/lib/create-app-record.ts`. Write the returned `appId` to `$TMP_DIR/app-key` (mode `600`). Delete the temporary seed script and password file immediately after.

## STEP 8 — Build Worker
Build the Worker bundle:
```bash
NEXT_PUBLIC_SERVER_URL="<server-url>" <pm> build:vinext
```
Confirm `.cloudflare/output` exists.
- If the build fails on a missing export or native addon, print the "Build failed" error and stop.
- Note: `vite dev` inside `workerd` does not start yet because Payload dependencies fail Vite's dependency optimizer. Iterate with `<pm> dev` (Next.js) and validate Workers builds with `<pm> build:vinext` and `npx vite preview --port 3001 --strictPort` (with `.dev.vars`).

## STEP 9 — Deploy Worker with secrets
Build a mode-600 secrets JSON file in `$TMP_DIR` without printing values:
```bash
node -e '
const fs = require("node:fs");
const path = require("node:path");
const [dir, serverUrl] = process.argv.slice(1);
const read = (name) => fs.readFileSync(path.join(dir, name), "utf8").trim();
const secrets = {
  DATABASE_URL: read("db-url"),
  DATABASE_AUTH_TOKEN: read("db-token"),
  PAYLOAD_SECRET: read("payload-secret"),
  CHAIBUILDER_APP_KEY: read("app-key"),
  NEXT_PUBLIC_SERVER_URL: serverUrl,
};
fs.writeFileSync(path.join(dir, "secrets.json"), JSON.stringify(secrets), { mode: 0o600 });
' "$TMP_DIR" "<server-url>"
```
Run the deploy (a new Worker requires its declared secrets on first deploy):
```bash
npx cf deploy --prebuilt --secrets-file "$TMP_DIR/secrets.json"
```
Delete `$TMP_DIR` immediately after deploy finishes:
```bash
rm -rf "$TMP_DIR"
```
For later secret-only updates without redeploying, use:
```bash
npx cf workers secrets bulk --worker <worker-name> --secrets @secrets.json
```
(Shape: `{"KEY":{"type":"secret_text","text":"value"}}`; delete the file immediately after.)

For Workers Builds CI, set build command `<pm> build:vinext`, deploy command `npx cf deploy --prebuilt` (keeps existing secrets), disable preview builds, and set build variable `PNPM_VERSION` when using `pnpm` 10 or newer.

## STEP 10 — Verify
Check the deployed Worker URL (`<server-url>` or `https://<worker-name>.<subdomain>.workers.dev`) using `<admin-route>` (default `/admin`):
```bash
curl -sS -o /dev/null -w "/ -> %{http_code} %{redirect_url}\n" "<server-url>/"
curl -sS -o /dev/null -w "<admin-route>/login -> %{http_code}\n" "<server-url><admin-route>/login"
```
Confirm:
- `/` returns HTTP `200` with no redirect to `/setup`.
- `<admin-route>/login` returns HTTP `200` and does not render blank.
- Login succeeds with the seeded admin account.
- Build failures in Workers Builds appear in `npx cf builds logs get <build-uuid>`.
- Runtime logs and traces appear under **Worker → Observability** in the Cloudflare dashboard.
- `$TMP_DIR` no longer exists.

## STEP 11 — Final output
Print this summary table and completion line (add a short `Warnings / Notes` section below if any check failed, skipped, or requires follow-up):

| Item | Value |
|---|---|
| Worker | `<worker-name>` |
| Live URL | `<server-url>` |
| Admin Login | `<server-url><admin-route>/login` |
| Database | Remote libSQL (`DATABASE_URL` + `DATABASE_AUTH_TOKEN` secrets) |
| Media storage | `R2 binding (MEDIA_BUCKET)` or `S3 secrets` |
| ISR / data cache | Workers KV (`VINEXT_KV_CACHE`) |
| Known gaps | No `sharp` resizing; `setChaiGlobalCssSource`: `<exported / not exported in installed chaipro>`; Payload `3.90+` requires `crypto.workers.ts` shim |

**ChaiBuilder is deployed to Cloudflare Workers and ready at `<server-url><admin-route>/login`.**

---

## ERRORS (print one line, then stop)
- Build failed: `<pm> build:vinext failed. Check Vite swap modules in vite.config.ts and confirm sourcemap is false on rsc and ssr.`
- Missing secrets: `cf deploy rejected missing declared secrets. Confirm every bindings.secret() key in cloudflare.config.ts is present in secrets.json.`
- Blank admin: `/admin rendered blank. Add R2ClientUploadHandler to admin.dependencies in src/payload.config.ts and run "<pm> generate:importmap".`
- Global randomness crash: `Worker failed at startup due to global-scope randomness. Move registerProjectFonts, loadWebBlocks, and registerCustomBlocks into lazy ensureChaiBlocks().`
- Database connection failed: `Worker could not connect to libSQL. Confirm DATABASE_URL uses libsql:// (not file:) and DATABASE_AUTH_TOKEN is uploaded.`
- PBKDF2 login failure: `Login failed with 401 on a correct password. On Payload 3.90+, add src/vinext/crypto.workers.ts with @noble/hashes and pbkdf2CryptoOnServer().`
- Custom domain detached: `Custom domain stopped resolving after deploy. Add the domain to "domains" in cloudflare.config.ts and redeploy.`
- Verification failed: `Live Worker did not return HTTP 200 on / and /admin/login. Check Worker → Observability → Logs in the Cloudflare dashboard.`
