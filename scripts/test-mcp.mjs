// Smoke test for the Superior MCP server: spawns mcp/server.mjs and calls a few tools.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import path from "node:path";

const serverPath = path.join(process.cwd(), "mcp", "server.mjs");
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [serverPath],
  env: {
    ...process.env,
    SUPERIOR_API_URL: process.env.SUPERIOR_API_URL || "http://localhost:3000",
    SUPERIOR_AGENT_NAME: "mcp-smoke-test",
  },
  stderr: "pipe",
});
transport.stderr?.on("data", (d) => process.stderr.write("[server] " + d));

const client = new Client({ name: "superior-smoke", version: "1.0.0" }, { capabilities: {}, timeout: 240_000 });
await client.connect(transport);
const tools = await client.listTools();
console.log("TOOLS:", tools.tools.map((t) => t.name).join(", "));

async function call(name, args) {
  console.log("\n===== CALL " + name + " " + JSON.stringify(args) + " =====");
  const started = Date.now();
  try {
    const r = await client.callTool({ name, arguments: args });
    const text = (r.content || []).map((c) => c.text || "").join("\n");
    console.log(text.slice(0, 2600));
    if (r.isError) console.log("(isError=true)");
  } catch (e) {
    console.log("CALL FAILED:", e.message);
  }
  console.log("(" + ((Date.now() - started) / 1000).toFixed(1) + "s)");
}

const which = process.argv[2] || "read";
if (which === "read") {
  await call("get_project_context", {});
  await call("search_errors", { query: "Known Failure Patterns page empty tags" });
} else if (which === "workflow") {
  // Simulate Agent A: confirm E-103, record the working attempt + verify the fix.
  await call("report_error", {
    title: "Codex ignores Superior MCP server added with Claude-style JSON config",
    message: "Superior tools never appeared in Codex CLI after adding an mcpServers JSON block. Codex reads TOML [mcp_servers.<name>] from ~/.codex/config.toml.",
    error_type: "ConfigError",
    agent: "Codex",
  });
  await call("add_debug_attempt", {
    error_id: "E-103",
    approach: "Use [mcp_servers.superior] in ~/.codex/config.toml with command + args + env and restart Codex",
    command: 'codex mcp list  # [mcp_servers.superior] command = "node" args = [".../mcp/server.mjs"]',
    outcome: "worked",
    notes: "Tools now listed; get_project_context and search_errors returned live project state from Superior.",
  });
  await call("verify_fix", {
    error_id: "E-103",
    root_cause: "Codex CLI reads MCP servers from TOML [mcp_servers.<name>] in ~/.codex/config.toml. A Claude-style mcpServers JSON block (or a [mcp.servers.x] table) is silently ignored, so no tools were discovered.",
    fix_summary: "Register Superior in ~/.codex/config.toml under [mcp_servers.superior] with command='node', args=[absolute path to mcp/server.mjs] and env SUPERIOR_API_URL / SUPERIOR_AGENT_NAME, then restart Codex.",
    fix_steps: "1) Append [mcp_servers.superior] to ~/.codex/config.toml\n2) Set startup_timeout_sec=20, tool_timeout_sec=120\n3) Restart Codex and verify with codex mcp list",
    verification: "shell-check",
    verification_evidence: "codex mcp list shows superior; a Codex session called get_project_context and received the live project briefing (tasks, open errors, decisions) from Superior.",
    confidence: 94,
  });
} else if (which === "recall") {
  // Simulate Agent B (different agent) recalling after Agent A verified the fix.
  await call("search_errors", { query: "E-104 empty page tag" });
  await call("recall_memory", { query: "How do we fix a Hindsight page that rebuilds with empty content?" });
  await call("ask_brain", { query: "What is known about error E-104 and what fix was verified?" });
}

await client.close();
console.log("\nMCP smoke test done.");
process.exit(0);
