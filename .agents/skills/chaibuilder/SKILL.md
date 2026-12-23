---
name: chaibuilder
description: ChaiBuilder workflow guidance for deploying to Vercel or Cloudflare Workers, configuring S3/R2/Supabase media storage, connecting AI clients to /api/mcp, creating custom React Server Component blocks, enabling multilingual localization, toggling editor flags and plugins, and upgrading chaipro. Use when asked to deploy, configure storage, connect MCP, create custom blocks, add languages, toggle builder flags, or upgrade chaipro in a ChaiBuilder project.
---

# ChaiBuilder

ChaiBuilder is a self-hosted visual website builder for Next.js and Payload CMS powered by `chaipro`.

Do not read all reference files upfront. Use this file for core patterns, entry points, and pitfalls. Read only the reference file in `references/` that matches the user task. A multi-step request can need more than one reference file.

## Execution Contract

Follow this contract for every workflow in `references/`:

1. **Live Step Progress (Mandatory):**
   - At the start of any reference workflow, register its ordered steps using the host agent's native step-progress tool when available (for example `update_steps` in Antigravity or `TodoWrite` in Claude Code).
   - Mark each step `in_progress` when starting and `done` when finished, with one short sentence stating what finished and what runs next.
   - If the host agent has no native checklist tool (and whenever pausing for user input), print the compact checklist (`✅` done · `⏳` running · `⬜` next) plus one short status sentence.
   - Never run a multi-step workflow silently from start to finish without visible progress updates.
2. **Uniform 4-Phase Flow & Hard STOP Input Gate:**
   - **Phase 1 — Preflight (read-only):** Detect package manager (`<pm>`), repo layout, `PAYLOAD_ADMIN_ROUTE` (default `/admin`), configured local URL (`<local-url>` from `.env` or `package.json`, default `http://localhost:3000`), CLI auth, and `.env` key presence only (never print values). Do not edit files, write `.env`, or touch cloud resources during Preflight.
   - **Phase 2 — Ask Inputs (`HARD STOP`):** Give a 2–3 line summary of what Preflight found. Ask every missing decision, env var, key, or credential in ONE structured prompt (use the host's structured question tool for multiple-choice choices when available, and plain text for free-form values). **End your turn and wait for the user's reply.** Never invent credentials, API keys, passwords, admin emails, database URLs/tokens, bucket names, or target cloud projects, and never overwrite existing `.env` keys without asking.
   - **Phase 3 — Execute:** Run steps in order and update progress on every step. Ask for confirmation before any remote or destructive action (creating cloud resources, uploading to a live remote bucket, migrating a remote database, or deploying).
   - **Phase 4 — Verify & Summary:** Run verification checks, report honest `pass / fail / skipped` statuses, print the final summary table, and add a short `Warnings / Notes` section below the table whenever checks fail, skip, or need follow-up.
3. **Secret Collection Hygiene:**
   - Whenever a workflow requires secrets (`configure-storage-bucket`, `connect-mcp`, `deploy-vercel`, `deploy-cloudflare`), present two safe options at the `HARD STOP`:
     - **Option A (Recommended):** User enters values directly into `.env` (or exports `CHAI_MCP_KEY` in their shell) and replies `done`.
     - **Option B:** User provides values for local `.env` write or a mode-`600` temp file without echoing them back.
   - Never bypass the user by writing temporary credentials to the database or provisioning cloud resources unless the user explicitly selects auto-provisioning.

## Quick Reference

| Task | Solution | Guide |
| --- | --- | --- |
| Deploy to Vercel with Turso/libSQL | Migrate and seed remotely, set env vars, deploy once | [deploy-vercel.md](references/deploy-vercel.md) |
| Deploy to Cloudflare Workers | Add `vinext`, `cloudflare.config.ts`, lazy registration, `cf deploy` | [deploy-cloudflare.md](references/deploy-cloudflare.md) |
| Configure R2, S3, or Supabase media | Set 5 S3 env vars + canonical UUID `CHAIBUILDER_APP_KEY` | [configure-storage-bucket.md](references/configure-storage-bucket.md) |
| Connect an AI client to `/api/mcp` | Enable user API key + `Bearer` token + Streamable HTTP | [connect-mcp.md](references/connect-mcp.md) |
| Create a custom block | 3 files (`constants.ts`, `config.ts`, `component.tsx`) + `next/dynamic` | [create-custom-block.md](references/create-custom-block.md) |
| Enable multilingual locales | Payload `localization`, `multilingualPlugin`, `apps.languages` | [add-multilingual.md](references/add-multilingual.md) |
| Toggle editor flags and plugins | `features` in `src/chaibuilder.config.ts` + paired client plugins | [toggle-builder-flags.md](references/toggle-builder-flags.md) |
| Upgrade `chaipro` safely | Pin version, update `minimumReleaseAgeExclude`, check schema diff | [upgrade-chaipro.md](references/upgrade-chaipro.md) |
| Render a ChaiBuilder page | `getChaiBuilder(props)` + `getPagePayload` + `ChaiPageCSS` + `RenderChaiBlocks` | See [Essential Patterns](#essential-patterns) |
| Toggle a core builder flag | Set under `features: { ... }` in `src/chaibuilder.config.ts` | [toggle-builder-flags.md](references/toggle-builder-flags.md) |
| Update site languages in SQLite | `cb.safeQuery` on `schema.apps`, then publish theme for `apps_online` | [add-multilingual.md](references/add-multilingual.md) |
| Register a custom block | `dynamic(() => import(...))` + `registerChaiBlock` in `blocks/index.ts` | [create-custom-block.md](references/create-custom-block.md) |
| Add a custom sidebar panel or slot | `registerChaiSidebarPanel` + `CHAI_SIDEBAR_PANEL_ORDER` / `registerChaiSlot` | See [Custom Panels, Slots, and Plugins](#custom-panels-slots-and-plugins) |
| Add custom block setting widget or field | `registerChaiBlockSettingWidget` / `registerChaiBlockSettingField` | See [Custom Panels, Slots, and Plugins](#custom-panels-slots-and-plugins) |
| Add Payload collections or hooks | Read Payload CMS guidance and reference docs | [payload/SKILL.md](../payload/SKILL.md) |

## Entry Points and Server/Client Boundaries

| Import | Runs on | Main exports |
| --- | --- | --- |
| `chaipro` | client | `registerChaiLibrary`, `defaultChaiLibrary`, `registerChaiFeatureFlag`, `registerChaiSidebarPanel`, `CHAI_SIDEBAR_PANEL_ORDER`, `registerChaiSlot`, `CHAI_SLOT_IDS`, `registerChaiHook`, `registerChaiBlockSettingWidget`, `registerChaiBlockSettingField`, editor hooks |
| `chaipro/payload/builder` | client | `ChaiWebsiteBuilder` (editor component for Payload hosts) |
| `chaipro/payload` | server | `buildChaiBuilderConfig`, `createPayloadChaiBuilder`, `asChaiBuilderGlobalProvider`, `payloadMediaPlugin` |
| `chaipro/registry` | both | `registerChaiBlock`, `registerChaiBlockProps`, `stylesProp`, `groupProps`, `builderProp`, `chaiSlot`, `registerChaiFont` |
| `chaipro/web-blocks` | both | `loadWebBlocks`, `useInnerHtml`, `addForcedClasses`, `mergeChaiStyles` |
| `chaipro/types` | types only | `ChaiBlockComponentProps`, `ChaiBlockConfig`, `ChaiStyles`, `ResolvedChaiBuilderServerConfig` |
| `chaipro/nextjs` | build | `withChaiBuilder` |
| `chaipro/nextjs/server` | server | `handleChaiActionRequest`, `CHAI_PERMISSIONS` |
| `chaipro/nextjs/render` | server | `RenderChaiBlocks`, `ChaiPageCSS` |
| `chaipro/nextjs/render-client` | client | `PreviewBanner` |
| `chaipro/db/libsql` | server | `createLibsqlDB` |
| `chaipro/ai/openrouter` | server | `openRouterPlugin` |
| `chaipro/plugins/<name>/server` | server | Per-plugin server factory (`redirectsPlugin`, `trashPlugin`, `revisionsPlugin`, `animationPlugin`, `multilingualPlugin`, `mcpPlugin`, ...) |
| `chaipro/plugins/<name>/client` | client | Per-plugin client plugin (never import the `chaipro/plugins/client` barrel) |
| `chaipro/mcp` | server | `createChaiMcpRouteHandlers` |

## Essential Patterns

### Server Config and Handle

Keep `src/chaibuilder.config.ts` free of Next.js request imports (`next/headers`) so scripts and the Payload CLI can import it. Put per-request context in `src/chaibuilder.server.ts`.

```ts
// src/chaibuilder.config.ts
import { createLibsqlDB } from 'chaipro/db/libsql'
import {
  asChaiBuilderGlobalProvider,
  buildChaiBuilderConfig,
  payloadMediaPlugin,
} from 'chaipro/payload'
import { animationPlugin } from 'chaipro/plugins/animation/server'
import { mcpPlugin } from 'chaipro/plugins/mcp/server'
import { redirectsPlugin } from 'chaipro/plugins/redirects/server'
import { revisionsPlugin } from 'chaipro/plugins/revisions/server'
import { trashPlugin } from 'chaipro/plugins/trash/server'

const chaiConfig = buildChaiBuilderConfig({
  payloadConfig: config,
  db: createLibsqlDB({
    url: process.env.DATABASE_URL || 'file:/tmp/chai-placeholder.db',
    authToken: process.env.DATABASE_AUTH_TOKEN || undefined,
  }),
  features: {
    darkMode: true,
  },
  plugins: [
    payloadMediaPlugin(),
    redirectsPlugin(),
    trashPlugin(),
    revisionsPlugin({ drafts: true, maxRevisions: 10 }),
    animationPlugin(),
    mcpPlugin({
      previewUrl: ({ baseUrl, slug }) =>
        `${baseUrl}/next/preview?path=${encodeURIComponent(slug)}`,
      designSystem: true,
    }),
  ],
  globalDataProvider: asChaiBuilderGlobalProvider({ slug: 'site-config' }),
})

export default chaiConfig
```

```ts
// src/chaibuilder.server.ts
import config from '@/chaibuilder.config'
import { createPayloadChaiBuilder } from 'chaipro/payload'

export const { getChaiBuilder } = createPayloadChaiBuilder(config)
```

### Client Editor Wiring

Import each client plugin from its own subpath and keep the array aligned with `src/chaibuilder.config.ts`. Run font, block, and library registrations at module level before `Editor` mounts.

```tsx
// src/app/(builder)/admin/editor/editor.tsx
'use client'

import { registerCustomBlocks } from '@/blocks'
import { registerProjectFonts } from '@/fonts'
import { defaultChaiLibrary, registerChaiLibrary } from 'chaipro'
import { ChaiWebsiteBuilder } from 'chaipro/payload/builder'
import { animationClientPlugin } from 'chaipro/plugins/animation/client'
import { pageErrorsClientPlugin } from 'chaipro/plugins/page-errors/client'
import { redirectsClientPlugin } from 'chaipro/plugins/redirects/client'
import { revisionsClientPlugin } from 'chaipro/plugins/revisions/client'
import { trashClientPlugin } from 'chaipro/plugins/trash/client'

const chaiClientPlugins = [
  redirectsClientPlugin,
  trashClientPlugin,
  pageErrorsClientPlugin,
  revisionsClientPlugin,
  animationClientPlugin,
]

registerProjectFonts()
registerCustomBlocks()
registerChaiLibrary('chai-library', defaultChaiLibrary())
```

### Custom Block Pattern

Use this folder layout under `blocks/` (or `src/blocks/`):

- **Standard block (`blocks/<block-name>/`)**:
  - `constants.ts` — default content values, per-variant style maps, and preview image paths.
  - `config.ts` — `ChaiBlockConfig` built with `registerChaiBlockProps`, `groupProps`, `stylesProp`, `allOf`, `variants`, `maxDepth`, `i18nProps`, and `aiProps`.
  - `component.tsx` — React Server Component (no `"use client"` directive). Put interactive logic in `<block-name>-client.tsx`.
  - Optional: `data.ts` or `provider.ts` for block data logic, and `<name>-widget.tsx` or `field.tsx` for custom setting controls.
- **Composite blocks (for example `carousel/`, `modal/`)**: Put child sub-blocks under `<block-name>/blocks/` and expose a `register<Name>Block()` helper.
- **Variants**:
  - Style or prop variants use `{ props, preview? }`. The editor writes those props into the block and resets variant-controlled props when you switch variants.
  - Alternate-markup variants must use `{ component: dynamic(() => import(...)) }`. Never use static imports for variant components.

Register every default block and alternate variant with `next/dynamic` inside `blocks/index.ts`:

```ts
// blocks/index.ts
import dynamic from 'next/dynamic'
import { registerChaiBlock } from 'chaipro/registry'
import { CounterConfig } from './counter/config'

const CounterBlock = dynamic(() => import('./counter/component'))
// Keep alternate-markup variants lazy so unused chunks do not ship to every page.
const CounterMinimalBlock = dynamic(() => import('./counter/component-minimal'))

export const registerBlocks = () => {
  registerChaiBlock(CounterBlock, {
    ...CounterConfig,
    variants: {
      minimal: { component: CounterMinimalBlock },
      boxed: { props: { styles: 'rounded-lg border bg-background px-6 py-4' } },
    },
  })
}
```

### Custom Panels, Slots, and Plugins

Run editor UI registrations at module level before `<ChaiWebsiteBuilder />` mounts:

```tsx
// app/(builder)/.../editor/_components/builder.tsx
'use client'

import { registerBlocks } from '@/blocks'
import PdfPickerWidget from '@/blocks/flipbook/pdf-picker-widget'
import ButtonField from '@/blocks/common/button-field'
import {
  CHAI_SIDEBAR_PANEL_ORDER,
  CHAI_SLOT_IDS,
  registerChaiBlockSettingField,
  registerChaiBlockSettingWidget,
  registerChaiSidebarPanel,
  registerChaiSlot,
} from 'chaipro'
import { BackButton } from './back-button'
import { menusPanel, menusPanelId } from './menus-button'

registerBlocks()
registerChaiSlot(CHAI_SLOT_IDS.TOPBAR_LEFT, BackButton)
registerChaiSidebarPanel(menusPanelId, {
  ...menusPanel,
  order: CHAI_SIDEBAR_PANEL_ORDER.REDIRECTS + 5,
})
registerChaiBlockSettingField('buttonWithLabel', ButtonField)
registerChaiBlockSettingWidget('pdf', PdfPickerWidget)
```

Lazy-load heavy panel dialogs on first open so they do not bloat the initial editor bundle:

```tsx
// app/(builder)/.../editor/_components/menus-button.tsx
'use client'

import dynamic from 'next/dynamic'
import { useState } from 'react'
import { ListTree } from 'lucide-react'
import { Button } from '@/components/ui/button'

const MenusDialog = dynamic(
  () => import('./menus-panel').then((mod) => mod.MenusDialog),
  { ssr: false },
)

export const menusPanelId = 'menus'

const MenusButton = () => {
  const [open, setOpen] = useState(false)
  const [opened, setOpened] = useState(false)

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        onClick={() => {
          setOpen(true)
          setOpened(true)
        }}
        title="Menus"
      >
        <ListTree className="h-5 w-5" />
      </Button>
      {opened && <MenusDialog open={open} onClose={() => setOpen(false)} />}
    </>
  )
}

export const menusPanel = {
  button: MenusButton,
  label: 'Menus',
  position: 'bottom' as const,
}
```

Put custom host plugins in `chai-plugins/<name>/` with separate server and client entry points:

- `chai-plugins/<name>/server/index.ts` — server plugin registered in `chaibuilder.config.ts`.
- `chai-plugins/<name>/client/index.tsx` — client plugin registered in the editor `plugins` array.

### Page Route Rendering

Call `registerProjectFonts()`, `loadWebBlocks()`, and `registerCustomBlocks()` so the route has the block registry. Use `getChaiBuilder(props)` from `@/chaibuilder.server`.

```tsx
// src/app/(frontend)/[[...slug]]/page.tsx
import { registerCustomBlocks } from '@/blocks'
import { getChaiBuilder } from '@/chaibuilder.server'
import { registerProjectFonts } from '@/fonts'
import { ChaiPageCSS, RenderChaiBlocks } from 'chaipro/nextjs/render'
import { PreviewBanner } from 'chaipro/nextjs/render-client'
import { loadWebBlocks } from 'chaipro/web-blocks'
import { draftMode } from 'next/headers'

registerProjectFonts()
loadWebBlocks()
registerCustomBlocks()

export default async function Page(props: PageProps) {
  const { slug: slugParams } = await props.params
  const slug = slugParams && slugParams.length > 0 ? `/${slugParams.join('/')}` : '/'
  const cb = await getChaiBuilder(props)
  const { isEnabled } = await draftMode()
  const { page, settings, pageData, pageProps } = await cb.getPagePayload(slug)

  return (
    <html className={`scroll-smooth`} lang={page.lang}>
      <head>
        <ChaiPageCSS page={page} />
      </head>
      <body className={`font-body antialiased`}>
        <PreviewBanner show={isEnabled} />
        <RenderChaiBlocks pageData={pageData} settings={settings} page={page} pageProps={pageProps} />
      </body>
    </html>
  )
}
```

### Updating Site Languages in SQLite

Use camelCase columns (`fallbackLang` and `languages`) and store only additional locales in `languages`. After updating `apps`, publish the theme in `/admin/editor` so `apps_online` refreshes.

```ts
import { eq } from 'drizzle-orm'

await cb.safeQuery(({ db, schema }) =>
  db
    .update(schema.apps)
    .set({ fallbackLang: 'en', languages: ['fr'] })
    .where(eq(schema.apps.id, cb.context.appId)),
)
```

## Critical Pitfalls

### 1. Server/Client Boundary Violations

```ts
// ❌ WRONG: Throws on the server or pulls unused client bundles (such as realtime)
import { ChaiWebsiteBuilder } from 'chaipro'
import { redirectsClientPlugin } from 'chaipro/plugins/client'

// ✅ CORRECT: Use dedicated subpaths per runtime
import { ChaiWebsiteBuilder } from 'chaipro/payload/builder'
import { redirectsClientPlugin } from 'chaipro/plugins/redirects/client'
```

### 2. Core Flags Passed to `<ChaiWebsiteBuilder />`

In `chaipro` `0.5.4`, `<ChaiWebsiteBuilder />` ignores `props.flags` at runtime.

```tsx
// ❌ WRONG: Ignored by ChaiWebsiteBuilder at runtime
<ChaiWebsiteBuilder flags={{ darkMode: true }} />

// ✅ CORRECT: Set core flags in src/chaibuilder.config.ts
buildChaiBuilderConfig({
  features: { darkMode: true },
})
```

### 3. Dropping Style Attributes and Re-injecting Rich Text

`ChaiStyles` objects carry HTML attributes (`id`, `data-*`, `aria-*`) from the Settings panel. Inline `{ __html }` objects re-inject DOM nodes on every React 19 render.

```tsx
// ❌ WRONG: Drops editor attributes and re-applies HTML on every click
<h2 className={headingStyles.className} dangerouslySetInnerHTML={{ __html: heading }} />

// ✅ CORRECT: Spread style objects (or use addForcedClasses / mergeChaiStyles) and useInnerHtml
const headingHtml = useInnerHtml(heading)
<h2 {...headingStyles} dangerouslySetInnerHTML={headingHtml} />
```

### 4. Plugin Drift and Animation Visibility

```ts
// ❌ WRONG: Client plugin without server plugin (UI stays hidden),
// or animation render.css imported without ChaiAnimationProvider (blocks stay hidden).
import 'chaipro/plugins/animation/render.css'

// ✅ CORRECT: Pair server and client plugins, and use both animation runtime pieces or neither
import { ChaiAnimationProvider } from 'chaipro/plugins/animation/render'
import 'chaipro/plugins/animation/render.css'
```

### 5. Multilingual SQLite Columns

```sql
-- ❌ WRONG: Wrong column name and default locale duplicated in languages
UPDATE apps SET fallback_lang = 'en', languages = '["en","fr"]' WHERE id = '<app-id>';

-- ✅ CORRECT: camelCase columns and additional locales only, then publish theme in editor
UPDATE apps SET fallbackLang = 'en', languages = '["fr"]' WHERE id = '<app-id>';
```

### 6. Production Migrations

```ts
// ❌ WRONG: Enabling prodMigrations or PAYLOAD_DB_PUSH in production
export default buildConfig({ prodMigrations: migrations })

// ✅ CORRECT: Keep prodMigrations omitted and apply real migrations explicitly
// pnpm payload migrate
```

Never create or commit an empty migration in `src/migrations/`.

## Project Structure

Projects place these folders either at the repository root or under `src/`:

```txt
├── app/
│   ├── (admin-editor)/ | (builder)/  # Editor route (_components/builder.tsx, *-button.tsx, *-panel.tsx, builder.css)
│   ├── (frontend)/ | (sites)/        # Catch-all [[...slug]]/page.tsx, preview routes, global CSS
│   ├── api/chai/route.ts             # ChaiBuilder action route (or inside builder group)
│   ├── api/mcp/route.ts              # Optional stateless Streamable HTTP MCP endpoint
│   ├── (payload)/                    # Optional Payload CMS admin, importMap, and REST/GraphQL APIs
│   ├── (setup)/                      # Optional first-run /setup wizard
│   └── sitemap.ts                    # Localized sitemap generator
├── blocks/
│   ├── index.ts                      # registerBlocks() with next/dynamic
│   ├── <block-name>/                 # constants.ts, config.ts, component.tsx, optional *-client.tsx, data.ts, field.tsx, *-widget.tsx
│   └── <composite>/blocks/           # Sub-blocks for composite blocks (for example carousel, modal)
├── chai-plugins/                     # Custom host plugins (<name>/server/index.ts, <name>/client/index.tsx)
├── page-types/                       # Custom dynamic page type definitions
├── data-providers/                   # Global and block server data providers
├── library/                          # Custom block library providers (registerChaiLibrary)
├── fonts/                            # Custom font registrations (registerChaiFont)
├── collections/                      # Optional Payload CMS collections
├── migrations/                       # Explicit database migrations
├── chaibuilder.config.ts             # Plain-data ChaiBuilder config (features, plugins, AI, pageTypes)
├── chaibuilder.server.ts             # Server handle exporting getChaiBuilder
└── payload.config.ts                 # Optional Payload CMS config
```

## Common Gotchas

1. **Unregistered blocks render `null` silently.** Call `loadWebBlocks()` and `registerCustomBlocks()` in both the editor and the page route.
2. **`CHAIBUILDER_APP_KEY` must be a canonical UUID (`8-4-4-4-12`).** `getMediaStoragePrefix()` requires it to enable `s3Storage`.
3. **MCP strips cookies.** Send `Authorization: Bearer <key>` and `Accept: application/json, text/event-stream` to `POST /api/mcp`. `GET` and `DELETE` return `405`.
4. **Keep `pnpm-workspace.yaml` updated during upgrades.** Append new `chaipro` versions to `minimumReleaseAgeExclude` with `|| <version>` and keep `overrides` aligned with Payload packages.
5. **Do not put plugin-owned flags in `features`.** Keys such as `animation`, `layoutPages`, `redirects`, `revisions`, `library`, `aiCredits`, and `designSystem` belong in their server plugin options.
6. **Check `og:locale` defaults.** `cb.generateMetaData` defaults `en` to `en_CA` and `fr` to `fr_CA`. Override them with the second transform argument if needed.
7. **Always write `ChaiBuilder` or `CHAIBUILDER`.** Never separate the two words with a space or underscore.
8. **Keep secrets out of committed files.** Put API keys, passwords, and database tokens in `.env` or host environment settings.
9. **Confirm destructive or remote actions first.** Ask the user before creating cloud resources, running deploys, or changing remote databases.
10. **Manage temporary dev servers cleanly.** Check for an existing dev server before starting one, and stop any temporary server after verification.
11. **Keep variant components lazy.** Always wrap alternate-markup variants in `next/dynamic` so unused chunks do not ship to every page.
12. **Register editor extensions at module level.** Call `registerChaiSidebarPanel`, `registerChaiSlot`, `registerChaiBlockSettingWidget`, and `registerChaiBlockSettingField` before `<ChaiWebsiteBuilder />` mounts.

## Useful Commands

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Generate `public/chaistyles.css` and start the local dev server |
| `pnpm build` | Generate `public/chaistyles.css` and build the production bundle |
| `pnpm payload migrate` | Apply pending database migrations |
| `pnpm payload migrate:create` | Create a new migration after collection or schema changes |
| `pnpm generate:types` | Regenerate `src/payload-types.ts` |
| `pnpm generate:importmap` | Regenerate `src/app/(payload)/admin/importMap.js` |
| `pnpm generate:chaistyles` | Regenerate `public/chaistyles.css` |
| `pnpm exec tsc --noEmit` | Run TypeScript type checks |
| `pnpm lint` | Run ESLint across the repository |
| `pnpm test:int` | Run Vitest integration tests |
| `pnpm test:e2e` | Run Playwright end-to-end tests |

## Reference Documentation

- **[deploy-vercel.md](references/deploy-vercel.md)** — Deploy a ChaiBuilder project to Vercel with Turso/libSQL migrations and seeding.
- **[deploy-cloudflare.md](references/deploy-cloudflare.md)** — Adapt and deploy a ChaiBuilder project to Cloudflare Workers with `vinext` and `cf`.
- **[configure-storage-bucket.md](references/configure-storage-bucket.md)** — Configure Cloudflare R2, Amazon S3, Supabase Storage, or custom S3-compatible media uploads.
- **[connect-mcp.md](references/connect-mcp.md)** — Connect Claude Code, Cursor, Claude Desktop, VS Code, Codex, or Antigravity to `/api/mcp`.
- **[create-custom-block.md](references/create-custom-block.md)** — Create and register a custom React Server Component ChaiBuilder block.
- **[add-multilingual.md](references/add-multilingual.md)** — Enable multilingual locales across Payload, `multilingualPlugin`, `apps`, and frontend routes.
- **[toggle-builder-flags.md](references/toggle-builder-flags.md)** — Toggle ChaiBuilder core `features` flags, feature plugins, and experimental browser flags.
- **[upgrade-chaipro.md](references/upgrade-chaipro.md)** — Upgrade `chaipro`, check peer and SQLite schema diffs, and verify build and tests.
- **[payload/SKILL.md](../payload/SKILL.md)** — Payload CMS collections, fields, hooks, access control, queries, and plugins.
