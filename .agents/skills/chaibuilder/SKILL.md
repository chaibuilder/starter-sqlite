---
name: chaibuilder
description: ChaiBuilder starter-sqlite workflow guidance for deploying to Vercel or Cloudflare Workers, configuring S3/R2/Supabase media storage, connecting AI clients to /api/mcp, creating custom React Server Component blocks, enabling multilingual localization, toggling editor flags and plugins, and upgrading chaipro. Use when asked to deploy, configure storage, connect MCP, create custom blocks, add languages, toggle builder flags, or upgrade chaipro in a ChaiBuilder project.
---

# ChaiBuilder Starter

This repository is a self-hosted ChaiBuilder starter built with Next.js, Payload CMS, and SQLite/libSQL.
Use this file to select the correct workflow guide before you edit files, run migrations, or deploy resources.

## Route the Request to the Right Guide

Do not read all reference files upfront. Read only the reference file that matches the user task. A multi-step request can need more than one reference file.

| User task | Read |
| --- | --- |
| Deploy `starter-sqlite` to Vercel with Turso/libSQL migrations and seeding | [references/deploy-vercel.md](references/deploy-vercel.md) |
| Adapt and deploy `starter-sqlite` to Cloudflare Workers with `vinext` and `cf` | [references/deploy-cloudflare.md](references/deploy-cloudflare.md) |
| Configure Cloudflare R2, Amazon S3, Supabase Storage, or custom S3-compatible media uploads | [references/configure-storage-bucket.md](references/configure-storage-bucket.md) |
| Connect Claude Code, Cursor, Claude Desktop, VS Code, Codex, or Antigravity to `/api/mcp` | [references/connect-mcp.md](references/connect-mcp.md) |
| Create and register a custom React Server Component ChaiBuilder block | [references/create-custom-block.md](references/create-custom-block.md) |
| Enable multilingual locales across Payload, `multilingualPlugin`, `apps`, and frontend routes | [references/add-multilingual.md](references/add-multilingual.md) |
| Toggle ChaiBuilder core `features` flags, feature plugins, or experimental browser flags | [references/toggle-builder-flags.md](references/toggle-builder-flags.md) |
| Upgrade `chaipro`, check peer and SQLite schema diffs, and verify build and tests | [references/upgrade-chaipro.md](references/upgrade-chaipro.md) |

## Core Project Invariants

- Always write `ChaiBuilder` or `CHAIBUILDER`. Do not separate the two words with a space or underscore.
- For Payload CMS collections, fields, hooks, access control, or query details, read `.agents/skills/payload/SKILL.md`.
- Keep secrets, API keys, and database tokens out of committed files. Put them in `.env` or the host environment settings.
- Do not rely on `PAYLOAD_DB_PUSH` in production. Apply migrations with `pnpm payload migrate`.
- Check for an existing dev server before you start a new one. Stop any temporary server after verification.
- Ask the user for confirmation before you create cloud resources, run deploys, or change remote databases.

## Useful Commands

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Start the local development server |
| `pnpm build` | Build the production bundle |
| `pnpm payload migrate` | Apply pending database migrations |
| `pnpm test:int` | Run integration tests |
| `pnpm test:e2e` | Run end-to-end tests |
