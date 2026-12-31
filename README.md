# ChaiBuilder Starter

A website builder you host yourself, built with Next.js and Payload CMS.

## Getting started

### 1. The CLI (recommended)

```bash
npx chaibuilder-app create
```

The CLI walks you through naming the site, creating your login, and connecting a
database, then scaffolds the project and writes a `.env` with everything filled
in. When it finishes:

```bash
pnpm install
pnpm dev
```

Sign in at `http://localhost:3000/admin` and start building.

### 2. Configuring by hand

Copy the example file and fill in your environment variables:

```bash
cp .env.example .env      # fill in DATABASE_URL, PAYLOAD_SECRET, CHAIBUILDER_APP_KEY
pnpm install
pnpm payload migrate
pnpm dev
```

Requires Node.js `^22.22.2 || ^24.15.0 || >=26` (24 LTS recommended) and pnpm 9+.

## Environment variables

The CLI generates these for you, or you can set them by hand. See
[`.env.example`](./.env.example) for the full list with comments.

| Variable                                                    | Required             | What it is                                                                                                                               |
| ----------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                              | Yes                  | Where content is stored. A local file, or a `libsql://` address for a hosted database.                                                   |
| `DATABASE_AUTH_TOKEN`                                       | For hosted databases | The token that grants access to it.                                                                                                      |
| `PAYLOAD_SECRET`                                            | Yes                  | Signs login sessions. Generate with `openssl rand -hex 32`.                                                                              |
| `CHAIBUILDER_APP_KEY`                                       | Yes                  | Identifies your site in the database.                                                                                                    |
| `NEXT_PUBLIC_SERVER_URL`                                    | Recommended          | Your site's public address, used in sitemaps and share links.                                                                            |
| `BUCKET_NAME`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Recommended          | Object storage for uploads. **Without these, uploaded images are lost on every deploy.** `S3_ENDPOINT` is also needed for Cloudflare R2. |
| `AI_GATEWAY_API_KEY`                                        | Optional             | Enables AI-assisted editing through the Vercel AI Gateway.                                                                               |
| `OPENROUTER_API_KEY`                                        | Optional             | Enables AI-assisted editing through [OpenRouter](https://openrouter.ai). Use this _or_ `AI_GATEWAY_API_KEY`.                             |
| `PAYLOAD_ADMIN_ROUTE`                                       | Optional             | Serves the admin panel from a custom path.                                                                                               |

## Media storage

Hosts like Vercel and Netlify do not keep files that your site writes to disk, so
uploads must go to object storage. Cloudflare R2 and Amazon S3 both work:

1. Create a bucket.
2. Create an API token for it with read and write access.
3. Add `BUCKET_NAME`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` (plus
   `S3_ENDPOINT` for R2) to your environment variables and redeploy.

## Database migrations

Database tables are created from the migrations in `src/migrations`. They are
deliberately **not** applied automatically on every production start: against a
database whose tables came from `PAYLOAD_DB_PUSH`, Payload asks an interactive
"data loss will occur" question that a build or a serverless boot cannot answer.
Apply migrations explicitly:

```bash
pnpm payload migrate           # apply pending migrations
pnpm payload migrate:create    # create one after changing a collection
```

## Useful commands

| Command         | What it does                 |
| --------------- | ---------------------------- |
| `pnpm dev`      | Start the development server |
| `pnpm build`    | Build for production         |
| `pnpm start`    | Run the production build     |
| `pnpm test:int` | Run integration tests        |
| `pnpm test:e2e` | Run end-to-end tests         |

## AI agents (MCP)

This site exposes a [Model Context Protocol](https://modelcontextprotocol.io) endpoint at
`/api/mcp`, so an MCP-capable client (Claude, Cursor, VS Code, …) can edit your content with
plain-language commands. Point the client at `<your-site>/api/mcp` and authenticate with a
per-user API key: open your user in the admin panel, tick **Enable API Key**, and use the
generated key as the client's bearer token.

An agent acts with exactly the permissions of the key it uses — an unauthenticated request is
refused rather than falling back to a browser session, edits land as drafts until published, and
every change is versioned and reversible. See
[chaibuilder.com/docs/ai/mcp-setup](https://www.chaibuilder.com/docs/ai/mcp-setup) for the full
guide and ready-to-copy client configuration.

If the client reports `Dynamic Client Registration rejected (HTTP 404)`, the endpoint refused the
key with a 401 and the client fell back to OAuth, which this site does not offer. Check that the
`Authorization` header reaches the server as `Bearer <key>`, that **Enable API Key** is saved on
that user, and that the user is a member of this site (`CHAIBUILDER_APP_KEY`). A site set up
before the API-key migration also needs `pnpm payload migrate` run against its database. Each
refused request is logged on the server with the reason, prefixed `[mcp] Refused`.

## Documentation

Full documentation is at [chaibuilder.com/docs](https://chaibuilder.com/docs).
