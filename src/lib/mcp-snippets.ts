export interface McpSnippet {
  label: string;
  file: string;
  code: string;
  note: string;
}

/** Connection snippets for the hosted Streamable-HTTP MCP endpoint, per client. */
export function buildHttpSnippets(mcpUrl: string, token: string): Record<string, McpSnippet> {
  const t = token || "<YOUR_AGENT_TOKEN>";
  return {
    claude: {
      label: "Claude Code",
      file: "one command",
      code: `claude mcp add --transport http superior ${mcpUrl} \\\n  --header "Authorization: Bearer ${t}"`,
      note: "Adds Superior's hosted MCP server (Streamable HTTP) at user scope — no local files or background process needed. Verify with `claude mcp list`, then ask: “Use Superior to get project context before we start.”",
    },
    codex: {
      label: "Codex CLI",
      file: "~/.codex/config.toml",
      code: `[mcp_servers.superior]\nurl = "${mcpUrl}"\nhttp_headers = { Authorization = "Bearer ${t}" }\nstartup_timeout_sec = 20\ntool_timeout_sec = 180`,
      note: "Codex reads TOML under [mcp_servers.<name>] — a Claude-style mcpServers JSON block is silently ignored (that was error E-103).",
    },
    opencode: {
      label: "OpenCode",
      file: "opencode.json",
      code: JSON.stringify(
        {
          $schema: "https://opencode.ai/config.json",
          mcp: {
            superior: {
              type: "remote",
              url: mcpUrl,
              headers: { Authorization: `Bearer ${t}` },
              enabled: true,
            },
          },
        },
        null,
        2
      ),
      note: "Merge into your OpenCode config and restart OpenCode. The Authorization header scopes the agent to this one project.",
    },
    generic: {
      label: "Any MCP client",
      file: "mcp.json",
      code: JSON.stringify(
        {
          mcpServers: {
            superior: {
              type: "http",
              url: mcpUrl,
              headers: { Authorization: `Bearer ${t}` },
            },
          },
        },
        null,
        2
      ),
      note: "Streamable HTTP transport with Bearer auth. One token is bound to exactly one project and can be revoked at any time.",
    },
  };
}
