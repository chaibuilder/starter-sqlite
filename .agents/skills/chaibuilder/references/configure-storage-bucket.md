# Configure Storage Bucket

You are configuring S3-compatible object storage for Media uploads in the user's ChaiBuilder project, at the user's request.

## CONTEXT (why the steps look the way they do)

- Serverless hosts like Vercel do not keep local disk writes across deploys. Without object storage, uploaded files go to local disk and disappear on the next deploy.
- `src/payload.config.ts` enables `s3Storage` only when `getMediaStoragePrefix()` returns a non-empty string. It sets `forcePathStyle: true` for compatibility with Cloudflare R2, Supabase Storage, MinIO, and other S3-compatible endpoints.
- `src/utilities/getAppStoragePrefix.ts` derives a deterministic 20-hex-character bucket prefix from `CHAIBUILDER_APP_KEY`. It requires all four values: `BUCKET_NAME`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, and a canonical UUID `CHAIBUILDER_APP_KEY`.
- `mediaStorageActive` in `src/payload.config.ts` and the `/setup` status checks (`src/app/(setup)/setup/page.tsx` and `src/app/(setup)/lib/status.ts`) check only `BUCKET_NAME`, `AWS_ACCESS_KEY_ID`, and `AWS_SECRET_ACCESS_KEY`. A missing or invalid `CHAIBUILDER_APP_KEY` still silently disables `s3Storage` or throws at runtime.
- `src/collections/Media.ts` already declares the `prefix` field with a function `defaultValue: () => getMediaStoragePrefix()`. Because `s3Storage` reuses that field, the SQLite schema does not change and **no database migration is required**.
- `next.config.ts` configures `images.localPatterns` for `/api/media/file/**`. Payload proxies uploaded files through that route by default, so `images.remotePatterns` changes are optional and only needed when serving media directly from a public bucket or CDN hostname.

## RULES

1. Run the steps below in order, exactly as written.
2. Show live step progress as each step starts and finishes: use the host agent's native step-progress tool (for example `update_steps` or `TodoWrite`) when available, and print the compact checklist plus one short status sentence at phase boundaries or when pausing for user input.
3. If a command fails, print the matching line from ERRORS and stop.
4. Never print .env contents (it holds secrets). Report only key presence, boolean checks, and lengths.
5. Never run a database migration for storage setup unless you changed `src/collections/Media.ts` or another collection schema.
6. Detect the package manager from the repo lockfile (`pnpm-lock.yaml` -> `pnpm`, `yarn.lock` -> `yarn`, `package-lock.json` -> `npm`, `bun.lock`/`bun.lockb` -> `bun`). Use `<pm>` commands; in this repo the lockfile is `pnpm-lock.yaml`.
7. Always write `ChaiBuilder` as one word. Never use real secrets, tokens, emails, or passwords in examples or files — use `<placeholders>`.
8. Never invent keys, secrets, passwords, emails, or target resources. Always stop at Step 2 and wait for the user's reply before changing `.env`, syncing remote envs, or uploading test files.

## CHECKLIST

Symbols: ⬜ not started · ⏳ running · ✅ done. Update and reprint after each step:

```text
⬜ Preflight
⬜ Ask decisions
⬜ Configure env vars
⬜ Optional Next.js images
⬜ Verify
⬜ Final output
```

---

## STEP 1 — Preflight

Inspect the repo without printing any secret values:

1. Check the lockfile to set `<pm>` (`pnpm` when `pnpm-lock.yaml` is present).
2. Confirm these files match the expected wiring:
   - `src/payload.config.ts` (`mediaStorageActive`, `s3Storage`, `forcePathStyle: true`)
   - `src/utilities/getAppStoragePrefix.ts` (`getMediaStoragePrefix()`, `UUID_RE`)
   - `src/collections/Media.ts` (explicit `prefix` field with function `defaultValue`)
   - `next.config.ts` (`images.localPatterns` for `/api/media/file/**`, `images.remotePatterns`)
   - `.env.example` (lists `BUCKET_NAME`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_REGION`, `S3_ENDPOINT`)
3. Check `.env` key presence only (never print values) for:
   - `CHAIBUILDER_APP_KEY`
   - `BUCKET_NAME`
   - `AWS_ACCESS_KEY_ID`
   - `AWS_SECRET_ACCESS_KEY`
   - `S3_REGION`
   - `S3_ENDPOINT`
   - `PAYLOAD_ADMIN_ROUTE` (so you know if the admin path is custom instead of `/admin`)
4. Validate that `CHAIBUILDER_APP_KEY` matches canonical UUID format (`/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i`) using a boolean check only. Print `uuid_valid=true` or `uuid_valid=false`.
5. Record `<admin-route>` (`PAYLOAD_ADMIN_ROUTE`, default `/admin`) and `<local-url>` (from `.env` or `package.json`, default `http://localhost:3000`).
6. Record whether all required storage keys (`BUCKET_NAME`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_REGION`, plus `S3_ENDPOINT` for non-AWS providers) and a valid UUID `CHAIBUILDER_APP_KEY` are already present in `.env`.

If `.env` does not exist, note it for Step 3 (copy from `.env.example` or ask). Do not print `.env`.

## STEP 2 — Ask decisions (HARD STOP)

Give a 2–3 line summary of Step 1 key-presence results (booleans only, never values), `<local-url>`, and `<admin-route>`.

If all required keys are already present in `.env` with `uuid_valid=true`, ask the user first which action to take:
- **Keep and verify existing configuration (Recommended)**
- **Replace credentials / switch provider**
- **Sync existing configuration to Vercel or Cloudflare**

Otherwise (or if replacing credentials), ask all missing decisions in ONE structured prompt with a `(Recommended)` default. Do not ask for anything already visible in the repo:

1. **Storage provider:**
   - Cloudflare R2 `(Recommended)` — `S3_REGION=auto`, `S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com`
   - Amazon S3 — `S3_REGION=<aws-region>`, leave `S3_ENDPOINT` empty
   - Supabase Storage (S3) — `S3_REGION=<project-region>`, `S3_ENDPOINT=https://<project-ref>.storage.supabase.co/storage/v1/s3` (Supabase Dashboard default; `https://<project-ref>.supabase.co/storage/v1/s3` also works)
   - Custom S3-compatible endpoint (MinIO, Backblaze B2, etc.) — `S3_REGION=<region-or-auto>`, `S3_ENDPOINT=<s3-endpoint-url>`
2. **Credential entry:**
   - **Option A (Recommended):** User enters real values directly into `.env` and replies `done`.
   - **Option B:** User provides values for local `.env` write without echoing them back.
   Required keys: `BUCKET_NAME`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, plus `S3_ENDPOINT` when not using Amazon S3.
3. **Production env sync (optional):**
   - Local `.env` only `(Recommended)`
   - Also sync to Vercel (`vercel env add ...`)
   - Also sync to Cloudflare (`cloudflare.config.ts` `bindings.secret()` + `npx cf workers secrets bulk`, or `wrangler secret put` if using Wrangler)
4. **Public bucket / CDN hostname (optional):**
   - Keep default Payload proxy `/api/media/file/**` `(Recommended)` — no `next.config.ts` change
   - Add a custom hostname to `images.remotePatterns` in `next.config.ts` (ask for `<hostname>`)

Note for the user: no database migration is needed because `src/collections/Media.ts` already defines `prefix`.

**HARD STOP: End your turn and wait for the user's reply before changing `.env`, syncing remote envs, or uploading test files.** Never invent credentials or overwrite existing `.env` keys without explicit approval.

## STEP 3 — Configure env vars

1. If `.env` is missing, stop and ask the user to run `/setup` or copy `.env.example` to `.env` first. Do not invent `CHAIBUILDER_APP_KEY`, `DATABASE_URL`, or `PAYLOAD_SECRET`.
2. Ensure `CHAIBUILDER_APP_KEY` is present and valid canonical UUID (`8-4-4-4-12` hex format). If it is missing or not a UUID, stop with the matching `## ERRORS` line.
   - How `getAppStoragePrefix()` computes the prefix: it drops the final UUID group and reverses the first four groups to create a 20-hex-character folder (for example, `aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee` becomes `ddddccccbbbbaaaaaaaa`).
3. Update `.env` in place (do not duplicate existing keys) with the provider values:

| Provider | `S3_REGION` | `S3_ENDPOINT` |
| --- | --- | --- |
| Cloudflare R2 | `auto` | `https://<account-id>.r2.cloudflarestorage.com` |
| Amazon S3 | `<aws-region>` (for example `us-east-1`) | Omit or leave empty |
| Supabase Storage (S3) | `<project-region>` | `https://<project-ref>.storage.supabase.co/storage/v1/s3` (`https://<project-ref>.supabase.co/storage/v1/s3` also works) |
| Custom S3-compatible | `<region-or-auto>` | `<s3-endpoint-url>` |

   Always set:
   ```text
   BUCKET_NAME=<bucket-name>
   AWS_ACCESS_KEY_ID=<access-key-id>
   AWS_SECRET_ACCESS_KEY=<secret-access-key>
   ```
   Do not print the filled `.env` file. Note: `src/app/(setup)/setup/ExtrasFields.tsx` follows the same 5 env vars if a user configures storage during `/setup`.

4. If the user selected **Vercel** sync:
   - Check that the Vercel CLI is authenticated and the project is linked.
   - Run for each key (pipe value from stdin or prompt interactively; never pass secrets directly in echoed logs):
     ```bash
     vercel env add BUCKET_NAME production
     vercel env add AWS_ACCESS_KEY_ID production --sensitive
     vercel env add AWS_SECRET_ACCESS_KEY production --sensitive
     vercel env add S3_REGION production
     # Only when S3_ENDPOINT is set (non-AWS providers):
     vercel env add S3_ENDPOINT production
     ```
   - Remind the user to repeat for `preview` if needed and to redeploy so the new variables take effect.
   - Also make sure `CHAIBUILDER_APP_KEY` exists on the target environment as a canonical UUID.

5. If the user selected **Cloudflare** sync:
   - On the ChaiBuilder `cf` + `vinext` Workers stack (see [deploy-cloudflare.md](./deploy-cloudflare.md)), declare `BUCKET_NAME`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_REGION`, and `S3_ENDPOINT` (if required) under `bindings.secret()` in `cloudflare.config.ts`, then upload them with:
     ```bash
     npx cf workers secrets bulk --worker <worker-name> --secrets @secrets.json
     ```
     (Shape: `{"KEY":{"type":"secret_text","text":"value"}}`; store `secrets.json` in a mode-`600` temp file and delete it immediately after.)
   - If using Wrangler instead, set credentials with `wrangler secret put`:
     ```bash
     wrangler secret put AWS_ACCESS_KEY_ID
     wrangler secret put AWS_SECRET_ACCESS_KEY
     ```
     Set `BUCKET_NAME`, `S3_REGION`, and `S3_ENDPOINT` in the Cloudflare dashboard or via `wrangler secret put` as appropriate, then redeploy.

## STEP 4 — Optional Next.js images

Skip this step if the user kept the default `/api/media/file/**` proxy.

If the user serves images directly from a public bucket URL or custom CDN domain:

1. Open `next.config.ts`.
2. Add an entry under `images.remotePatterns` while keeping existing entries (`*.chaibuilder.com`, `picsum.photos`, `*.picsum.photos`) and `images.localPatterns` (`/api/media/file/**`):
   ```ts
   {
     protocol: 'https',
     hostname: '<public-bucket-or-cdn-hostname>',
   },
   ```
3. Note: The ChaiBuilder project does not read a separate public bucket URL env var. Direct public URLs require explicit app-level URL generation if you bypass `/api/media/file/**`.

## STEP 5 — Verify

1. Verify env logic without printing secret values (run with Node/`tsx` against `.env` loaded via `dotenv`):
   - Confirm `mediaStorageActive` is `true` (checks `BUCKET_NAME`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`).
   - Confirm `getMediaStoragePrefix()` returns a 20-character hex string (print only `prefix_len=20` and `is_hex=true`, never print `CHAIBUILDER_APP_KEY` or the prefix if the user treats it as opaque).
2. Run a production build:
   ```bash
   pnpm build
   ```
   (Use `<pm> build` for non-pnpm lockfiles. Typically `<pm> build` runs `scripts/generate-chaistyles.mjs` and then `next build`.)
3. Start or restart the app server (use `pnpm dev` or the deployed URL) so new `.env` values load.
4. Ask the user for explicit confirmation before uploading a test image to a live remote bucket, then perform the test upload in `<local-url><admin-route>/collections/media` (default: `http://localhost:3000/admin/collections/media`):
   - Upload a small test image with an `alt` text (required field in `src/collections/Media.ts`).
   - Confirm the upload returns HTTP 200/201 with no server error.
   - Confirm the created media document has a non-empty `prefix` field.
   - Confirm the image loads in the browser at `/api/media/file/<filename>`.
   - Confirm the object exists in the bucket under `<20-hex-prefix>/<filename>`.
   - Confirm `/setup` (if still present) shows **Media storage** as `ok` instead of `warn`.
   - Delete the test upload if the user does not want to keep it.
5. Check `git status` and make sure `.env` is NOT staged or tracked.

## STEP 6 — Final output

Print this summary table (no secret values, no `.env` contents) followed by the single bold completion line (add a short `Warnings / Notes` section below if any check failed, skipped, or requires follow-up):

| Item | Result |
| --- | --- |
| Provider | `<Cloudflare R2 / Amazon S3 / Supabase Storage / Custom S3>` |
| Env vars in `.env` | `BUCKET_NAME`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_REGION` (+ `S3_ENDPOINT` if used) |
| `CHAIBUILDER_APP_KEY` UUID | `<valid / invalid>` |
| `mediaStorageActive` | `<true / false>` |
| `getMediaStoragePrefix()` | `<length 20 hex / empty>` |
| Database migration | `Not required (Media.ts already includes prefix)` |
| `next.config.ts` change | `<none / added hostname>` |
| Remote env sync | `<none / Vercel / Cloudflare>` |
| Build (`<pm> build`) | `<pass / fail>` |
| Test upload (`<admin-route>/collections/media`) | `<pass / skipped>` |

**ChaiBuilder object storage configuration is complete.**

---

## ERRORS (print one line, then stop)

- Missing `.env` file: `ERROR: .env is missing — run /setup or copy .env.example to .env before configuring object storage.`
- Missing `CHAIBUILDER_APP_KEY`: `ERROR: CHAIBUILDER_APP_KEY is not set — run /setup or set a canonical UUID in .env so getMediaStoragePrefix() can enable s3Storage.`
- Non-UUID `CHAIBUILDER_APP_KEY`: `ERROR: CHAIBUILDER_APP_KEY must be a canonical 8-4-4-4-12 UUID — replace it with the UUID created by /setup or a new UUID matching the apps row.`
- Missing required bucket credentials: `ERROR: BUCKET_NAME, AWS_ACCESS_KEY_ID, and AWS_SECRET_ACCESS_KEY are all required — fill all three in .env and restart.`
- Missing `S3_ENDPOINT` for non-AWS provider: `ERROR: S3_ENDPOINT is required for Cloudflare R2, Supabase Storage, and custom S3 providers — set S3_ENDPOINT in .env and restart.`
- Auth or endpoint error during upload (401/403/NoSuchBucket/ENOTFOUND): `ERROR: Bucket upload failed — verify S3_ENDPOINT, S3_REGION, BUCKET_NAME, and read/write API token permissions, then retry.`
- `500 InternalError` (`S3ServiceException [InternalError]`): `ERROR: Bucket upload returned 500 InternalError — verify S3_ENDPOINT (for Supabase try https://<project-ref>.storage.supabase.co/storage/v1/s3), S3_REGION, bucket name, and S3-compatible checksum settings.`
- Build failure (`<pm> build`): `ERROR: Build failed — fix the reported error in next.config.ts or source files and re-run <pm> build.`
- `.env` tracked by git: `ERROR: .env appears in git status — remove it from git tracking immediately without committing secrets.`
