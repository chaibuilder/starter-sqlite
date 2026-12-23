# Toggle ChaiBuilder Builder Flags

You are toggling ChaiBuilder editor flags, feature plugins, or experimental browser flags in the user's ChaiBuilder project, at the user's request.

## CONTEXT (why the steps look the way they do)

- ChaiBuilder has three separate toggle systems: core builder flags, server plus client feature plugins, and per-browser experimental flags.
- In `chaipro` `0.5.4`, `<ChaiWebsiteBuilder />` ignores its own `flags` prop at runtime. `ChaiBuilderInner` passes `flags={{ ...serverConfig?.features, librarySite: isLibrarySite }}` to `ChaiBuilderEditor`, and `mergedPagesPropsAtom` overwrites `flags` with `serverConfig.features`. Core flags therefore must be set under `features: { ... }` in `src/chaibuilder.config.ts`.
- Plugin-owned features cannot be set in `features: { ... }`. They require the server plugin in `src/chaibuilder.config.ts` and the matching client plugin in `src/app/(builder)/admin/editor/editor.tsx`.
- Most client plugins hide their UI until their server plugin is active. A missing client plugin leaves API actions active with no editor UI.
- Experimental flags registered with `registerChaiFeatureFlag` are stored only in browser `localStorage` under `chai-feature-flags`. The `value` option does not default-enable a flag.

## RULES

1. Run the steps below in order, exactly as written.
2. Show live step progress as each step starts and finishes: use the host agent's native step-progress tool (for example `update_steps` or `TodoWrite`) when available, and print the compact checklist plus one short status sentence at phase boundaries or when pausing for user input.
3. If a command fails, print the matching line from ERRORS and stop.
4. Never print .env contents (it holds secrets). Never commit tokens, secrets, passwords, or emails. Use `<placeholders>`.
5. Always keep server plugins in `src/chaibuilder.config.ts` and client plugins in `src/app/(builder)/admin/editor/editor.tsx` in sync.
6. Never import from the `chaipro/plugins/client` barrel in client code. Always use one subpath import per plugin.
7. Always write `ChaiBuilder` as one word.
8. Never invent flag or plugin choices. If any decision is missing, stop at Step 2 and wait for the user's reply before editing files.

## CHECKLIST

Symbols: ⬜ not started · ⏳ running · ✅ done. Update and reprint after each step:

```text
⬜ Inspect the project
⬜ Confirm requested changes
⬜ Update core builder flags
⬜ Update server and client feature plugins
⬜ Register custom experimental feature flags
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
2. Read `package.json` to confirm the installed `chaipro` version (for example `0.5.4`).
3. Read `src/chaibuilder.config.ts` to list current `features` (if any) and server `plugins`.
4. Read `src/app/(builder)/admin/editor/editor.tsx` to list `chaiClientPlugins` and props on `<ChaiWebsiteBuilder />`.
5. Read `src/app/(frontend)/layout.tsx` and `src/app/(frontend)/[[...slug]]/page.tsx` to check whether `ChaiAnimationProvider` and `chaipro/plugins/animation/render.css` are wired.
6. Check `src/utilities/adminRoute.ts` and `.env` key presence (never print values) to note `<admin-route>` (`PAYLOAD_ADMIN_ROUTE`, default `/admin`) and `<local-url>` (from `.env` or `package.json`, default `http://localhost:3000`).

---

## STEP 2 — Confirm requested changes (HARD STOP)

Give a 2–3 line summary of what Step 1 found (installed `chaipro` version, current `features`, plugin arrays, animation wiring, `<local-url>`, `<admin-route>`).

If the user already specified exact flags or plugins and their target states, skip asking and proceed.

If any decision is missing, ask in ONE structured prompt with a `(Recommended)` default. Never ask for information you can read from the repo. Confirm only:

- Which flags, plugins, or custom experimental flags to change.
- Desired mode for plugins: `(Recommended) Disable with { enabled: false } to keep data and registration`, or remove from both arrays.
- For `animationPlugin`: `(Recommended) Wire ChaiAnimationProvider and render.css in src/app/(frontend)/layout.tsx`, or turn the plugin off on both sides.

**HARD STOP: End your turn and wait for the user's reply before editing any files.**

---

## STEP 3 — Update core builder flags

Use this table for all 18 keys in `ChaiWebsiteBuilderProps['flags']`, plus the 2 server-only core keys (`ai`, `trash`). Defaults come from `chaipro` `CORE_DEFAULT_CHAI_BUILDER_SERVER_CONFIG` and `useBuilderProp("flags.*")` calls.

| Key | Default | Owner | Effect |
| --- | --- | --- | --- |
| `librarySite` | `false` | Derived | True when any loaded library has `isSiteLibrary: true`. Do not set manually. |
| `copyPaste` | `true` | `features` | Enables block and class copy/paste actions. |
| `darkMode` | `false` | `features` | Shows the dark mode toggle in the Theme panel. |
| `dataBinding` | `true` | `features` | Enables data-binding widgets, filters, RTE bindings, and top-bar switcher. |
| `importHtml` | `true` | `features` | Shows Import HTML in the Add Blocks panel. |
| `importTheme` | `true` | `features` | Shows Import Theme in the Theme panel. |
| `partialBlocks` | `true` | `features` | Enables partial block creation, tabs, and search results. |
| `gotoSettings` | `false` | `features` | Shows the "Go to settings" action on block floating actions. |
| `dragAndDrop` | `true` | `features` | Enables drag and drop on the canvas and Add Blocks panel. |
| `validateStructure` | `true` | `features` | Runs live structure-rule validation while editing. |
| `designTokens` | `true` | `features` | Enables the design token picker in the classes panel. |
| `resetSeoToDefault` | `false` | `features` | Shows the "Reset to default" action in the SEO panel. |
| `pagesManager` | `true` | `features` | Enables the Pages Manager sheet and its top-bar trigger. |
| `chaiBranding` | `false` | `features` | Shows ChaiBuilder name, version banner, and docs links. Off for white-label hosts. |
| `upstreamPages` | `false` | `features` | Enables linked pages that render a host-supplied upstream page. |
| `animation` | `false` | Plugin | Owned by `animationPlugin()` (`chaipro/plugins/animation/server`). Do not set in `features`. |
| `layoutPages` | `false` | Plugin | Owned by `layoutPlugin()` (`chaipro/plugins/layout/server`). Do not set in `features`. |
| `siteLayout` | `false` | `features` | Shows the "Site layout" select (`container`, `fluid`, `narrow`) in the Theme panel. |
| `ai` | `true` | `features` | Server-only core key. Turns all builder AI UI and server model actions on or off. |
| `trash` | `true` | `features` | Server-only core key. Soft-delete panel and flows (also needs `trashPlugin()`). |

> **Important (`chaipro` `0.5.4`):** Do NOT rely on `<ChaiWebsiteBuilder flags={{ ... }} />` in `src/app/(builder)/admin/editor/editor.tsx`. `ChaiWebsiteBuilder` does not forward `props.flags` to `ChaiBuilderEditor`. Set core flags under `features` in `src/chaibuilder.config.ts` instead.

Add or update `features` inside `buildChaiBuilderConfig(...)` in `src/chaibuilder.config.ts`:

```ts
const chaiConfig: Readonly<ResolvedChaiBuilderServerConfig> = buildChaiBuilderConfig({
  // ...existing config
  features: {
    darkMode: true,
    resetSeoToDefault: true,
    // Set ai: false to disable editor AI without removing aiPlugin().
  },
})
```

Only mention `<ChaiWebsiteBuilder flags={{ ... }} />` when explaining the TypeScript prop shape (`ChaiWebsiteBuilderProps['flags']`). Never pass plugin-owned keys (`animation`, `layoutPages`, `redirects`, `revisions`, `library`, `aiCredits`, `designSystem`) in `features` — they do not type-check.

---

## STEP 4 — Update server and client feature plugins

Use one import per plugin. Keep `src/chaibuilder.config.ts` and `src/app/(builder)/admin/editor/editor.tsx` in sync.

### Plugin map

| Feature | Server import (`src/chaibuilder.config.ts`) | Supports `enabled: false` | Client import (`editor.tsx`) |
| --- | --- | --- | --- |
| Redirects | `redirectsPlugin` from `chaipro/plugins/redirects/server` | Yes | `redirectsClientPlugin` from `chaipro/plugins/redirects/client` |
| Trash | `trashPlugin` from `chaipro/plugins/trash/server` | No (remove both) | `trashClientPlugin` from `chaipro/plugins/trash/client` |
| AI extras | `aiAdvancedPlugin` from `chaipro/plugins/ai-advanced/server` | No (use `features: { ai: false }` or remove both) | `aiAdvancedClientPlugin` from `chaipro/plugins/ai-advanced/client` |
| Revisions | `revisionsPlugin` from `chaipro/plugins/revisions/server` | Yes | `revisionsClientPlugin` from `chaipro/plugins/revisions/client` |
| Animation | `animationPlugin` from `chaipro/plugins/animation/server` | Yes | `animationClientPlugin` from `chaipro/plugins/animation/client` |
| Multilingual | `multilingualPlugin` from `chaipro/plugins/multilingual/server` | No (remove both) | `multilingualClientPlugin` from `chaipro/plugins/multilingual/client` |
| Site library | `libraryPlugin` from `chaipro/plugins/library/server` | Yes | `libraryClientPlugin` from `chaipro/plugins/library/client` |
| Stock image search | `mediaSearchPlugin` from `chaipro/plugins/media-search/server` | Yes | `mediaSearchClientPlugin` from `chaipro/plugins/media-search/client` |
| Plans and credits | `plansPlugin` from `chaipro/plugins/plans/server` | Use `{ aiCredits: false }` | `plansClientPlugin` from `chaipro/plugins/plans/client` |
| Layout pages | `layoutPlugin` from `chaipro/plugins/layout/server` | Yes | None |
| Form submissions | `formSubmissionsPlugin` from `chaipro/plugins/form-submissions/server` | No (remove server) | None |
| Payload media | `payloadMediaPlugin` from `chaipro/payload` | No (keep for Payload DAM) | None (core media UI) |
| MCP server | `mcpPlugin` from `chaipro/plugins/mcp/server` | No (remove server) | None |
| Page errors | None | N/A | `pageErrorsClientPlugin` from `chaipro/plugins/page-errors/client` |
| Bulk publish | None | N/A | `bulkPublishClientPlugin` from `chaipro/plugins/bulk-publish/client` |
| Export code | None | N/A | `exportCodeClientPlugin` from `chaipro/plugins/export-code/client` |
| Empty-page starter | None | N/A | `emptyPageStarterClientPlugin` from `chaipro/plugins/empty-page-starter/client` |
| Realtime editing | None | N/A | `realtimeClientPlugin` from `chaipro/plugins/realtime/client` |

Note on legacy aliases: `src/chaibuilder.config.ts` currently imports `aiPlugin` from `chaipro/plugins/ai-pro/server`, and `src/app/(builder)/admin/editor/editor.tsx` imports `aiProClientPlugin` from `chaipro/plugins/ai-pro/client`. Both are deprecated aliases for `aiAdvancedPlugin` and `aiAdvancedClientPlugin`. Prefer the `ai-advanced` subpaths when adding or refactoring.

### Rules for turning plugins off

- Use `{ enabled: false }` when the plugin supports it and you want to keep stored rows or registrations (for example, `redirectsPlugin({ enabled: false })`, `revisionsPlugin({ enabled: false })`, `animationPlugin({ enabled: false })`).
- Otherwise, remove the plugin from both the server `plugins` array and `chaiClientPlugins`.
- Do not add a client counterpart for `mcpPlugin`, `payloadMediaPlugin`, `layoutPlugin`, `formSubmissionsPlugin`, `tenancyPlugin`, or `rolesPlugin` — they have none.
- Do not remove `payloadMediaPlugin()` unless replacing it with `mediaPlugin({ storage })`. Exactly one media plugin must stay registered.

### Animation render caveat

Some ChaiBuilder projects register `animationPlugin()` and `animationClientPlugin`, but `src/app/(frontend)/layout.tsx` does NOT currently wrap children in `ChaiAnimationProvider` or import `chaipro/plugins/animation/render.css`.

`render.css` hides `[data-animation]` elements until `ChaiAnimationProvider` animates them. Always use **both** or **neither**:

```tsx
// src/app/(frontend)/layout.tsx
import type { Metadata } from 'next'
import { ChaiAnimationProvider } from 'chaipro/plugins/animation/render'
import 'chaipro/plugins/animation/render.css'
import './public.css'

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return <ChaiAnimationProvider>{children}</ChaiAnimationProvider>
}
```

If the user does not want animations, disable `animationPlugin({ enabled: false })` and remove `animationClientPlugin` from `chaiClientPlugins`.

---

## STEP 5 — Register custom experimental feature flags

Skip this step if the user did not ask for a custom experimental browser flag.

1. Create or update a client-only setup module (for example `src/app/(builder)/admin/editor/feature-flags.ts`) and import it at module level in `src/app/(builder)/admin/editor/editor.tsx`:

```ts
'use client'

import { registerChaiFeatureFlag } from 'chaipro'

registerChaiFeatureFlag('<flag-key>', {
  description: '<short description>',
})
```

2. Read or toggle the flag inside editor components with `useChaiFeatureFlag('<flag-key>')`, `useChaiFeatureFlagToggle('<flag-key>')`, or `<IfChaiFeatureFlag flagKey="<flag-key>">`.
3. Tell the user how to toggle registered flags in the browser: press `Ctrl+Shift+1` (`Cmd+Shift+1` / `Meta+Shift+1` on macOS, even though the panel label prints `(Ctrl+Shift+1 to toggle)`) inside `<admin-route>/editor` (default `/admin/editor`).

> **Warning:** `registerChaiFeatureFlag('<flag-key>', { value: true })` does NOT enable the flag by default. `useChaiFeatureFlag` only checks whether `<flag-key>` is listed in browser `localStorage` under `chai-feature-flags`. The `value` field is stored and never read. Do not use experimental flags for permissions, security, or production rollouts.

---

## STEP 6 — Verify

Run checks using the detected package manager (commands shown for `pnpm`):

1. `pnpm exec tsc --noEmit`
2. `pnpm lint`
3. `pnpm build`
4. Open `<local-url><admin-route>/editor` (default `http://localhost:3000/admin/editor`) and confirm the expected panel, button, toggle, or `Ctrl+Shift+1` widget reflects every change.
5. If animation was changed, open a public page and confirm animated blocks with `data-animation` render visibly.

---

## STEP 7 — Final output

Print this summary table followed by the single bold completion line (add a short `Warnings / Notes` section below if any check failed, skipped, or requires follow-up):

| Item | Change | File | Status |
| --- | --- | --- | --- |
| Core flags | `<keys updated or none>` | `src/chaibuilder.config.ts` | `<done/skipped>` |
| Server plugins | `<plugins updated or none>` | `src/chaibuilder.config.ts` | `<done/skipped>` |
| Client plugins | `<plugins updated or none>` | `src/app/(builder)/admin/editor/editor.tsx` | `<done/skipped>` |
| Animation render | `<provider + render.css status>` | `src/app/(frontend)/layout.tsx` | `<done/skipped>` |
| Experimental flags | `<keys registered or none>` | `<file path or none>` | `<done/skipped>` |
| Checks | `tsc --noEmit`, `lint`, `build` | project root | `<pass/fail>` |

**ChaiBuilder builder flags and plugins are updated and verified.**

---

## ERRORS (print one line, then stop)

- Flag key rejected by TypeScript in `features`: `Invalid features key — plugin-owned flags (animation, layoutPages, redirects, revisions, library, aiCredits, designSystem) must be configured via their server plugin, not features.`
- Panel does not appear after adding client plugin: `Client plugin UI is hidden — register the matching server plugin in src/chaibuilder.config.ts without { enabled: false }.`
- Build fails importing `chaipro/plugins/client`: `Do not import the chaipro/plugins/client barrel — import each plugin from chaipro/plugins/<name>/client.`
- Server import in client file: `Server plugin imported in editor.tsx — move /server imports to src/chaibuilder.config.ts and use /client imports in editor.tsx.`
- Animated blocks stay invisible on public pages: `Missing animation runtime — import both ChaiAnimationProvider and chaipro/plugins/animation/render.css in src/app/(frontend)/layout.tsx, or disable animationPlugin.`
- Custom experimental flag starts off despite `value: true`: `Experimental flags are always off by default — toggle them with Ctrl+Shift+1 (Cmd+Shift+1 on macOS) or add the key to localStorage chai-feature-flags.`
- `<ChaiWebsiteBuilder flags={...}>` has no effect in `chaipro` `0.5.4`: `ChaiWebsiteBuilder ignores props.flags — move core flags into features: { ... } in src/chaibuilder.config.ts.`
- `tsc`, `lint`, or `build` fails: `Verification failed — fix the reported error in <file> before finishing.`
