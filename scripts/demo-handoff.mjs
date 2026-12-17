#!/usr/bin/env node
// Cross-agent handoff demo: Agent A (Claude Code) verifies a fix for E-104 through the Superior MCP
// server; Agent B (Codex) — a different MCP server process and agent identity — recalls the dead
// ends and the verified fix from Superior + Hindsight.
//
// Usage:
//   node scripts/demo-handoff.mjs            run the handoff
//   node scripts/demo-handoff.mjs --reset    reset E-104 to its open state (before re-running)

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const APP = (process.env.SUPERIOR_API_URL || "http://localhost:3000").replace(/\/$/, "");
const HS = (process.env.HINDSIGHT_URL || "http://localhost:8888").replace(/\/$/, "");
const BANK = process.env.HINDSIGHT_BANK_ID || "superior";
const SERVER = path.join(process.cwd(), "mcp", "server.mjs");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hr = (t = "") => console.log("\n" + "─".repeat(78) + (t ? `\n${t}\n` + "─".repeat(78) : ""));

async function connectAgent(agentName) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [SERVER],
    env: { ...process.env, SUPERIOR_API_URL: APP, SUPERIOR_AGENT_NAME: agentName },
    stderr: "pipe",
  });
  // Raise the client-side request timeout: Hindsight reflect/page work can take longer than the 60s default.
  const client = new Client({ name: `superior-demo-${agentName}`, version: "1.0.0" }, { capabilities: {}, timeout: 240_000 });
  await client.connect(transport);
  return client;
}

async function call(client, name, args = {}, showChars = 2200) {
  const started = Date.now();
  const r = await client.callTool({ name, arguments: args });
  const text = (r.content || []).map((c) => c.text || "").join("\n");
  console.log(`\n▶ ${name}(${Object.keys(args).length ? JSON.stringify(args).slice(0, 140) : ""})  [${((Date.now() - started) / 1000).toFixed(1)}s]`);
  console.log(text.length > showChars ? text.slice(0, showChars) + `\n… (${text.length - showChars} more chars)` : text);
  return text;
}

async function resetE104() {
  const db = new DatabaseSync(path.join(process.cwd(), "data", "superior.db"));
  db.exec("PRAGMA busy_timeout = 5000;");
  const seededAttempts = ["A-008", "A-009"];
  const attempts = db.prepare(`SELECT id FROM error_attempts WHERE error_id = 'E-104'`).all();
  for (const a of attempts) {
    if (!seededAttempts.includes(a.id)) db.prepare(`DELETE FROM error_attempts WHERE id = ?`).run(a.id);
  }
  db.prepare(`DELETE FROM error_solutions WHERE error_id = 'E-104'`).run();
  db.prepare(
    `UPDATE errors SET status = 'open', resolved_at = NULL, recurrence_count = 2, last_agent = 'Claude Code', last_seen_at = ? WHERE id = 'E-104'`
  ).run(new Date(Date.now() - 25 * 60_000).toISOString());
  db.prepare(`DELETE FROM memory_events WHERE ref_id = 'E-104' AND kind IN ('attempt', 'fix')`).run();
  db.prepare(`DELETE FROM events WHERE title LIKE '%E-104%' AND id > 17`).run();
  const err = db.prepare(`SELECT * FROM errors WHERE id = 'E-104'`).get();
  db.close();
  // Restore the open-case narrative in Hindsight (idempotent by document_id).
  const content = [
    `Error case E-104: ${err.title} [status: open, severity: high, recurrence: 2]`,
    `Signature: ${err.signature}`,
    `Message: ${err.message}`,
    `Environment: ${err.environment}`,
    `Stack / repro:\n${err.stack_trace}`,
    `Dead ends (failed attempts — agents must NOT retry these):`,
    `- Claude Code: Trigger refresh_mental_model again and wait longer → Not a timeout — every refresh finished 'completed' with empty content (ran twice, waited 90s each)`,
    `- Claude Code: Re-create the page with the same two tags and a broader source query → New page mm_failures_v2 still built from 0 memories — the tag scope is the filter, not the query`,
    `No verified fix yet.`,
  ].join("\n");
  try {
    await fetch(`${HS}/v1/default/banks/${BANK}/memories`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(process.env.HINDSIGHT_API_KEY ? { Authorization: `Bearer ${process.env.HINDSIGHT_API_KEY}` } : {}) },
      body: JSON.stringify({
        items: [
          {
            content,
            context: "error case E-104",
            tags: ["project:superior", "type:error", "status:open"],
            document_id: "error-E-104",
            metadata: { error_id: "E-104", kind: "error", status: "open" },
          },
        ],
        async: false,
      }),
    });
  } catch (e) {
    console.log("(warning: could not reset Hindsight document: " + e.message + ")");
  }
  console.log("E-104 reset to open state with 2 dead ends.");
}

async function main() {
  if (process.argv.includes("--reset")) {
    await resetE104();
    return;
  }

  hr("ACT 1 — Agent A: Claude Code picks up open error E-104");
  const claude = await connectAgent("Claude Code");
  const tools = await claude.listTools();
  console.log(`Claude Code connected to Superior MCP (${tools.tools.length} tools): ${tools.tools.map((t) => t.name).join(", ")}`);

  await call(claude, "get_project_context", {}, 1700);
  await call(
    claude,
    "report_error",
    {
      title: "Hindsight Page 'Known Failure Patterns' rebuilds with empty content after adding a second tag",
      message:
        "After tagging the page with both project:superior and type:error, refresh completes but the synthesized content is empty, even though 5 error memories exist in the bank.",
      error_type: "EmptyContent",
    },
    1500
  );

  // A new dead end found this time.
  await call(
    claude,
    "add_debug_attempt",
    {
      error_id: "E-104",
      approach: "Raise max_tokens on the mental model to 4096 and refresh again",
      command: "PATCH /v1/default/banks/superior/mental-models/page_failures {max_tokens: 4096} && POST .../refresh",
      outcome: "failed",
      failure_reason: "Content stayed empty — max_tokens limits output length, it does not widen the tag scope that selected zero memories",
    },
    900
  );

  // The real fix.
  await call(
    claude,
    "add_debug_attempt",
    {
      error_id: "E-104",
      approach: "Set trigger.tags_match='any' on the mental model and include world/experience/observation facts before refreshing",
      command: "PATCH /v1/default/banks/superior/mental-models/page_failures {\"trigger\":{\"tags_match\":\"any\"}} && POST .../refresh",
      outcome: "worked",
      notes: "Page rebuilt with 4.5k chars of synthesised failure patterns from all project:superior + type:error memories.",
    },
    900
  );
  await call(
    claude,
    "verify_fix",
    {
      error_id: "E-104",
      root_cause:
        "Multi-tag mental models default to tags_match=all_strict. A page tagged [project:superior, type:error] therefore only refreshes from knowledge carrying BOTH tags, while the page's refresh scope matched zero consolidated observations — so the refresh completed successfully with empty content.",
      fix_summary:
        "Set trigger.tags_match='any' on the page (and read world/experience/observation facts) before refreshing, so the page reflects every memory carrying any of its tags.",
      fix_steps:
        "1) PATCH /v1/default/banks/superior/mental-models/page_failures with trigger.tags_match='any'\n2) POST /v1/default/banks/superior/mental-models/page_failures/refresh\n3) Re-read the page: non-empty content, is_stale flips to false",
      verification: "shell-check",
      verification_evidence:
        "After PATCH + refresh, GET mental-models/page_failures returned 4510 chars (before the patch the same refresh completed with content=''). Reproduced twice.",
      confidence: 93,
    },
    1200
  );
  await claude.close();

  hr("ACT 2 — Agent B: a fresh Codex session, same project brain");
  const codex = await connectAgent("Codex");
  console.log("Codex connected to Superior MCP — new process, new agent identity, zero shared chat history.");

  const recall1 = await call(codex, "search_errors", { query: "Known Failure Patterns page empty after second tag" }, 2200);
  await sleep(400);
  await call(codex, "recall_memory", { query: "How was the empty Hindsight page caused and what is the verified fix?" }, 2000);
  await sleep(400);
  await call(codex, "get_project_context", {}, 1400);
  const recall2 = await call(codex, "search_errors", { query: "E-104" }, 2200);
  await codex.close();

  hr("RESULT");
  const hasDeadEnd = /DEAD ENDS/.test(recall1) && /Raise max_tokens/.test(recall1);
  const hasFix = /VERIFIED FIX/.test(recall2) && /tags_match/.test(recall2);
  console.log(`Codex saw the dead ends recorded by Claude Code: ${hasDeadEnd ? "YES ✅" : "NO ❌"}`);
  console.log(`Codex recalled the verified fix from Superior + Hindsight: ${hasFix ? "YES ✅" : "NO ❌"}`);
  console.log("\nOpen the dashboard → Error Intelligence → E-104 and Agents & MCP to see the live trail.");
  process.exit(hasDeadEnd && hasFix ? 0 : 1);
}

main().catch((e) => {
  console.error("demo failed:", e);
  process.exit(1);
});
