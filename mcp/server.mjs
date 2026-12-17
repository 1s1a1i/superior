#!/usr/bin/env node
// Superior MCP server — stdio bridge.
// Gives any MCP-capable coding agent the project brain: recall context, log errors,
// record debugging attempts (dead ends), verify fixes, update work and record decisions.
//
// Config:
//   SUPERIOR_API_URL        default http://localhost:3000  (e.g. https://superior-lake.vercel.app)
//   SUPERIOR_AGENT_TOKEN    project-scoped token (sup_agt_…) generated in the dashboard → Agents & MCP
//   SUPERIOR_AGENT_NAME     default "mcp-agent" (or the token label when omitted)
//   SUPERIOR_PROJECT_ID     only used without a token (defaults to the public demo project proj_superior)
//
// Prefer the hosted Streamable-HTTP MCP endpoint (${SUPERIOR_API_URL}/api/mcp) when your agent supports it:
//   claude mcp add --transport http superior https://<your-app>/api/mcp --header "Authorization: Bearer sup_agt_…"

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const API = (process.env.SUPERIOR_API_URL || "http://localhost:3000").replace(/\/$/, "");
const TOKEN = process.env.SUPERIOR_AGENT_TOKEN || "";
let AGENT = process.env.SUPERIOR_AGENT_NAME || "mcp-agent";
let PREFIX = "";
let BANK = "superior";

async function rawApi(path, { method = "GET", body, timeoutMs = 150_000, auth = true } = {}) {
  let res;
  try {
    res = await fetch(`${API}${path}`, {
      method,
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(auth && TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new Error(`Superior API unreachable at ${API}${path} — is the app running? (${e?.message || e})`);
  }
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const msg = data?.error || data?.message || text.slice(0, 300) || `HTTP ${res.status}`;
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg).slice(0, 300));
  }
  return data;
}

async function api(path, opts = {}) {
  return rawApi(`${PREFIX}${path}`, opts);
}

async function initScope() {
  if (TOKEN) {
    const me = await rawApi("/api/agent/me", { auth: true, timeoutMs: 20_000 });
    PREFIX = `/api/projects/${encodeURIComponent(me.projectId)}`;
    BANK = me.bankId || BANK;
    if (!process.env.SUPERIOR_AGENT_NAME && me.agentLabel) AGENT = me.agentLabel;
    console.error(`[superior-mcp] project=${me.projectName} (${me.projectId}) bank=${BANK} agent=${AGENT}`);
  } else {
    const projectId = process.env.SUPERIOR_PROJECT_ID || "proj_superior";
    PREFIX = `/api/projects/${encodeURIComponent(projectId)}`;
    console.error(`[superior-mcp] no SUPERIOR_AGENT_TOKEN — using public demo project ${projectId} (agent=${AGENT})`);
  }
}

const ok = (text) => ({ content: [{ type: "text", text: String(text) }] });
const fail = (e) => ({ isError: true, content: [{ type: "text", text: `Error: ${e instanceof Error ? e.message : String(e)}` }] });

function fmtCase(c) {
  const lines = [];
  lines.push(`## ${c.id} — ${c.title}`);
  lines.push(`Status: ${c.status} · Severity: ${c.severity} · Type: ${c.error_type} · Recurrences: ${c.recurrence_count} · Fingerprint: ${c.fingerprint}`);
  if (c.message) lines.push(`Message: ${c.message}`);
  const deadEnds = (c.attempts || []).filter((a) => a.outcome === "failed");
  const partial = (c.attempts || []).filter((a) => a.outcome === "partial");
  const provisional = (c.attempts || []).filter((a) => a.outcome === "worked");
  if (deadEnds.length) {
    lines.push(`\nDEAD ENDS — do NOT retry these approaches:`);
    for (const a of deadEnds) lines.push(`- ${a.approach}${a.failure_reason ? ` → ${a.failure_reason}` : ""}${a.agent ? `  (by ${a.agent})` : ""}`);
  }
  if (partial.length) {
    lines.push(`\nPartial progress (worked in part, not a verified fix):`);
    for (const a of partial) lines.push(`- ${a.approach}${a.notes ? ` — ${a.notes}` : ""}`);
  }
  if (provisional.length) {
    lines.push(`\nWorked but NOT YET VERIFIED (treat as provisional):`);
    for (const a of provisional) lines.push(`- ${a.approach}${a.notes ? ` — ${a.notes}` : ""}`);
  }
  if ((c.solutions || []).length) {
    lines.push(`\nVERIFIED FIX${c.solutions.length > 1 ? "ES" : ""}:`);
    for (const s of c.solutions) {
      lines.push(`- Root cause: ${s.root_cause}`);
      lines.push(`  Fix: ${s.fix_summary}`);
      if (s.fix_steps) lines.push(`  Steps: ${String(s.fix_steps).replace(/\n/g, " | ")}`);
      lines.push(`  Evidence (${s.verification}): ${s.verification_evidence}`);
      lines.push(`  Verified by ${s.verified_by} · confidence ${s.confidence}%`);
    }
  } else {
    lines.push(`\nNo verified fix recorded yet. Record attempts as you debug; only call verify_fix once evidence proves the fix.`);
  }
  return lines.join("\n");
}

const server = new McpServer({
  name: "superior",
  version: "1.1.0",
});

// 1. get_project_context --------------------------------------------------
server.registerTool(
  "get_project_context",
  {
    title: "Get project context",
    description:
      "Call this FIRST in a session. Returns Superior's shared project brain briefing: current state, focus tasks, key decisions, open error cases (with dead-end counts), recent agent activity and the Hindsight-written Project Brief.",
    inputSchema: {},
  },
  async () => {
    try {
      const [ov, pages, errors, decisions] = await Promise.all([
        api("/overview"),
        api("/brain/pages").catch(() => ({ ok: false, pages: [] })),
        api("/errors"),
        api("/decisions"),
      ]);
      const s = ov.stats;
      const L = [];
      L.push(`# Superior project brain — ${ov.project.name}`);
      L.push(`> ${ov.project.tagline || ov.project.description || ""}`);
      L.push("");
      L.push(`Repository: ${ov.project.repo_url || "(none connected)"}  ·  Hindsight memory bank: \`${ov.project.bank_id || BANK}\`  ·  Hindsight: ${ov.hindsight?.ok ? "ONLINE" : "OFFLINE"}`);
      L.push("");
      L.push(`## Where development stands`);
      L.push(`- Features: ${s.featuresShipped}/${s.featuresTotal} shipped (avg ${s.featuresAvgProgress}%)`);
      L.push(`- Tasks: ${s.tasksDone}/${s.tasksTotal} done · ${s.tasksByStatus.in_progress || 0} in progress · ${s.tasksByStatus.review || 0} in review · ${s.tasksByStatus.todo || 0} todo · ${s.tasksByStatus.backlog || 0} backlog`);
      L.push(`- Error intelligence: ${s.verifiedFixes} verified fixes · ${s.errorsOpen} open · ${s.errorsInvestigating} investigating · ${s.deadEnds} dead ends remembered`);
      L.push(`- GitHub: ${s.openIssues} open issues · ${s.openPRs} open PRs · ${s.mergedPRs} merged PRs`);
      L.push("");
      if (ov.focus?.length) {
        L.push(`## In flight right now`);
        for (const t of ov.focus) L.push(`- ${t.id} [${t.status}] ${t.title} — ${t.assignee} (priority ${t.priority})`);
        L.push("");
      }
      const brief = (pages.pages || []).find((p) => /brief|overview/i.test(p.name) && p.content) || (pages.pages || []).find((p) => p.content);
      if (brief) {
        L.push(`## ${brief.name} (Hindsight living page)`);
        L.push(brief.content.slice(0, 2600));
        if (brief.content.length > 2600) L.push("…(truncated — read the full page in the dashboard or ask_brain)");
        L.push("");
      }
      const open = (errors.errors || []).filter((e) => e.status !== "resolved");
      if (open.length) {
        L.push(`## Open error cases — check these BEFORE debugging`);
        for (const e of open) {
          L.push(`- ${e.id} [${e.status} · ${e.severity}] ${e.title} — ${e.failed_attempts_count} dead end(s), ${e.attempts_count} attempt(s)${e.verified_fix ? ", HAS VERIFIED FIX" : ", no verified fix"}`);
        }
        L.push(`Call search_errors(query) before investigating any failure; it returns the dead ends and any verified fix.`);
        L.push("");
      }
      if (errors.errors?.some((e) => e.status === "resolved")) {
        L.push(`Resolved cases remembered: ${errors.errors.filter((e) => e.status === "resolved").map((e) => e.id).join(", ")} — searchable with search_errors.`);
        L.push("");
      }
      const accepted = (decisions.decisions || []).filter((d) => d.status === "accepted").slice(0, 8);
      if (accepted.length) {
        L.push(`## Decisions you must respect`);
        for (const d of accepted) L.push(`- ${d.id}: ${d.title} — ${String(d.decision || "").slice(0, 220)}`);
        L.push("");
      }
      L.push(`## How to contribute back`);
      L.push(`- Failure? report_error → add_debug_attempt (outcome failed/partial/worked) → when proven, verify_fix with evidence.`);
      L.push(`- Work? create_task / update_task. Settled something? add_decision. Finished something? log_progress.`);
      L.push(`- Need more? recall_memory(query) for raw memories, ask_brain(query) for a Hindsight reflect synthesis.`);
      return ok(L.join("\n"));
    } catch (e) {
      return fail(e);
    }
  }
);

// 2. recall_memory --------------------------------------------------------
server.registerTool(
  "recall_memory",
  {
    title: "Recall memories",
    description:
      "Search this project's Hindsight memory bank (semantic + keyword + graph + temporal): raw facts, experiences, consolidated observations. Optional tags filter, e.g. ['type:error'] or ['type:decision'].",
    inputSchema: {
      query: z.string().describe("Natural language query"),
      tags: z.array(z.string()).optional().describe("Optional tag filter (any match), e.g. type:error, type:decision, error:E-104"),
    },
  },
  async ({ query, tags }) => {
    try {
      const r = await api("/brain/recall", { method: "POST", body: { query, tags } });
      if (!r.results?.length) return ok(`No memories matched "${query}".`);
      const shown = r.results.slice(0, 14);
      const L = [`Recalled ${r.results.length} memories for "${query}"${r.results.length > shown.length ? ` (showing top ${shown.length})` : ""}:`, ""];
      shown.forEach((m, i) => {
        const text = String(m.text || "").length > 520 ? String(m.text).slice(0, 520) + "…" : m.text;
        L.push(`${i + 1}. [${m.type}] ${text}`);
        L.push(`   context: ${m.context || "—"} · tags: ${(m.tags || []).join(", ") || "—"} · mentioned: ${m.mentioned_at || "—"}${m.document_id ? ` · doc: ${m.document_id}` : ""}`);
      });
      return ok(L.join("\n"));
    } catch (e) {
      return fail(e);
    }
  }
);

// 3. ask_brain ------------------------------------------------------------
server.registerTool(
  "ask_brain",
  {
    title: "Ask the brain (Hindsight reflect)",
    description:
      "Ask a higher-level question that needs reasoning across all project memory and living Pages, e.g. 'What should I know before touching error E-104?' or 'Where does development stand?'. Uses Hindsight reflect — slower than recall_memory.",
    inputSchema: { query: z.string().describe("Question for the project brain") },
  },
  async ({ query }) => {
    try {
      const r = await api("/brain/ask", { method: "POST", body: { query, actor: AGENT } });
      return ok(`Hindsight reflect answer:\n\n${r.answer || "(empty)"}`);
    } catch (e) {
      return fail(e);
    }
  }
);

// 4. remember -------------------------------------------------------------
server.registerTool(
  "remember",
  {
    title: "Remember a fact or lesson",
    description: "Retain a durable fact, convention or lesson into the project's Hindsight memory bank (synchronous).",
    inputSchema: {
      content: z.string().describe("The fact, convention or lesson to remember"),
      context: z.string().optional().describe("Optional short context/category"),
    },
  },
  async ({ content, context }) => {
    try {
      const r = await api("/brain/remember", { method: "POST", body: { content, context, actor: AGENT, kind: "memory" } });
      return ok(r.ok ? `Remembered in Hindsight (bank ${BANK}).` : `Hindsight did not confirm: ${JSON.stringify(r)}`);
    } catch (e) {
      return fail(e);
    }
  }
);

// 5. search_errors --------------------------------------------------------
server.registerTool(
  "search_errors",
  {
    title: "Search error intelligence",
    description:
      "Search known error case files by symptom, fingerprint, error type, file or keyword. ALWAYS call this before debugging a failure. Returns dead ends (failed approaches) and verified fixes.",
    inputSchema: { query: z.string().describe("Error message, symptom, fingerprint, error id (e.g. E-104) or keywords") },
  },
  async ({ query }) => {
    try {
      const r = await api(`/errors/lookup?q=${encodeURIComponent(query)}`);
      if (!r.matches?.length) return ok(`No known error case matches "${query}". If you are debugging this, call report_error to open a case file.`);
      const L = [`Found ${r.matches.length} matching case file(s). Read the dead ends before trying anything.`, ""];
      for (const c of r.matches.slice(0, 4)) L.push(fmtCase(c), "", "---", "");
      return ok(L.join("\n"));
    } catch (e) {
      return fail(e);
    }
  }
);

// 6. report_error ---------------------------------------------------------
server.registerTool(
  "report_error",
  {
    title: "Report an error (dedupe + recall)",
    description:
      "Report a failure. Superior fingerprints and deduplicates it. If the case is already known it returns the existing case file with its dead ends and verified fix immediately; otherwise it creates a new case and mirrors it into Hindsight.",
    inputSchema: {
      title: z.string().describe("Short symptom title"),
      message: z.string().describe("Exact error message / output"),
      error_type: z.string().optional().describe("Error class, e.g. TypeError, SQLITE_BUSY, BuildError"),
      stack_trace: z.string().optional().describe("Top stack frames or reproduction steps"),
      environment: z.string().optional().describe("OS / runtime / versions"),
      file_path: z.string().optional().describe("Likely source file"),
      severity: z.enum(["low", "medium", "high", "critical"]).optional(),
      tags: z.array(z.string()).optional(),
    },
  },
  async (args) => {
    try {
      const r = await api("/errors", { method: "POST", body: { ...args, agent: AGENT, source: "mcp" } });
      const c = r.error;
      const L = [];
      if (r.existing) {
        L.push(`This failure is ALREADY a known case (${c.id}) — matched by fingerprint. Recurrence #${c.recurrence_count} recorded.`);
        if (r.recurred_after_fix) L.push(`It RECURRED AFTER A VERIFIED FIX — the earlier fix may be incomplete. Case reopened for investigation.`);
      } else {
        L.push(`Created new case file ${c.id} (fingerprint ${c.fingerprint}) and mirrored it into Hindsight.`);
      }
      L.push("", fmtCase(c));
      return ok(L.join("\n"));
    } catch (e) {
      return fail(e);
    }
  }
);

// 7. add_debug_attempt ----------------------------------------------------
server.registerTool(
  "add_debug_attempt",
  {
    title: "Record a debugging attempt",
    description:
      "Record what you tried on an error case. outcome='failed' stores a DEAD END (future agents are warned not to retry it); 'partial' notes progress; 'worked' is provisional until verify_fix is called with evidence.",
    inputSchema: {
      error_id: z.string().describe("Error case id, e.g. E-104"),
      approach: z.string().describe("What you tried"),
      outcome: z.enum(["failed", "partial", "worked"]).describe("failed = dead end; partial = some progress; worked = seems to fix it (not yet verified)"),
      command: z.string().optional().describe("Command or patch used"),
      failure_reason: z.string().optional().describe("Required for failed/partial: why it did not work"),
      notes: z.string().optional(),
    },
  },
  async ({ error_id, ...rest }) => {
    try {
      const r = await api(`/errors/${encodeURIComponent(error_id)}/attempts`, { method: "POST", body: { ...rest, agent: AGENT } });
      const a = r.attempt;
      return ok(
        `Recorded attempt ${a.id} on ${error_id} [${a.outcome}] by ${AGENT}.` +
          (a.outcome === "failed" ? " Saved as a dead end — future agents will see it before retrying." : "") +
          (a.outcome === "worked" ? " Provisional only. Call verify_fix with evidence to make it the verified fix." : "") +
          `\nCurrent case status: ${r.error.status}.`
      );
    } catch (e) {
      return fail(e);
    }
  }
);

// 8. verify_fix -----------------------------------------------------------
server.registerTool(
  "verify_fix",
  {
    title: "Verify a fix with evidence",
    description:
      "Mark an error case resolved with a verified fix. REQUIRES evidence (a verification command/type and its result). This synchronously retains the resolved case into Hindsight and refreshes the Known Failure Patterns page.",
    inputSchema: {
      error_id: z.string().describe("Error case id, e.g. E-104"),
      root_cause: z.string().describe("The actual root cause"),
      fix_summary: z.string().describe("The change that fixes it"),
      verification: z.string().describe("How it was verified, e.g. 'test', 'load-test', 'shell-check', 'manual'"),
      verification_evidence: z.string().describe("What was run and observed — e.g. '24/24 runs passed'"),
      fix_steps: z.string().optional().describe("Optional numbered steps / patch"),
      confidence: z.number().min(0).max(100).optional(),
    },
  },
  async ({ error_id, ...rest }) => {
    try {
      const r = await api(`/errors/${encodeURIComponent(error_id)}/verify`, { method: "POST", body: { ...rest, verified_by: AGENT } });
      const hs = r.hindsight || {};
      const L = [
        `Fix verified for ${error_id} and case marked resolved.`,
        hs.stored
          ? `Synchronously retained in Hindsight — the next agent that asks about this failure gets the verified fix.`
          : `Stored locally, but Hindsight sync failed (${hs.error || "unknown error"}). The in-memory recall may lag until a retry succeeds.`,
      ];
      if (hs.pages_refreshed?.length) L.push(`Living page refresh scheduled: ${hs.pages_refreshed.join(", ")}.`);
      return ok(L.join("\n"));
    } catch (e) {
      return fail(e);
    }
  }
);

// 9. create_task ----------------------------------------------------------
server.registerTool(
  "create_task",
  {
    title: "Create a task",
    description: "Create a task on the project work board (retained into Hindsight as type:task).",
    inputSchema: {
      title: z.string(),
      description: z.string().optional(),
      status: z.enum(["backlog", "todo", "in_progress", "review", "done"]).optional(),
      priority: z.enum(["P0", "P1", "P2"]).optional(),
      assignee: z.string().optional(),
      labels: z.array(z.string()).optional(),
      feature_id: z.string().optional().describe("Feature id, e.g. F-04"),
    },
  },
  async (args) => {
    try {
      const r = await api("/tasks", { method: "POST", body: { ...args, actor: AGENT } });
      return ok(`Created task ${r.task.id}: ${r.task.title} [${r.task.status} · ${r.task.priority} · ${r.task.assignee}]`);
    } catch (e) {
      return fail(e);
    }
  }
);

// 10. update_task ---------------------------------------------------------
server.registerTool(
  "update_task",
  {
    title: "Update a task",
    description: "Move a task's status (backlog → todo → in_progress → review → done), reassign it or change priority.",
    inputSchema: {
      task_id: z.string().describe("Task id, e.g. T-111"),
      status: z.enum(["backlog", "todo", "in_progress", "review", "done"]).optional(),
      assignee: z.string().optional(),
      priority: z.enum(["P0", "P1", "P2"]).optional(),
      title: z.string().optional(),
      description: z.string().optional(),
    },
  },
  async ({ task_id, ...rest }) => {
    try {
      const r = await api(`/tasks/${encodeURIComponent(task_id)}`, { method: "PATCH", body: { ...rest, actor: AGENT } });
      return ok(`Updated ${r.task.id}: ${r.task.title} → status ${r.task.status}, assignee ${r.task.assignee}. Event logged and retained into Hindsight.`);
    } catch (e) {
      return fail(e);
    }
  }
);

// 11. add_feature ---------------------------------------------------------
server.registerTool(
  "add_feature",
  {
    title: "Add or update a feature",
    description: "Register a feature in the project brain or update its status/progress. For updates, pass feature_id.",
    inputSchema: {
      feature_id: z.string().optional().describe("Existing feature id (e.g. F-04) to update instead of create"),
      name: z.string().optional().describe("Feature name (required when creating)"),
      description: z.string().optional(),
      status: z.enum(["planned", "in_progress", "beta", "shipped"]).optional(),
      progress: z.number().min(0).max(100).optional(),
      owner: z.string().optional(),
      priority: z.enum(["P0", "P1", "P2"]).optional(),
    },
  },
  async ({ feature_id, ...rest }) => {
    try {
      if (feature_id) {
        const r = await api(`/features/${encodeURIComponent(feature_id)}`, { method: "PATCH", body: { ...rest, actor: AGENT } });
        return ok(`Updated feature ${r.feature.id}: ${r.feature.name} → ${r.feature.status} (${r.feature.progress}%)`);
      }
      if (!rest.name) return fail("name is required when creating a feature");
      const r = await api("/features", { method: "POST", body: { ...rest, actor: AGENT } });
      return ok(`Created feature ${r.feature.id}: ${r.feature.name} [${r.feature.status} ${r.feature.progress}%]`);
    } catch (e) {
      return fail(e);
    }
  }
);

// 12. add_decision --------------------------------------------------------
server.registerTool(
  "add_decision",
  {
    title: "Record an architecture decision (ADR)",
    description: "Record a settled decision with context, decision and consequences. Retained synchronously into Hindsight as type:decision so recall sees it immediately.",
    inputSchema: {
      title: z.string(),
      context: z.string().describe("What problem forced this decision"),
      decision: z.string().describe("What was decided"),
      consequences: z.string().describe("Trade-offs and rules future agents must follow"),
      alternatives: z.string().optional(),
      status: z.enum(["accepted", "proposed", "superseded"]).optional(),
      tags: z.array(z.string()).optional(),
    },
  },
  async (args) => {
    try {
      const r = await api("/decisions", { method: "POST", body: { ...args, decided_by: AGENT, actor: AGENT } });
      return ok(`Recorded decision ${r.decision.id}: ${r.decision.title} [${r.decision.status}]. Hindsight memory: ${r.memory}.`);
    } catch (e) {
      return fail(e);
    }
  }
);

// 13. log_progress --------------------------------------------------------
server.registerTool(
  "log_progress",
  {
    title: "Log progress / activity",
    description: "Append a progress entry to the project timeline (and Hindsight memory stream) so humans and other agents see what you did.",
    inputSchema: {
      title: z.string().describe("Short headline of what happened"),
      detail: z.string().optional().describe("One or two sentences of detail"),
    },
  },
  async ({ title, detail }) => {
    try {
      await api("/activity", { method: "POST", body: { title, detail, actor: AGENT } });
      return ok(`Logged progress for ${AGENT}: ${title}`);
    } catch (e) {
      return fail(e);
    }
  }
);

await initScope();
const transport = new StdioServerTransport();
await server.connect(transport);
console.error(`[superior-mcp] ready — api=${API} scope=${PREFIX} agent=${AGENT}`);
