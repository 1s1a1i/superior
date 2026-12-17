# Connecting coding agents to Superior

Superior exposes one stdio MCP server (`mcp/server.mjs`) with 13 tools. Every agent talks to the same app on `http://localhost:3000` and therefore the same Hindsight bank (`superior`).

## Claude Code

```powershell
claude mcp add superior `
  -e SUPERIOR_API_URL=http://localhost:3000 `
  -e SUPERIOR_AGENT_NAME=claude-code `
  -- node C:/Users/VISHRUTH/supmcp/mcp/server.mjs
```

Check with `claude mcp list`. On Windows, if `node` is not on the MCP host's PATH, use the absolute `node.exe` path.

## Codex CLI

Append to `~/.codex/config.toml`:

```toml
[mcp_servers.superior]
command = "node"
args = ["C:/Users/VISHRUTH/supmcp/mcp/server.mjs"]
env = { SUPERIOR_API_URL = "http://localhost:3000", SUPERIOR_AGENT_NAME = "codex" }
startup_timeout_sec = 20
tool_timeout_sec = 180
```

> Codex reads TOML under `[mcp_servers.<name>]`. A Claude-style `mcpServers` JSON block or a `[mcp.servers.superior]` table is silently ignored (error case E-103).

## OpenCode

Add to `~/.config/opencode/opencode.json` (project or global). OpenCode v2 nests local MCP servers under `mcp.servers`; older v1 builds read `mcp.<name>` directly:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "superior": {
        "type": "local",
        "command": ["node", "C:/Users/VISHRUTH/supmcp/mcp/server.mjs"],
        "enabled": true,
        "environment": {
          "SUPERIOR_API_URL": "http://localhost:3000",
          "SUPERIOR_AGENT_NAME": "opencode"
        }
      }
    }
  }
}
```

## Tools

| Tool | Purpose |
|---|---|
| `get_project_context` | Session-start briefing: state of work, focus tasks, open errors, key decisions, Hindsight Project Brief. |
| `recall_memory` | Hindsight recall with optional tags (`type:error`, `type:decision`, `error:E-104`). |
| `ask_brain` | Hindsight reflect over all memory + Pages (can take 10–60s). |
| `remember` | Synchronous retain of a fact or convention. |
| `search_errors` | Search case files by symptom/fingerprint/id — returns dead ends first, then verified fixes. |
| `report_error` | Fingerprint + dedupe; known case returns its dead ends and verified fix immediately. |
| `add_debug_attempt` | Record `failed` (dead end), `partial`, or `worked` (provisional). |
| `verify_fix` | Resolve with evidence; sync-retained in Hindsight; refreshes failure Pages. |
| `create_task` / `update_task` | Manage the work board. |
| `add_feature` | Create or update a feature and its progress. |
| `add_decision` | Record an ADR (synchronously retained). |
| `log_progress` | Append to the activity timeline and memory stream. |

## Troubleshooting

- **Tools missing** — run `node scripts/test-mcp.mjs read` to verify the server itself; then check the agent's MCP config syntax (see E-103).
- **`Superior API unreachable`** — start the Next.js app (`npm run dev`) on port 3000 or set `SUPERIOR_API_URL`.
- **`ask_brain` times out** — Hindsight reflect uses the configured LLM; raise the client tool timeout (Codex: `tool_timeout_sec = 180`) and prefer `recall_memory` for fast lookups.
- **Recall returns empty right after a write** — async retain race, see E-101; read-after-write paths use synchronous retain.
