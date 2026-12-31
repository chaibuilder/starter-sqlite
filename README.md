# ChaiBuilder Starter

A self-hosted visual website builder for Next.js and Payload CMS — with a **built-in MCP server** so humans edit visually and AI agents design, edit, and publish pages with the same permissions.

## Getting started

Paste this prompt into your AI coding agent (Claude Code, Cursor, Codex, Antigravity, or any [Agent Skills](https://agentskills.io)-compatible agent):

```text
Create a ChaiBuilder NextJS project: chaibuilder.com/SKILL.md
```

Your agent asks for your project name, database (local SQLite, Turso, or PostgreSQL), media storage, and admin email — then scaffolds the project, configures `.env`, runs migrations, seeds your admin account and Home page, and starts the app at `http://localhost:3000/admin` with `/api/mcp` ready out of the box.

> Requires Node.js `^22.22.2 || ^24.15.0 || >=26` (24 LTS recommended) and pnpm 9+.

## Built-in MCP support (`/api/mcp`)

Every ChaiBuilder site ships with a [Model Context Protocol](https://modelcontextprotocol.io) server at `/api/mcp`, enabling **Claude Code, Cursor, Claude Desktop, VS Code, Codex, Antigravity**, and other Streamable HTTP MCP clients to manage your website in plain language.

### What AI agents can do over MCP

- **Pages & blocks:** create, read, edit, duplicate, translate, and publish/unpublish pages and blocks.
- **Design system & theme:** read and save your design system, audit and fix page designs, update design tokens, and publish site themes.
- **Media, SEO & redirects:** upload images, update page SEO metadata, and manage URL redirects.
- **Revisions & drafts:** compare and restore page revisions — edits land as drafts with live preview links before going live.
- **Permission-scoped & reversible:** authenticated per user via API key (browser cookies are stripped), enforcing that user's exact ChaiBuilder role (`admin`, `editor`, or `designer`).

### Connect your AI client

1. Open your user in `/admin` and enable **Enable API Key**.
2. Ask your agent to configure your client using `@chaibuilder/skills`:

```text
Connect my AI client to this ChaiBuilder site's /api/mcp endpoint.
```

Once connected, prompt your MCP client directly against your live or local site:

- `Create a /pricing page using our design system with three tiers and an FAQ section.`
- `Audit the Home page against our design system and fix any layout or token issues.`
- `Update the SEO title and description for /about and upload the new hero image.`
- `Compare the latest draft of /pricing with the previous revision, then publish it.`

Full MCP guide: [chaibuilder.com/docs/ai/mcp-setup](https://www.chaibuilder.com/docs/ai/mcp-setup).

## Agent Skills (`@chaibuilder/skills`)

All project setup and maintenance workflows live in [`@chaibuilder/skills`](https://www.npmjs.com/package/@chaibuilder/skills).

To add them to an existing project, prompt your agent:

```text
Install the @chaibuilder/skills agent skills in this project.
```

Then ask for any task in plain language — your agent loads the matching guide automatically:

| Workflow | Example prompt | Skill guide |
| --- | --- | --- |
| **Connect an AI client (MCP)** | `Connect my AI client to this site's /api/mcp endpoint` | `connect-mcp` |
| **Deploy to Vercel** | `Deploy this ChaiBuilder project to Vercel with Turso` | `deploy-vercel` |
| **Deploy to Cloudflare Workers** | `Deploy this ChaiBuilder project to Cloudflare Workers` | `deploy-cloudflare` |
| **Configure media storage** | `Configure Cloudflare R2, Amazon S3, or Supabase storage for media uploads` | `configure-storage-bucket` |
| **Create a custom block** | `Create a custom ChaiBuilder pricing table block` | `create-custom-block` |
| **Add languages** | `Enable multilingual support with French and Spanish locales` | `add-multilingual` |
| **Toggle editor features** | `Enable dark mode and configure ChaiBuilder editor plugins` | `toggle-builder-flags` |
| **Upgrade ChaiBuilder** | `Upgrade chaipro to the latest version and verify the build` | `upgrade-chaipro` |

For Payload CMS collections, fields, hooks, access control, or database migrations, this starter also includes the Payload skill at [`.agents/skills/payload`](./.agents/skills/payload/SKILL.md) — just prompt your agent with what you need.

## Environment variables

Your agent (via [chaibuilder.com/SKILL.md](https://chaibuilder.com/SKILL.md) and `@chaibuilder/skills`) manages these automatically. See [`.env.example`](./.env.example) for the full list.

| Variable | Required | What it is |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Local SQLite file or hosted `libsql://` URL. |
| `DATABASE_AUTH_TOKEN` | Hosted DBs | Auth token for your hosted database. |
| `PAYLOAD_SECRET` | Yes | Signs login sessions (generated automatically during setup). |
| `CHAIBUILDER_APP_KEY` | Yes | Canonical UUID identifying your site in the database. |
| `NEXT_PUBLIC_SERVER_URL` | Recommended | Your site's public URL, used for sitemaps and share links. |
| `BUCKET_NAME`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Recommended | S3-compatible object storage for uploads (required on serverless hosts). Add `S3_ENDPOINT` for Cloudflare R2 or Supabase. |
| `AI_GATEWAY_API_KEY` | Optional | Enables AI-assisted editing via the Vercel AI Gateway. |
| `OPENROUTER_API_KEY` | Optional | Enables AI-assisted editing via [OpenRouter](https://openrouter.ai) (use this or `AI_GATEWAY_API_KEY`). |
| `PAYLOAD_ADMIN_ROUTE` | Optional | Serves the admin panel from a custom path. |

## Documentation

- **Docs:** [chaibuilder.com/docs](https://chaibuilder.com/docs)
- **MCP setup:** [chaibuilder.com/docs/ai/mcp-setup](https://www.chaibuilder.com/docs/ai/mcp-setup)
- **Scaffold skill:** [chaibuilder.com/SKILL.md](https://chaibuilder.com/SKILL.md)
- **Agent skills:** [`@chaibuilder/skills`](https://www.npmjs.com/package/@chaibuilder/skills)
