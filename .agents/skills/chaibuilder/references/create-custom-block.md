# Create a ChaiBuilder Custom Block

You are creating and registering a custom block in the user's ChaiBuilder project, at the user's request.

## CONTEXT (why the steps look the way they do)
- A block is a React component plus a config object. The config tells the editor how to list, nest and edit the block. The component renders it on the editor canvas and on the live site.
- Live pages render blocks as **React Server Components**. The block's main component has no directive. Only the interactive part goes in a separate `"use client"` file, because Next.js turns every export of a `"use client"` file into a client reference on the server, and a config exported from there breaks registration.
- Imports come from the ChaiBuilder package the project uses: `chaipro/registry` (`registerChaiBlock`, `registerChaiBlockProps`, `stylesProp`, `groupProps`, `builderProp`, `chaiSlot`, `defaultChaiStyles`), `chaipro/types` (`ChaiBlockComponentProps`, `ChaiBlockConfig`, `ChaiStyles`) and `chaipro/web-blocks` (`useInnerHtml`, `addForcedClasses`, `mergeChaiStyles`). A `chaicore` project uses the same subpaths with `chaicore`. A project that vendors the source uses `~/registry`, `~/types`, `~/web-blocks/use-inner-html` and `~/web-blocks/helper`. Always copy the specifier that `<blocksDir>/index.ts` already uses. Never import the bare `chaipro` package in a block file: it is the editor and throws on the server.
- Every block lives in one folder with three files: `constants.ts` (all default content, class strings and preview paths), `config.ts` (wiring only) and `component.tsx` (markup only). Editors change content and styles in one place, and the config stays readable.
- Each `stylesProp` is one element the user can restyle in the editor's style panel. The component receives it as a `ChaiStyles` object (`{ className, ...attributes }`), with `dt#` design tokens already resolved. Spread it on its element.
- A `ChaiStyles` object also carries the HTML attributes an editor sets on that element in the Settings panel (`id`, `data-*`, `aria-*`, `title`). Reading only `styles.className`, or writing `className={styles.className + " x"}`, silently drops them. To add classes the editor can't remove, or to combine two style props, use `addForcedClasses` and `mergeChaiStyles` from `<pkg>/web-blocks`. They keep every attribute.
- Page CSS is compiled from the classes stored in blocks. Put Tailwind classes in `stylesProp` defaults, not in JSX, so the editor can change them and the page CSS includes them.
- Rich text is stored as an HTML string. React 19 re-applies an inline `dangerouslySetInnerHTML={{ __html }}` object on every render, which re-injects the DOM on every canvas click. Use `useInnerHtml(value)` from `<pkg>/web-blocks`, which keeps the object stable.
- Server data for a block comes from `blockDataProviders` in `src/chaibuilder.config.ts`, keyed by block `type`. The result is spread onto the component as top-level props. Never fetch inside the component.
- `type` is stored in page JSON. Never rename a `type` or a prop key after pages use it: saved blocks stop rendering or lose their values.

## RULES
1. Run the steps below in order, exactly as written.
2. Show live step progress as each step starts and finishes: use the host agent's native step-progress tool (for example `update_steps` or `TodoWrite`) when available, and print the compact checklist plus one short status sentence at phase boundaries or when pausing for user input.
3. If a command fails, print the matching line from ERRORS and stop.
4. Never print .env contents (it holds secrets).
5. Every visible text, image and link value is a prop with a `default`. Never hard-code content in JSX.
6. Colors are theme tokens only: `bg-background`, `text-foreground`, `bg-primary`, `text-primary-foreground`, `bg-muted`, `text-muted-foreground`, `border-border`, `bg-accent`, with opacity (`text-foreground/70`). No hex, `rgb()`, `white` or `black`.
7. No arbitrary Tailwind values (`text-[52px]`, `mt-[18px]`, `bg-[#fff]`). Use the default scale: spacing is px ÷ 4 (`18px` is `4.5`, `280px` is `70`), font size is the nearest step (`text-sm` 14 … `text-6xl` 60).
8. Never invent a data source, an API, an env var or a tenant id. Ask the user.
9. Never invent block requirements, keys, secrets, or env values. Always stop at Step 2 and wait for the user's reply before writing files.

## CHECKLIST
Symbols: ⬜ not started · ⏳ running · ✅ done. Update and reprint after each step:
```
⬜ Preflight (find project layout)
⬜ Ask inputs
⬜ Write constants
⬜ Write config
⬜ Write component
⬜ Data provider
⬜ Register block
⬜ Verify
```

---

## STEP 1 — Preflight (Find project layout)
Detect the package manager (`<pm>`) from the lockfile (`pnpm-lock.yaml` → `pnpm`, `package-lock.json` → `npm`, `yarn.lock` → `yarn`, `bun.lock`/`bun.lockb` → `bun`).

```
ls src/blocks/index.ts blocks/index.ts 2>/dev/null
```
- `src/blocks/index.ts` exists: `<blocksDir> = src/blocks`.
- Only `blocks/index.ts` exists: `<blocksDir> = blocks`.
- Neither exists: print the "No blocks index" error and stop.

Read `<blocksDir>/index.ts` and note:
- `<pkg>`: the specifier before `/registry` in its `registerChaiBlock` import (`chaipro`, `chaicore` or `~`).
- `<registerFn>`: the exported function that calls `registerChaiBlock` (e.g. `registerCustomBlocks`), or none when registrations run at the top level.

Check existing block `group` values so new blocks follow repo conventions:
```
grep -rn "group:" <blocksDir> 2>/dev/null || true
```

Check the editor and the live site both load the blocks module. `<needle>` is `<registerFn>()` when `<registerFn>` exists, else `@/blocks`:
```
grep -rlnF "<needle>" src app components chaibuilder.server.ts 2>/dev/null | grep -v "^<blocksDir>/"
```
The output must list one editor file (path contains `editor`) and one server file (the page route `[[...slug]]/page.tsx` or `chaibuilder.server.ts`). If either is missing, print the "Blocks not wired" error and stop.

Check for an icon package:
```
grep -oE '"(lucide-react|@radix-ui/react-icons)"' package.json
```
Note `<iconPkg>` (the first match), or none.

Detect `<local-url>` (from `.env` or `package.json`, default `http://localhost:3000`) and `<admin-route>` (`PAYLOAD_ADMIN_ROUTE` in `.env`, default `/admin`) without printing secret values.

## STEP 2 — Ask inputs (HARD STOP)
Give a 2–3 line summary of what Step 1 found (`<blocksDir>`, `<pkg>`, `<registerFn>`, `<iconPkg>`, existing `group` names, `<local-url>`, `<admin-route>`).

If the user gave a design, screenshot, HTML or description, fill in what you can from it first. Then ask only what is still missing, in ONE structured prompt:

- Q1 header: `Block` — "What does the block show?" Options: `Section (hero, CTA, features, pricing, FAQ) (Recommended)`, `Small element (badge, counter, card)`, `Container that holds other blocks`
- Q2 header: `Placement` — "Where do editors add it?" Options: `Blocks tab, top level only (Recommended)`, `Blocks tab, anywhere`, `Library tab with a preview image`
- Q3 header: `Interactive` — "Does it need browser state (tabs, accordion, slider, video)?" Options: `No — server only (Recommended)`, `Yes — add a client part`
- Q4 header: `Data` — "Where does its data come from?" Options: `Editor fields only (Recommended)`, `Server data (API or database)`

If the answer to Q4 is `Server data`, ask in plain text, one line: `Which API or table, and which env var holds its URL or key?`

**HARD STOP: End your turn and wait for the user's reply before writing any files.**

After the user replies, set:
- `<BlockType>`: PascalCase, unique, e.g. `PricingTable`.
- `<block-name>`: kebab-case of the same name, e.g. `pricing-table`.
- `<BLOCK>`: SCREAMING_SNAKE_CASE, e.g. `PRICING_TABLE`.

Check the type is free. This must print nothing:
```
grep -rn "type: ['\"]<BlockType>['\"]" <blocksDir>
```
If it prints a line, print the "Type exists" error and stop.

Print your assumptions as one short list (fields, style elements, variants), then continue.

## STEP 3 — Write constants
Create `<blocksDir>/<block-name>/constants.ts`. Every `default` and every class string lives here.

```ts
/** Library card image per look. Only when the block is in the Library tab. */
export const <BLOCK>_PREVIEWS: Record<string, string> = {
  default: "/images/blocks/<block-name>.webp",
};

/** Every value the props schema ships as `default`. */
export const <BLOCK>_CONTENT = {
  tagline: "Pricing",
  heading: "Simple plans for every team",
  ctaText: "Get started",
  ctaLink: { type: "url", href: "", target: "_self" },
  items: [
    { title: "Starter", text: "For small sites." },
    { title: "Pro", text: "For growing teams." },
  ],
};

/** One entry per style prop. Keys MUST equal the style prop keys in config.ts. */
export const <BLOCK>_STYLES: Record<string, Record<string, string>> = {
  default: {
    styles: "dt#content-gutter-y bg-background font-body",
    innerStyles: "dt#site-content-width dt#content-gutter-x flex flex-col gap-8",
    taglineStyles: "text-sm font-semibold uppercase tracking-widest text-primary",
    headingStyles: "font-heading text-3xl leading-tight text-foreground lg:text-5xl",
    itemStyles: "dt#card p-6",
    ctaStyles: "dt#btn dt#btn-primary dt#btn-lg self-start",
  },
  // One entry per variant. List only the style props the variant changes.
  muted: {
    styles: "dt#content-gutter-y bg-muted font-body",
  },
};
```

Styling rules for every class string:
- Section root: `dt#content-gutter-y`. Its inner wrapper: `dt#site-content-width dt#content-gutter-x`. Never hand-write the section's `px-`, `py-` or `max-w-`. Tokens take no breakpoint prefix (`lg:dt#…` does nothing).
- Component looks come from design tokens, placed first in the string: `dt#btn`, `dt#btn-primary`, `dt#btn-outline`, `dt#btn-secondary`, `dt#btn-lg`, `dt#card`, `dt#badge`, `dt#input`, `dt#alert`, `dt#separator`.
- `font-heading` on headings, `font-body` on the section root.
- Mobile-first: base classes for phones, then `sm:`, `md:`, `lg:`.
- A small element (not a section) skips the gutter tokens and uses only what it needs.

If the block goes in the Library tab, put each preview image at `public/images/blocks/<block-name>.webp` (and `public/images/blocks/<block-name>-<variant>.webp` per variant). Ask the user for the images. Never commit a path whose file does not exist.

## STEP 4 — Write config
Create `<blocksDir>/<block-name>/config.ts`. Wiring only: no literal content, no class strings.

```ts
import { groupProps, registerChaiBlockProps, stylesProp } from "<pkg>/registry";
import type { ChaiBlockConfig } from "<pkg>/types";
import { LayoutTemplate } from "lucide-react"; // only when <iconPkg> exists
import { <BLOCK>_CONTENT, <BLOCK>_STYLES } from "./constants"; // add <BLOCK>_PREVIEWS only for the Library tab

const content = <BLOCK>_CONTENT;
const style = <BLOCK>_STYLES.default;

export const <BlockType>Config: ChaiBlockConfig = {
  type: "<BlockType>",
  label: "<Block Label>",
  group: "<group>",
  description: "<One sentence the editor and AI read: what the block is for.>",
  icon: LayoutTemplate, // a component, not <LayoutTemplate />; omit when there is no <iconPkg>
  canAcceptBlock: () => false,
  maxDepth: 0,
  props: registerChaiBlockProps({
    properties: {
      ...groupProps({
        label: "Content",
        properties: {
          tagline: { type: "string", title: "Tagline", default: content.tagline },
          heading: {
            type: "string",
            title: "Heading",
            default: content.heading,
            ui: { "ui:widget": "richtext" },
          },
          items: {
            type: "array",
            title: "Items",
            default: content.items,
            items: {
              type: "object",
              properties: {
                title: { type: "string", title: "Title", default: "" },
                text: { type: "string", title: "Text", default: "" },
              },
            },
            ui: { items: { text: { "ui:widget": "textarea" } } },
          },
        },
      }),
      ...groupProps({
        label: "Button",
        properties: {
          ctaText: { type: "string", title: "Label", default: content.ctaText },
          ctaLink: {
            type: "object",
            title: "Link",
            properties: { type: { type: "string" }, href: { type: "string" }, target: { type: "string" } },
            default: content.ctaLink,
            ui: { "ui:field": "link" },
          },
        },
      }),
      // Style props: one per styleable element, never grouped, always last.
      styles: stylesProp(style.styles),
      innerStyles: stylesProp(style.innerStyles),
      taglineStyles: stylesProp(style.taglineStyles),
      headingStyles: stylesProp(style.headingStyles),
      itemStyles: stylesProp(style.itemStyles),
      ctaStyles: stylesProp(style.ctaStyles),
    },
  }),
  i18nProps: ["tagline", "heading", "items", "ctaText"],
  aiProps: ["tagline", "heading", "items", "ctaText"],
  variants: {
    muted: { description: "Muted background", props: <BLOCK>_STYLES.muted },
  },
};
```

Apply the Step 1 answers:
- `Blocks tab, top level only`: keep `maxDepth: 0`.
- `Blocks tab, anywhere`: remove `maxDepth`.
- `Library tab with a preview image`: add `showInLibrary: true`, `preview: <BLOCK>_PREVIEWS.default`, and `preview: <BLOCK>_PREVIEWS.<variant>` inside each variant.
- `Container that holds other blocks`: replace `canAcceptBlock: () => false` with `canAcceptBlock: () => true` (or an allow-list `(type) => type === "Card"`), and render `children` in Step 5.

Schema rules:
- Always `registerChaiBlockProps({ properties })`. Never a hand-built `{ schema, uiSchema }`.
- Every prop has `type`, `title` and `default`.
- Group every visible setting with `groupProps({ label, properties })`, in the order the editor reads them. A block with one setting may stay flat.
- Widgets: `"ui:widget"`: `richtext`, `textarea`, `image` (add `"ui:allowEmpty": true` when optional), `video`, `icon`, `code`, `hidden`. Fields: `"ui:field": "link"`.
- Select: `enum` + `enumNames`.
- `ui` is read from top-level props only. For a field inside an object or array, set it on the parent: `ui: { items: { text: { "ui:widget": "textarea" } } }`.
- Style prop keys end in `Styles` (the root is `styles`) and are identical in constants, config, component and every variant.
- Reserved names throw: `_type`, `_id`, `_parent`, `_bindings`, `_name`, `_variant`, `$loading`, `blockProps`, `inBuilder`, `lang`, `draft`, `pageProps`, `pageData`, `children`.
- Leave `category` unset. Only `"core"` (the default) is listed in the Blocks tab.
- A variant with only style changes is `{ props }`. A variant with different markup is `{ component: dynamic(() => import("./<variant>")) }`, never a static import.

## STEP 5 — Write component

Create `<blocksDir>/<block-name>/component.tsx`. Server component: no directive.

```tsx
import type { ChaiBlockComponentProps, ChaiStyles } from "<pkg>/types";
import { useInnerHtml } from "<pkg>/web-blocks";

type Item = { title: string; text: string };
type Link = { type: string; href: string; target: string };

export type <BlockType>Props = {
  tagline: string;
  heading: string;
  items: Item[];
  ctaText: string;
  ctaLink: Link;
  styles: ChaiStyles;
  innerStyles: ChaiStyles;
  taglineStyles: ChaiStyles;
  headingStyles: ChaiStyles;
  itemStyles: ChaiStyles;
  ctaStyles: ChaiStyles;
};

const <BlockType> = (props: ChaiBlockComponentProps<<BlockType>Props>) => {
  const { blockProps, tagline, heading, items, ctaText, ctaLink } = props;
  const { styles, innerStyles, taglineStyles, headingStyles, itemStyles, ctaStyles } = props;
  const headingHtml = useInnerHtml(heading);

  return (
    <section {...blockProps} {...styles}>
      <div {...innerStyles}>
        {tagline && <p {...taglineStyles}>{tagline}</p>}
        <h2 {...headingStyles} dangerouslySetInnerHTML={headingHtml} />
        {items?.map((item) => (
          <div key={`${item.title}-${item.text}`} {...itemStyles}>
            <h3>{item.title}</h3>
            <p>{item.text}</p>
          </div>
        ))}
        {ctaText && (
          <a href={ctaLink?.href || "#"} target={ctaLink?.target} {...ctaStyles}>
            {ctaText}
          </a>
        )}
      </div>
    </section>
  );
};

export default <BlockType>;
```

Component rules:
- `{...blockProps}` on the root element only. It carries `data-block-id`. Without it the block can't be selected on the canvas.
- Spread each style prop on its own element. Never read `styles.className` alone or build `className` by hand: `ChaiStyles` also carries attributes (`id`, `data-*`, `aria-*`) set in the editor, and they get dropped.
- Classes the markup always needs (focus rings, `sr-only`, state classes) go through `addForcedClasses`, then spread the result:
  `<input {...addForcedClasses(inputStyles, "focus-visible:outline-none")} />`
- Two style props on one element (a base look plus an active look) go through `mergeChaiStyles`:
  `<button {...mergeChaiStyles(tabStyles, isActive && activeTabStyles)} />`
- Import them with the hook: `import { addForcedClasses, mergeChaiStyles, useInnerHtml } from "<pkg>/web-blocks";`. Import only what the block uses.
- Never spread the whole `props` object onto a DOM element.
- Every `richtext` prop renders through `useInnerHtml(value)` + `dangerouslySetInnerHTML`, as above. Never an inline `{ __html }` object.
- Hide optional parts when empty (`{tagline && …}`).
- List keys come from content, never the index.
- `inBuilder` is `true` only on the editor canvas. Use it for editor-only hints, e.g. an empty-state message.
- A container renders `{children}`. When empty in the editor, render a placeholder with height so blocks can be dropped in: `{children ?? (inBuilder ? <div className="min-h-20" /> : null)}`.

If Q3 was `Yes — add a client part`: create `<blocksDir>/<block-name>/<block-name>-client.tsx` with `"use client"` at the top. It exports the interactive component only. `component.tsx` stays a server component, imports it and passes plain data and style props down. Never move `config.ts` content into the client file.

## STEP 6 — Data provider
- Q4 was `Editor fields only`: skip this step.
- Q4 was `Server data`: add the provider to the `blockDataProviders` object in `src/chaibuilder.config.ts` (create the key inside `buildChaiBuilderConfig({ … })` if it is missing), keyed by the exact `type`:

```ts
blockDataProviders: {
  <BlockType>: async ({ block, lang, draft, inBuilder, pageProps }) => {
    try {
      const items = await fetch<Items>(block, lang);
      return { items, $cacheTags: [`<block-name>-${process.env.CHAIBUILDER_APP_KEY}`] };
    } catch (error) {
      console.error("[<BlockType>] data provider failed", error);
      return { items: [] };
    }
  },
},
```

Then:
- In `config.ts`, add `dataProviderMode: "live"` and `dataProviderDependencies: ["<props that change the query>"]`, so the editor calls the provider too.
- In `component.tsx`, type each returned key as an optional prop (`items?: Item[]`), and render a loading state while `props.$loading` is `true`.
- The provider never throws. It returns the empty shape on error, because a thrown error fails the whole page.
- Provider results are top-level props. They are never in `pageData`.
- Never put `dataProvider` on the block config: it ships to the browser.

## STEP 7 — Register block
Edit `<blocksDir>/index.ts`. Add the config import with the other imports:
```ts
import { <BlockType>Config } from "./<block-name>/config";
```
Add the component with the other dynamic imports:
```ts
const <BlockType>Block = dynamic(() => import("./<block-name>/component"));
```
Add the registration:
- `<registerFn>` exists: add `registerChaiBlock(<BlockType>Block, <BlockType>Config);` as the last line inside it.
- No `<registerFn>`: add the same line at the top level, after `loadWebBlocks()`.

Always use `next/dynamic` for the component. Nothing else needs to change: the editor and the page route already call this module.

## STEP 8 — Verify
Run each command. All must pass:
```
pnpm exec tsc --noEmit
pnpm lint
pnpm generate:chaistyles
grep -nE '[a-z0-9:-]+-\[[^]" ]+\]' <blocksDir>/<block-name>/*.ts <blocksDir>/<block-name>/*.tsx
```
The grep must print nothing. If it prints a line, replace the arbitrary class with a scale value (RULE 7) and run it again. Use the project's package manager (`npm run`, `yarn`, `bun run`) when there is no `pnpm-lock.yaml` (and skip `generate:chaistyles` if `package.json` does not define it).

With the dev server running, open `<local-url><admin-route>/editor` (default `http://localhost:3000/admin/editor`), open any page and check:
- The block shows under its group in the Blocks tab (or the Library tab).
- Adding it renders the default content. Each settings group edits the right element.
- Each variant switches cleanly in the "Variant" dropdown.
- After publish, the page renders the block on the live URL.

## STEP 9 — Final output
Print this summary table and completion line (add a short `Warnings / Notes` section below if any check failed, skipped, or requires follow-up):

| Block | Details |
|---|---|
| Type | `<BlockType>` |
| Files | `<blocksDir>/<block-name>/` |
| Registered in | `<blocksDir>/index.ts` |
| Editor | `<local-url><admin-route>/editor` |

**Block created. Open the editor and add "<Block Label>" from the <group> group.**

---

## ERRORS (print one line, then stop)
- No blocks index: `No src/blocks/index.ts or blocks/index.ts found. Ensure the ChaiBuilder starter is initialized with a blocks index before adding custom blocks.`
- Type exists: `A block with type <BlockType> already exists. Pick another name or edit the existing block.`
- Blocks not wired: `The editor or the page route doesn't call <registerFn>. Import and call it in both before adding blocks.`
- Type check fails: `tsc found errors in <blocksDir>/<block-name>. Fix the reported lines and run Step 8 again.`
- Lint fails: `Lint failed. Fix the reported lines and run Step 8 again.`
- Block missing in editor: `Block not listed. Check it is registered in <blocksDir>/index.ts, has no hidden: true, has no category other than "core", and its pageTypes include this page.`
- Block empty on live site: `Block renders nothing live. Check the page route calls <registerFn> before rendering, and the block was published.`
