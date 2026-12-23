# Add Multilingual Support

You are enabling multilingual authoring and rendering in the user's ChaiBuilder and Payload CMS project, at the user's request.

## CONTEXT (why the steps look the way they do)

- ChaiBuilder splits multilingual support into three places: Payload `localization` config, the `multilingualPlugin` server/client pair, and per-site language data on the `apps` and `apps_online` tables.
- `multilingualPlugin()` has no options. It adds the `AI_EDIT_LANG_PAGE` action for AI translation. The client plugin adds the language switcher, add-language overlay, and no-language-page dialog.
- Site languages live in database columns named `fallbackLang` and `languages` (camelCase in SQLite, not snake_case). `languages` stores only the **additional** locales as a JSON array string (for example `["fr"]` when `fallbackLang` is `"en"`).
- The editor reads the draft `apps` row. Public pages read `apps_online`, which is refreshed when you publish the theme in the editor.
- Rendering localized routes and `hreflang` alternates is built into ChaiBuilder core. The ChaiBuilder project already renders `<html lang={page.lang}>` and builds localized sitemap entries.

## RULES

1. Run the steps below in order, exactly as written.
2. Show live step progress as each step starts and finishes: use the host agent's native step-progress tool (for example `update_steps` or `TodoWrite`) when available, and print the compact checklist plus one short status sentence at phase boundaries or when pausing for user input.
3. If a command fails, print the matching line from ERRORS and stop.
4. Never print .env contents (it holds secrets). Never commit tokens, secrets, passwords, or emails. Use `<placeholders>`.
5. Never import from the `chaipro/plugins/client` barrel in client code. Always use `chaipro/plugins/multilingual/client`.
6. Never include `fallbackLang` inside the `languages` JSON array on `apps` or `apps_online`.
7. Always write `ChaiBuilder` as one word.
8. Never invent target locales. If locales are missing, stop at Step 2 and wait for the user's reply before editing files or SQLite.

## CHECKLIST

Symbols: ⬜ not started · ⏳ running · ✅ done. Update and reprint after each step:

```text
⬜ Inspect the project
⬜ Confirm locales
⬜ Update Payload localization config
⬜ Register multilingual plugins
⬜ Update site languages in SQLite
⬜ Check custom blocks and frontend routes
⬜ Verify
⬜ Final output
```

---

## STEP 1 — Inspect the project

1. Detect the package manager from the lockfile:
   - `pnpm-lock.yaml` → `pnpm`
   - `yarn.lock` → `yarn`
   - `package-lock.json` → `npm`
   - `bun.lock` or `bun.lockb` → `bun`
2. Read `src/payload.config.ts` and note the current `localization` block.
3. Read `src/chaibuilder.config.ts` and `src/app/(builder)/admin/editor/editor.tsx` to check whether `multilingualPlugin` and `multilingualClientPlugin` are registered.
4. Read `src/app/(frontend)/[[...slug]]/page.tsx` and confirm it renders `<html className={`scroll-smooth`} lang={page.lang}>` and calls `cb.generateMetaData(metadataPayload)`.
5. Read `src/app/sitemap.ts` and confirm it reads `payloadCfg.localization.locales` and calls `cb.getBaseSlugs(collection.slug, locale !== defaultLocale ? { lang: locale } : undefined)`.
6. Read `src/app/(setup)/lib/create-app-record.ts` to note the default `fallbackLang` inserted for new sites.
7. Inspect `src/blocks/` configs (such as `src/blocks/form/config.ts`) for `i18nProps`.
8. Check which Payload collections already mark fields `localized: true` (`Blog`, `BlogCategories`, and `SiteConfig` already do by default).
9. Detect `<local-url>` (from `.env` or `package.json`, default `http://localhost:3000`) and `<admin-route>` (`PAYLOAD_ADMIN_ROUTE` in `.env`, default `/admin`) without printing secret values.

---

## STEP 2 — Confirm locales (HARD STOP)

Give a 2–3 line summary of what Step 1 found (current `localization` block, plugin wiring, default `fallbackLang`, `<local-url>`, `<admin-route>`).

If the user already provided the default locale and target additional locales, skip asking and proceed.

Otherwise, ask in ONE structured prompt with `(Recommended)` defaults:

- Default / fallback locale (`(Recommended) 'en'`).
- Additional locale codes to enable (for example `['fr']` or `['fr', 'de']`).
- Whether to keep Payload `localization.fallback: true` (`(Recommended) yes`).
- Whether new sites created by `/setup` should also start with those locales (`(Recommended) no — update only the current site`).

**HARD STOP: End your turn and wait for the user's reply before editing files or updating SQLite.**

---

## STEP 3 — Update Payload localization config

Edit `localization` in `src/payload.config.ts` so `locales` contains the default locale plus every additional locale:

```ts
localization: {
  defaultLocale: 'en',
  locales: ['en', 'fr'],
  fallback: true,
},
```

- Check `src/collections/Blog.ts`, `src/collections/BlogCategories.ts`, and `src/collections/SiteConfig.ts`. They already set `localized: true` on key content fields.
- If you add `localized: true` to any new or custom collection field later, create and apply a Payload migration (`pnpm payload migrate:create`, then `pnpm payload migrate`). Do not add `prodMigrations` to `src/payload.config.ts`.

---

## STEP 4 — Register multilingual plugins

Keep both plugin arrays in sync.

1. In `src/chaibuilder.config.ts`, import and register `multilingualPlugin`:

```ts
import { multilingualPlugin } from 'chaipro/plugins/multilingual/server'

// inside buildChaiBuilderConfig({ plugins: [...] })
multilingualPlugin(),
```

`multilingualPlugin()` takes no options. It adds the `AI_EDIT_LANG_PAGE` (`ai:use`) action, which uses the AI provider configured in `src/chaibuilder.config.ts`.

2. In `src/app/(builder)/admin/editor/editor.tsx`, import and register `multilingualClientPlugin`:

```ts
import { multilingualClientPlugin } from 'chaipro/plugins/multilingual/client'

const chaiClientPlugins = [
  // ...existing client plugins
  multilingualClientPlugin,
]
```

This registers the language switcher in the top bar and SEO panel (`CHAI_SLOT_IDS.LANGUAGE_SWITCHER`), the add-language overlay, and the no-language-page prompt.

---

## STEP 5 — Update site languages in SQLite

In SQLite-based ChaiBuilder projects, the initial migration (`src/migrations/20260802_094413_initial.ts`) defines these exact camelCase columns on **both** `apps` and `apps_online`:

- `` `fallbackLang` `` (`text DEFAULT 'en'`)
- `` `languages` `` (`text DEFAULT '[]'`) — JSON array string of **additional** locales only (do NOT include `fallbackLang`).

Update the site's `apps` row using one of these approaches:

### Option A — Drizzle query inside app code or a one-off script

```ts
import { eq } from 'drizzle-orm'

await cb.safeQuery(({ db, schema }) =>
  db
    .update(schema.apps)
    .set({ fallbackLang: 'en', languages: ['fr'] })
    .where(eq(schema.apps.id, cb.context.appId)),
)
```

### Option B — Parameterized SQLite / libsql update

Replace `<app-id>`, `<fallback-lang>`, and `<additional-locales-json>` (for example `'["fr"]'`):

```sql
UPDATE apps
SET fallbackLang = '<fallback-lang>', languages = '<additional-locales-json>'
WHERE id = '<app-id>';
```

After updating `apps`, **publish the theme in `<admin-route>/editor` (default `/admin/editor`)** so ChaiBuilder copies `fallbackLang` and `languages` to `apps_online`. Public routes read `apps_online`. (If you cannot open the editor immediately, run the same `UPDATE` against `apps_online` as well, then publish the theme on the next visit.)

If the user asked to give newly provisioned sites the same defaults, also update the `INSERT INTO apps` and `INSERT INTO apps_online` statements in `src/app/(setup)/lib/create-app-record.ts` to include `languages`.

---

## STEP 6 — Check custom blocks and frontend routes

1. Inspect every custom block config under `src/blocks/`. Make sure every translatable prop appears in `i18nProps`, matching `src/blocks/form/config.ts`:

```ts
i18nProps: ['errorMessage', 'successMessage'],
```

2. Confirm `src/app/(frontend)/[[...slug]]/page.tsx`:
   - Renders `<html className={`scroll-smooth`} lang={page.lang}>` (already present by default).
   - Calls `cb.generateMetaData(metadataPayload)` in `generateMetadata`, which emits canonical URLs and `hreflang` alternates automatically.
   - Note: `cb.generateMetaData` defaults `og:locale` to `en_CA` for `en` and `fr_CA` for `fr`. Pass a transform function as the second argument if your site uses different regions (for example `en_US` or `fr_FR`).
3. Confirm `src/app/sitemap.ts` loops over `payloadCfg.localization.locales` and calls `cb.getBaseSlugs` for non-default locales (already present by default).
4. Note for content work: after setup, pages can be translated inside the editor (AI translation button) or in bulk through MCP (see [connect-mcp.md](./connect-mcp.md)).

---

## STEP 7 — Verify

Run checks using the detected package manager (commands shown for `pnpm`):

1. `pnpm generate:types`
2. `pnpm exec tsc --noEmit`
3. `pnpm lint`
4. `pnpm build`
5. Open `<local-url><admin-route>/editor` (default `http://localhost:3000/admin/editor`) and confirm:
   - Pages Manager displays a tab per enabled language (such as `English` and `French`).
   - Note: when a page has no translation yet, the top-bar language dropdown lists `English Default`, `Add language`, and `View languages` rather than listing the untranslated language directly.
6. Publish the theme and confirm `apps_online.languages` matches `apps.languages`.
7. Create and publish a translated page (for example `/fr`), request it over HTTP, and confirm status `200` and `<html lang="fr">` in the response HTML.

---

## STEP 8 — Final output

Print this summary table followed by the single bold completion line (add a short `Warnings / Notes` section below if any check failed, skipped, or requires follow-up):

| Item | Value | File | Status |
| --- | --- | --- | --- |
| Payload locales | `defaultLocale: '<default>'`, `locales: [<list>]` | `src/payload.config.ts` | `<done/skipped>` |
| Server plugin | `multilingualPlugin()` | `src/chaibuilder.config.ts` | `<done/skipped>` |
| Client plugin | `multilingualClientPlugin` | `src/app/(builder)/admin/editor/editor.tsx` | `<done/skipped>` |
| Site DB languages | `fallbackLang: '<default>'`, `languages: [<extras>]` | `apps` + `apps_online` | `<done/skipped>` |
| Custom blocks `i18nProps` | `<blocks checked>` | `src/blocks/` | `<done/skipped>` |
| Theme published | refreshes `apps_online` | `<admin-route>/editor` | `<done/pending>` |
| Checks | `generate:types`, `tsc --noEmit`, `lint`, `build` | project root | `<pass/fail>` |

Note: translate pages later in the editor or through MCP using [connect-mcp.md](./connect-mcp.md).

**Multilingual support is configured and verified.**

---

## ERRORS (print one line, then stop)

- Language switcher missing in `/admin/editor`: `Language switcher not shown — verify multilingualClientPlugin is in chaiClientPlugins, multilingualPlugin() is in src/chaibuilder.config.ts, and apps.languages is non-empty.`
- SQLite error `no such column: fallback_lang`: `Wrong column name — SQLite uses camelCase columns fallbackLang and languages on both apps and apps_online.`
- Default locale appears twice in switcher: `Remove fallbackLang from apps.languages — languages must list only additional locales.`
- Localized public route returns 404 or missing hreflang: `Published settings are stale — publish the theme in /admin/editor so apps_online refreshes, and confirm the translated page is published.`
- `AI_EDIT_LANG_PAGE` fails: `AI translation failed — confirm an AI provider key (OPENROUTER_API_KEY or AI_GATEWAY_API_KEY) is configured and features.ai is not false.`
- `generate:types`, `tsc`, `lint`, or `build` fails: `Verification failed — fix the reported error in <file> before finishing.`
- Wrong `og:locale` region (for example `en_CA` or `fr_CA`): `Override openGraph.locale in the second transform argument of cb.generateMetaData(metadataPayload, transform) in src/app/(frontend)/[[...slug]]/page.tsx.`
