# Upgrade chaipro

You are upgrading `chaipro` in the user's ChaiBuilder project, at the user's request.

## CONTEXT (why the steps look the way they do)

- `package.json` pins `"chaipro"` to an exact version (no `^` or `~`).
- `pnpm-workspace.yaml` uses `minimumReleaseAgeExclude` to allow newly published `chaipro` versions through pnpm's minimum release age check. Always append the new version with `|| <version>` and preserve every existing entry.
- `pnpm-workspace.yaml` also has an `overrides` block that pins the Payload stack (`payload`, `@payloadcms/ui`, `@payloadcms/storage-s3`, `@payloadcms/plugin-cloud-storage`, `@payloadcms/db-sqlite`) so nested plugins do not pull a second `@payloadcms/ui`. `.npmrc` sets `legacy-peer-deps=true`.
- `src/payload.config.ts` intentionally omits `prodMigrations` because migrating inside `payload.init` hits an interactive prompt during `next build` against Drizzle-pushed databases. Pending migrations are applied explicitly with `pnpm payload migrate`.
- Not every `chaipro` release changes the SQLite schema. For example, upgrading from `0.5.3` to `0.5.4` required a migration (`src/migrations/20261130_065538_chaipro_0_5_4.ts` registered in `src/migrations/index.ts`), while upgrading from `0.5.4` to `0.6.1` had no SQLite schema diff and changed only `package.json`, `pnpm-workspace.yaml`, and `pnpm-lock.yaml`. Never create empty migrations.
- `chaipro` versions can raise Node engine requirements (for example, the project specifies `"node": ">=20.9.0"` while `chaipro@0.6.1` specifies `"engines": { "node": ">=22" }`). Always compare `engines` and `peerDependencies`.
- Follow `AGENTS.md` naming (`ChaiBuilder` or `CHAIBUILDER`) and check `.agents/skills/payload/SKILL.md` if you need Payload migration details. Check for an existing dev server before starting one, and stop any temporary server after live checks.

## RULES

1. Run the steps below in order, exactly as written.
2. Show live step progress as each step starts and finishes: use the host agent's native step-progress tool (for example `update_steps` or `TodoWrite`) when available, and print the compact checklist plus one short status sentence at phase boundaries or when pausing for user input.
3. If a command fails, print the matching line from ERRORS and stop.
4. Never print .env contents (it holds secrets).
5. Never create or keep an empty Payload migration. Only add a migration in `src/migrations/` and `src/migrations/index.ts` when an actual SQLite schema diff exists.
6. Preserve all existing entries in `pnpm-workspace.yaml` `minimumReleaseAgeExclude` and keep `overrides` aligned with `package.json` if Payload packages are updated.
7. Detect the package manager from the lockfile (`pnpm-lock.yaml` -> `pnpm`, `yarn.lock` -> `yarn`, `package-lock.json` -> `npm`, `bun.lock`/`bun.lockb` -> `bun`). In this repo, use `pnpm`.
8. Do NOT run `git commit` or `git push` unless the user explicitly asks.
9. Always write `ChaiBuilder` as one word. Never include real secrets, tokens, emails, or passwords — use `<placeholders>`.
10. Always stop at Step 2 and wait for the user's reply before editing `package.json`, `pnpm-workspace.yaml`, or running `pnpm install`.

## CHECKLIST

Symbols: ⬜ not started · ⏳ running · ✅ done. Update and reprint after each step:

```text
⬜ Preflight
⬜ Ask decisions
⬜ Bump package
⬜ Check peers
⬜ Check schema
⬜ Regenerate
⬜ Verify
⬜ Final output
```

---

## STEP 1 — Preflight

1. Detect the package manager from the lockfile (`pnpm-lock.yaml` -> `pnpm`).
2. Read `package.json` to record current versions of:
   - `chaipro`
   - `payload` and `@payloadcms/*`
   - `next`, `drizzle-orm`, `react`, `react-dom`
   - `engines.node`
3. Read `pnpm-workspace.yaml` to inspect `minimumReleaseAgeExclude` and `overrides`.
4. Read `src/migrations/index.ts` to record the latest registered migration.
5. Check the current Node version (`node -v`) and git working tree (`git status --short`).
6. Query npm for the target version (or latest):
   ```bash
   npm view chaipro version
   npm view chaipro@<target> engines peerDependencies --json
   ```
   (If the user gave no version, `<target>` is the output of `npm view chaipro version`.)
7. Detect `<local-url>` (from `.env` or `package.json`, default `http://localhost:3000`) and `<admin-route>` (`PAYLOAD_ADMIN_ROUTE` in `.env`, default `/admin`) without printing secret values.

## STEP 2 — Ask decisions (HARD STOP)

Give a 2–3 line summary of what Step 1 found (current `chaipro`, target version, Node version vs `engines.node`, git tree status, `<local-url>`, `<admin-route>`).

Ask all missing decisions in ONE structured prompt with a `(Recommended)` default. Do not ask what you already read from the repo.

Confirm:

1. **Target `chaipro` version:** `<latest-version>` `(Recommended)` or a specific version `<x.y.z>`.
2. **If target equals current version:** Confirm whether to stop (Recommended) or re-verify the installed version.
3. **Full verification scope:**
   - Standard checks: `tsc`, `lint`, `build`, `test:int`, and live check of `<local-url>/` and `<local-url><admin-route>/editor` `(Recommended)`
   - Include `pnpm test:e2e` as well (starts or reuses `pnpm dev` on `<local-url>`)

If `git status --short` shows unrelated uncommitted edits, warn the user before editing files.

**HARD STOP: End your turn and wait for the user's reply before editing `package.json`, `pnpm-workspace.yaml`, or running `pnpm install`.**

## STEP 3 — Bump package

1. Update `"chaipro"` in `package.json` to exact version `"<target>"` (no `^` or `~`).
2. Update `minimumReleaseAgeExclude` in `pnpm-workspace.yaml` by appending ` || <target>` to the existing `chaipro@...` entry (skip if `<target>` is already listed; keep every existing version intact):
   ```yaml
   minimumReleaseAgeExclude:
     - chaipro@<existing-versions> || <target>
   ```
3. Run install to update `pnpm-lock.yaml`:
   ```bash
   pnpm install
   ```
   (Or `<pm> install` for another lockfile.)
4. Check `git diff --stat` and note if pnpm added unrelated metadata (such as deprecation warnings for existing packages in `pnpm-lock.yaml`). Report that clearly in the final summary.

## STEP 4 — Check peers

Compare `node_modules/chaipro/package.json` (`engines` and `peerDependencies`) with `package.json` and `pnpm-workspace.yaml`:

1. **Node engine:** Compare `node -v` against `chaipro`'s `engines.node` (for example, `>=22`). Flag if the project `package.json` `engines.node` (`>=20.9.0`) is lower than the new `chaipro` requirement.
2. **Core peer dependencies:** Check compatibility of:
   - `payload` (and `@payloadcms/ui`, `@payloadcms/richtext-lexical`, `@payloadcms/db-sqlite`, `@payloadcms/storage-s3`, `@payloadcms/plugin-seo`)
   - `next` (and `@next/third-parties`, `eslint-config-next`)
   - `drizzle-orm`
   - `react` and `react-dom`
   - `tailwindcss` and `@tailwindcss/postcss`
   - `@libsql/client`
3. **Overrides block:** If a `payload` bump is required, update `payload` and every `@payloadcms/*` package in BOTH `package.json` and `pnpm-workspace.yaml` `overrides` (plus `@payloadcms/plugin-cloud-storage` in `overrides`), then re-run `pnpm install`.
4. Do NOT silently bump unrelated packages outside peer requirements.
5. If `pnpm install` prints peer dependency warnings, run `pnpm peers check` and report any actionable mismatches in Final output.

## STEP 5 — Check schema

Detect whether the SQLite schema changed between the previous and target `chaipro` versions:

1. Generate a candidate migration against the current schema snapshot (pass `--skip-empty` so empty `.ts`/`.json` files are not created):
   ```bash
   pnpm payload migrate:create chaipro_<x_y_z> --skip-empty
   ```
   (Replace dots with underscores, for example `chaipro_0_5_4`.)
2. Inspect the generated `src/migrations/*_chaipro_<x_y_z>.ts` file:
   - **If `up()` has real SQL DDL changes** (new tables, columns, indexes, recreated tables — as in `src/migrations/20261130_065538_chaipro_0_5_4.ts`):
     - Keep the generated `.ts` and `.json` files.
     - Confirm `src/migrations/index.ts` imports and registers the new migration in order.
     - Review `down()` and check for any destructive `DROP` or FK changes before running against real data.
     - Remind the user to run `pnpm payload migrate` against each local/staging/production database (remember: `prodMigrations` is intentionally omitted in `src/payload.config.ts`).
   - **If `up()` is empty or contains no schema diff** (as in the `0.5.4` -> `0.6.1` upgrade):
     - Delete both the newly generated `.ts` and `.json` files.
     - Revert any entry added to `src/migrations/index.ts`.
     - Record `No schema diff — no migration created`.
3. Never leave an empty migration in `src/migrations/`.
4. Wait before touching a remote/production database — never run `pnpm payload migrate` against production without explicit user confirmation.

## STEP 6 — Regenerate

Run the project generators in order:

```bash
pnpm generate:types
pnpm generate:importmap
pnpm generate:chaistyles
```

Check `git diff --stat`:

- If a generator produces no diff (common on patch/minor upgrades without schema or component changes, such as `0.5.4` -> `0.6.1`), note it as unchanged.
- If `src/payload-types.ts`, `src/app/(payload)/admin/importMap.js`, or `public/chaistyles.css` changed, keep the updated files and verify they compile cleanly in Step 7.

## STEP 7 — Verify

Run all verification gates in order:

1. Type check:
   ```bash
   pnpm exec tsc --noEmit
   ```
2. Lint:
   ```bash
   pnpm lint
   ```
3. Production build:
   ```bash
   pnpm build
   ```
4. Integration tests (isolated automatically to `file:./.test.payload.db` by `vitest.setup.ts`, with `.env` keys stripped):
   ```bash
   pnpm test:int
   ```
5. Optional E2E tests (only if the user selected them in Step 2):
   ```bash
   pnpm test:e2e
   ```
6. Live smoke check on `<local-url>/` and `<local-url><admin-route>/editor` (default: `http://localhost:3000/admin/editor`):
   - Start a temporary local server (`pnpm dev` or `pnpm start` after `pnpm build`) if one is not already running.
   - Open `<local-url>/` and `<local-url><admin-route>/editor` (using browser tool or Playwright) and confirm:
     - Zero uncaught browser console errors.
     - Zero failed network requests (HTTP 4xx/5xx, ignoring expected auth redirect to `<admin-route>/login` when signed out).
   - Stop any temporary server you started.

If any command fails, stop and print the matching line from `## ERRORS` with the concise failing summary.

## STEP 8 — Final output

Print this summary table followed by the single bold completion line (add a short `Warnings / Notes` section below if any check failed, skipped, or requires follow-up):

| Item | Result |
| --- | --- |
| Upgrade | `chaipro` `<from>` -> `<to>` |
| `pnpm-workspace.yaml` | `<updated minimumReleaseAgeExclude / already listed>` |
| `pnpm-lock.yaml` | `<updated / note any unrelated metadata>` |
| Node / peer compatibility | `<ok / action needed>` |
| Payload `overrides` | `<unchanged / updated to X>` |
| SQLite migration | `<none needed / created path>` |
| Generators (`types`, `importmap`, `chaistyles`) | `<unchanged / updated list>` |
| `tsc --noEmit` | `<pass / fail>` |
| `lint` | `<pass / fail>` |
| `build` | `<pass / fail>` |
| `test:int` | `<pass / fail>` |
| `test:e2e` | `<pass / fail / skipped>` |
| Live check (`/`, `<admin-route>/editor`) | `<pass / fail / blocked>` |
| Git status | `Uncommitted (no commit or push run)` |

**chaipro upgrade and verification are complete.**

---

## ERRORS (print one line, then stop)

- Target version not found on npm: `ERROR: chaipro@<target> was not found on npm — verify the version with "npm view chaipro versions --json" and retry.`
- Package install or minimumReleaseAge block: `ERROR: pnpm install failed — confirm <target> is appended to minimumReleaseAgeExclude in pnpm-workspace.yaml and retry.`
- Node version below `chaipro` engine requirement: `ERROR: Node version does not satisfy chaipro engines.node — switch to the required Node version (for example Node 22+) and retry.`
- Peer dependency mismatch: `ERROR: Peer dependency conflict detected — align payload and @payloadcms/* versions in both package.json and pnpm-workspace.yaml overrides, then re-run pnpm install.`
- Empty migration created by mistake: `ERROR: Generated migration has no SQLite schema changes — delete the generated .ts and .json files and revert src/migrations/index.ts.`
- Generator failure (`generate:types`, `generate:importmap`, `generate:chaistyles`): `ERROR: Code generation failed — inspect the reported error and confirm src/payload.config.ts and chaipro exports match.`
- Type check, lint, or build failure: `ERROR: Verification failed at <tsc|lint|build> — fix the reported errors before claiming the upgrade is complete.`
- Test failure (`test:int` or `test:e2e`): `ERROR: Tests failed at <test:int|test:e2e> — inspect the failing spec and resolve compatibility issues before finishing.`
- Live check failure (`/` or `<admin-route>/editor`): `ERROR: Live verification failed — resolve console errors or failed network requests on / or <admin-route>/editor before finishing.`
