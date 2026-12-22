# Agents

This project uses the Payload CMS skill at `.agents/skills/payload/`.
Start with `.agents/skills/payload/SKILL.md` for a quick reference, then see `.agents/skills/payload/reference/` for detailed docs.

This project is a collaboration of PaylodCMS and ChaiBuilder.
ChaiBuilder skills are at `pro/.agents/chaibuilder/SKILL.md`

Naming:
- Always use CHAIBUILDER or ChaiBuilder. never use with spaces or underscore to separate two words.

## Project Skills

Use these project skills under `.agents/skills/<slug>/SKILL.md` for common ChaiBuilder tasks:

| Skill | Path | Use when |
| --- | --- | --- |
| `connect-mcp` | `.agents/skills/connect-mcp/SKILL.md` | Connect Claude Code, Cursor, Claude Desktop, VS Code, Codex, or Antigravity to `/api/mcp` with a Payload API key. |
| `create-custom-block` | `.agents/skills/create-custom-block/SKILL.md` | Create and register a custom React Server Component ChaiBuilder block (with optional client island and data provider). |
| `deploy-vercel` | `.agents/skills/deploy-vercel/SKILL.md` | Deploy `starter-sqlite` to Vercel in one production deploy with remote libSQL migrations and seeding. |
| `deploy-cloudflare` | `.agents/skills/deploy-cloudflare/SKILL.md` | Adapt and deploy `starter-sqlite` to Cloudflare Workers using `vinext`, `@cloudflare/vite-plugin`, and the `cf` CLI. |
| `toggle-builder-flags` | `.agents/skills/toggle-builder-flags/SKILL.md` | Toggle ChaiBuilder core `features` flags, server/client feature plugins, and experimental browser flags. |
| `add-multilingual` | `.agents/skills/add-multilingual/SKILL.md` | Enable multilingual locales across Payload, `multilingualPlugin`, `apps`/`apps_online`, and frontend routes. |
| `configure-storage-bucket` | `.agents/skills/configure-storage-bucket/SKILL.md` | Configure Cloudflare R2, Amazon S3, Supabase Storage, or custom S3-compatible object storage for Media uploads. |
| `upgrade-chaipro` | `.agents/skills/upgrade-chaipro/SKILL.md` | Upgrade `chaipro`, update `pnpm-workspace.yaml`, check peer/schema diffs, regenerate artifacts, and verify build/tests. |