# Connect an AI Client to ChaiBuilder MCP

You are connecting an AI client to this ChaiBuilder site's MCP endpoint (`/api/mcp`), at the user's request.

## CONTEXT (why the steps look the way they do)
- The MCP endpoint lives at `src/app/(builder)/api/mcp/route.ts` and uses `createChaiMcpRouteHandlers` from `chaipro/mcp`.
- The transport is stateless Streamable HTTP (`POST /api/mcp`). `GET` and `DELETE` return `405 Method Not Allowed` by design.
- `src/chaibuilder.config.ts` registers `mcpPlugin` from `chaipro/plugins/mcp/server`. Without `mcpPlugin`, `/api/mcp` authenticates requests but returns zero tools.
- In this starter, `mcpPlugin` sets `previewUrl` to `${baseUrl}/next/preview?path=${encodeURIComponent(slug)}` and sets `designSystem: true`.
- `src/collections/Users.ts` sets `auth: { useAPIKey: true }`. This adds `enableAPIKey`, `apiKey`, and `apiKeyIndex` on the `users` collection.
- `toChaiMcpIncomingRequest` strips cookies. Every MCP request must send `Authorization: Bearer <key>` so a browser admin session cannot drive tool calls.
- Per-app roles live in `app_users` for `CHAIBUILDER_APP_KEY`, not on Payload `users.role`. `users.role` is only `super_admin` or `none`.
- `mcpPlugin` grants `mcp:use` to `editor` and `designer`. `admin`, `owner`, and `superadmin` have `*`. `viewer` does not have `mcp:use` or write permissions.
- `src/app/(builder)/api/mcp/route.ts` does not pass `connectPermission: 'mcp:use'` by default. Per-tool permission checks still run on every call. Add `connectPermission: 'mcp:use'` if you want to block callers without `mcp:use` before tool listing.
- The ChaiBuilder MCP server does not use OAuth. A client that supports only OAuth cannot connect.
- `/api/mcp` exposes ChaiBuilder page, block, design-system, SEO, theme, revision, translation, `upload_image`, and redirect tools. It does not expose Payload CMS collection CRUD tools (such as Blog).

## RULES
1. Run the steps below in order, exactly as written.
2. Show live step progress as each step starts and finishes: use the host agent's native step-progress tool (for example `update_steps` or `TodoWrite`) when available, and print the compact checklist plus one short status sentence at phase boundaries or when pausing for user input.
3. If a command fails, print the matching line from ERRORS and stop.
4. Never print .env contents (it holds secrets).
5. Never ask the user to paste an API key into chat. Never write a literal API key into a committed file.
6. Keep `CHAI_MCP_KEY` in the user's shell environment when a client supports environment-variable expansion.
7. Always use `Accept: application/json, text/event-stream` for direct HTTP checks against `/api/mcp`.
8. Never invent keys, secrets, or bypass user API key setup by writing temporary keys directly into SQLite or Payload unless the user explicitly asks for automated test setup.

## CHECKLIST
Symbols: ⬜ not started · ⏳ running · ✅ done. Update and reprint after each step:
```
⬜ Preflight (check MCP server setup)
⬜ Ask inputs
⬜ Check API key setup
⬜ Configure AI client
⬜ Verify connection
⬜ Final output
```

---

## STEP 1 — Preflight (Check MCP server setup)
Detect the package manager from the lockfile:
```
ls pnpm-lock.yaml package-lock.json yarn.lock bun.lock bun.lockb 2>/dev/null
```
Set `<pm>` to `pnpm`, `npm`, `yarn`, or `bun`. Use `pnpm` when `pnpm-lock.yaml` exists.

Detect `<local-url>` (from `.env` or `package.json`, default `http://localhost:3000`) and `<admin-route>` (`PAYLOAD_ADMIN_ROUTE` in `.env`, default `/admin`) without printing secret values.

Verify the MCP route, plugin, and User API key config exist:
```
ls src/app/\(builder\)/api/mcp/route.ts src/chaibuilder.config.ts src/collections/Users.ts 2>/dev/null
```
- If any file is missing, print the matching "Route missing" error and stop.

Read the three files and check:
- `src/app/(builder)/api/mcp/route.ts` calls `createChaiMcpRouteHandlers` and exports `GET`, `POST`, and `DELETE`.
- `src/chaibuilder.config.ts` includes `mcpPlugin({ ... })` in `plugins`. If it is missing, print the "Plugin missing" error and stop.
- Note the `previewUrl` and `designSystem` options in `mcpPlugin`.
- `src/collections/Users.ts` has `useAPIKey: true` inside `auth`. If it is missing, print the "API keys disabled" error and stop.
- Note whether `src/app/(builder)/api/mcp/route.ts` sets `connectPermission`. Tell the user in Final output if it is not set.

## STEP 2 — Ask inputs (HARD STOP)
Give a 2–3 line summary of what Step 1 found (MCP route, `mcpPlugin` options, `useAPIKey` status, `connectPermission` status, `<local-url>`, `<admin-route>`).
Fill in any value the user already gave. Then ask only what is missing, in ONE structured prompt:

- Q1 header: `Site URL` — "Which site URL should the client connect to?" Options: `Local dev server — <local-url> (Recommended)`, `Deployed site (enter https://... URL)`
- Q2 header: `Client` — "Which AI client do you want to connect?" Options: `Claude Code (Recommended)`, `Cursor`, `Claude Desktop`, `VS Code`, `Codex`, `Antigravity`
- Q3 header: `Scope` — "Should the config apply only to you or to the team repo?" Options: `Personal — local or user scope (Recommended)`, `Project — committed file with env-var reference`

Normalize `<siteUrl>` with no trailing slash. Set `<endpoint>` to `<siteUrl>/api/mcp`.

**HARD STOP: End your turn and wait for the user's reply before running Step 3.**

## STEP 3 — Check API key setup (HARD STOP)
Tell the user how to get a Payload API key without pasting it into chat:

1. Open `<siteUrl><admin-route>/collections/users` (default `/admin/collections/users`).
2. Create or open a user account (a dedicated agent user is best so revision history is clear).
3. Set `App Role` to `admin`, `editor`, or `designer` (never `viewer` or `user`), so the user has `mcp:use` and content permissions for `CHAIBUILDER_APP_KEY`.
4. Check `Enable API Key` (`enableAPIKey`).
5. Save the user record, then copy the generated API key immediately (Payload shows it once).
6. If migrations have not run on this database, run `<pm> exec payload migrate` so the `enable_a_p_i_key`, `api_key`, `api_key_index`, and `ai_page_edits` columns/tables exist.

Offer two safe options:
- **Option A (Recommended):** Export the key in your shell without sharing it (`export CHAI_MCP_KEY="<your-api-key>"`) and reply `done`.
- **Option B:** Insert the key directly into a local-only client config file and reply `done`.

**HARD STOP: Wait until the user confirms `CHAI_MCP_KEY` is set (or placed in a local-only config).** Never generate an API key directly in SQLite or Payload unless the user explicitly asks for automated test setup.

## STEP 4 — Configure AI client
Write or print the exact configuration for the selected client. Replace `<endpoint>` with `<siteUrl>/api/mcp`. Never put a real key inside a committed file.

- **Claude Code (personal — local or user scope):**
  Run (default scope is `local`; add `--scope user` for every project):
  ```bash
  claude mcp add --transport http chaibuilder <endpoint> \
    --header "Authorization: Bearer $CHAI_MCP_KEY"
  ```
  Verify inside Claude Code with `/mcp`, or in the shell with `claude mcp list`.
- **Claude Code (project — `.mcp.json`):**
  Write `.mcp.json` at the repo root with an env-var reference (never run `claude mcp add --scope project` with an expanded key):
  ```json
  {
    "mcpServers": {
      "chaibuilder": {
        "type": "http",
        "url": "<endpoint>",
        "headers": {
          "Authorization": "Bearer ${CHAI_MCP_KEY}"
        }
      }
    }
  }
  ```
  Keep the variable name `CHAI_MCP_KEY`. Do not name it like a well-known credential (such as `ANTHROPIC_API_KEY`), because Claude Code leaves those names unexpanded.
- **Cursor (`.cursor/mcp.json` or `~/.cursor/mcp.json`):**
  Cursor takes no `type` field and expands env vars as `${env:NAME}`:
  ```json
  {
    "mcpServers": {
      "chaibuilder": {
        "url": "<endpoint>",
        "headers": {
          "Authorization": "Bearer ${env:CHAI_MCP_KEY}"
        }
      }
    }
  }
  ```
- **Claude Desktop:**
  Claude Desktop rejects `"type": "http"` in its config file and its Connectors screen uses OAuth only. Use `npx -y mcp-remote` (keep `-y` so `npx` does not block):
  - macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
  - Windows: `%APPDATA%\Claude\claude_desktop_config.json`
  - Linux: `~/.config/Claude/claude_desktop_config.json`
  ```json
  {
    "mcpServers": {
      "chaibuilder": {
        "command": "npx",
        "args": [
          "-y",
          "mcp-remote",
          "<endpoint>",
          "--header",
          "Authorization: Bearer <your-api-key>"
        ]
      }
    }
  }
  ```
  Tell the user to replace `<your-api-key>` locally and then quit and reopen Claude Desktop.
- **VS Code (Copilot agent mode — `.vscode/mcp.json`):**
  The top-level key is `servers` (not `mcpServers`). Use `inputs` so VS Code stores the key in secret storage:
  ```json
  {
    "inputs": [
      {
        "type": "promptString",
        "id": "chai-mcp-key",
        "description": "ChaiBuilder MCP API key",
        "password": true
      }
    ],
    "servers": {
      "chaibuilder": {
        "type": "http",
        "url": "<endpoint>",
        "headers": {
          "Authorization": "Bearer ${input:chai-mcp-key}"
        }
      }
    }
  }
  ```
  For non-interactive Copilot harness sessions, use `"Authorization": "Bearer ${env:CHAI_MCP_KEY}"` instead of `inputs`. If Copilot starts an OAuth flow, enable the server with `/mcp` in chat.
- **Codex (`~/.codex/config.toml` or trusted project `.codex/config.toml`):**
  ```toml
  [mcp_servers.chaibuilder]
  url = "<endpoint>"
  bearer_token_env_var = "CHAI_MCP_KEY"
  ```
  If you ran `codex mcp add chaibuilder --url <endpoint>`, add `bearer_token_env_var = "CHAI_MCP_KEY"` to the TOML table afterwards.
- **Antigravity (`~/.gemini/config/mcp_config.json`):**
  Antigravity's documented Streamable HTTP schema accepts `url` without a `headers` field. Use the `npx -y mcp-remote` stdio bridge to send `Authorization: Bearer`:
  ```json
  {
    "mcpServers": {
      "chaibuilder": {
        "command": "npx",
        "args": [
          "-y",
          "mcp-remote",
          "<endpoint>",
          "--header",
          "Authorization: Bearer <your-api-key>"
        ]
      }
    }
  }
  ```
  Tell the user to replace `<your-api-key>` locally and inspect the server under **Additional Options (...) > MCP Servers**.

## STEP 5 — Verify connection
If `<siteUrl>` is local, make sure the dev server is running (`<pm> dev`).

Check `initialize` (returns the server instructions for this key):
```bash
curl -sS -w "\nHTTP %{http_code}\n" -X POST <endpoint> \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "Authorization: Bearer $CHAI_MCP_KEY" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"curl","version":"0"}}}'
```

Check `tools/list` (confirms the exact tools visible to this key):
```bash
curl -sS -w "\nHTTP %{http_code}\n" -X POST <endpoint> \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "Authorization: Bearer $CHAI_MCP_KEY" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}'
```

Check the HTTP status and response:
- `HTTP 200` with `result.instructions` and a non-empty `result.tools` array: pass.
- `HTTP 200` with an empty `tools` array: print the "Plugin missing" error and stop.
- `HTTP 401` (or client starts OAuth): print the "Auth failed" error and stop.
- `HTTP 403`: print the "Forbidden" error and stop.
- `HTTP 405`: expected on `GET` or `DELETE` only; if seen on `POST`, print the "Method not allowed" error and stop.
- `HTTP 406`: print the "Accept header" error and stop.
- `HTTP 404`: print the "Route missing" error and stop.

## STEP 6 — Final output
Print this summary table and completion line (add a short `Warnings / Notes` section below if `connectPermission` is not set or if any check was skipped or failed):

| MCP Setup | Details |
|---|---|
| Endpoint | `<endpoint>` |
| Client | `<client>` |
| Config | `<configPathOrCommand>` |
| Tools | `<toolCount>` tools returned |
| Gate | `connectPermission` `<set/not set>` |

**MCP connected. Reload <client> and follow the server instructions before editing pages.**

---

## ERRORS (print one line, then stop)
- Route missing: `No /api/mcp route found at <endpoint>. Check src/app/(builder)/api/mcp/route.ts exists and the server is running.`
- Plugin missing: `No tools registered. Add mcpPlugin(...) from chaipro/plugins/mcp/server to plugins in src/chaibuilder.config.ts.`
- API keys disabled: `users auth does not enable API keys. Set useAPIKey: true inside auth in src/collections/Users.ts and run payload migrate.`
- Auth failed: `401 Unauthorized. Check Authorization: Bearer <key>, confirm CHAI_MCP_KEY expanded, confirm Enable API Key is saved, confirm active app_users membership for CHAIBUILDER_APP_KEY, and confirm payload migrate ran.`
- Forbidden: `403 Forbidden. Assign the user an app_users role with mcp:use (admin, editor, or designer) in <admin-route>/collections/users.`
- Method not allowed: `405 Method Not Allowed. Send POST to /api/mcp with Streamable HTTP (not SSE or GET).`
- Accept header: `406 Not Acceptable. Add header "Accept: application/json, text/event-stream" to the POST request.`
