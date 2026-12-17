import { createClient, type Client } from "@libsql/client";
import fs from "node:fs";
import path from "node:path";

declare global {
  // eslint-disable-next-line no-var
  var __superiorClient: Client | undefined;
  // eslint-disable-next-line no-var
  var __superiorSchema: Promise<void> | undefined;
}

/**
 * Database target.
 * - Local dev / self-hosted: SQLite file at data/superior.db (libSQL file: URL), or SUPERIOR_DB_PATH.
 * - Serverless / production (Vercel, etc.): set TURSO_DATABASE_URL (+ TURSO_AUTH_TOKEN) and the exact same
 *   code talks to hosted Turso (libSQL over HTTPS) — no other code changes required.
 */
export function dbTarget(): { url: string; authToken?: string; local: boolean } {
  const tursoUrl = process.env.TURSO_DATABASE_URL;
  if (tursoUrl) {
    return { url: tursoUrl, authToken: process.env.TURSO_AUTH_TOKEN, local: false };
  }
  const filePath = path.resolve(process.env.SUPERIOR_DB_PATH || path.join(process.cwd(), "data", "superior.db"));
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  return { url: "file:" + filePath.replace(/\\/g, "/"), local: true };
}

export function getClient(): Client {
  if (!global.__superiorClient) {
    const t = dbTarget();
    global.__superiorClient = createClient({ url: t.url, authToken: t.authToken });
  }
  return global.__superiorClient;
}

const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, tagline TEXT, description TEXT,
    repo_url TEXT, github_repo TEXT, bank_id TEXT, mission TEXT, created_at TEXT NOT NULL,
    workspace_id TEXT, is_demo INTEGER DEFAULT 0, status TEXT DEFAULT 'ready', default_branch TEXT DEFAULT 'main', created_by TEXT
  );
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, email TEXT, name TEXT, avatar_url TEXT, created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS workspaces (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT, owner_id TEXT, is_demo INTEGER DEFAULT 0, created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS workspace_members (
    id INTEGER PRIMARY KEY AUTOINCREMENT, workspace_id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'member', created_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_members_unique ON workspace_members(workspace_id, user_id);
  CREATE TABLE IF NOT EXISTS agent_tokens (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL, workspace_id TEXT, label TEXT, agent TEXT, token_prefix TEXT,
    token_hash TEXT NOT NULL, created_by TEXT, last_used_at TEXT, revoked_at TEXT, created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_agent_tokens_project ON agent_tokens(project_id);
  CREATE INDEX IF NOT EXISTS idx_agent_tokens_hash ON agent_tokens(token_hash);
  CREATE TABLE IF NOT EXISTS components (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL, name TEXT NOT NULL, kind TEXT, description TEXT, tech TEXT,
    status TEXT, file_paths TEXT DEFAULT '[]', sort INTEGER DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS features (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL, name TEXT NOT NULL, description TEXT,
    status TEXT NOT NULL DEFAULT 'planned', progress INTEGER DEFAULT 0, owner TEXT, priority TEXT,
    component_id TEXT, updated_at TEXT
  );
  CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL, title TEXT NOT NULL, description TEXT,
    status TEXT NOT NULL DEFAULT 'backlog', priority TEXT DEFAULT 'P1', assignee TEXT,
    labels TEXT DEFAULT '[]', feature_id TEXT, created_at TEXT, updated_at TEXT
  );
  CREATE TABLE IF NOT EXISTS decisions (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL, title TEXT NOT NULL, status TEXT DEFAULT 'accepted',
    context TEXT, decision TEXT, consequences TEXT, alternatives TEXT, decided_by TEXT, decided_at TEXT, tags TEXT DEFAULT '[]'
  );
  CREATE TABLE IF NOT EXISTS errors (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL, title TEXT NOT NULL, fingerprint TEXT, signature TEXT,
    error_type TEXT, message TEXT, stack_trace TEXT, environment TEXT, severity TEXT DEFAULT 'medium',
    status TEXT DEFAULT 'open', recurrence_count INTEGER DEFAULT 1, first_seen_at TEXT, last_seen_at TEXT,
    resolved_at TEXT, related_task_id TEXT, file_path TEXT, tags TEXT DEFAULT '[]', source TEXT, last_agent TEXT
  );
  CREATE TABLE IF NOT EXISTS error_attempts (
    id TEXT PRIMARY KEY, error_id TEXT NOT NULL, agent TEXT, approach TEXT NOT NULL, command TEXT,
    outcome TEXT NOT NULL, failure_reason TEXT, notes TEXT, created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS error_solutions (
    id TEXT PRIMARY KEY, error_id TEXT NOT NULL, attempt_id TEXT, root_cause TEXT, fix_summary TEXT NOT NULL,
    fix_steps TEXT, verification TEXT, verification_evidence TEXT, verified_by TEXT, verified_at TEXT, confidence INTEGER DEFAULT 80
  );
  CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, project_id TEXT NOT NULL, kind TEXT NOT NULL, actor TEXT,
    title TEXT NOT NULL, detail TEXT, created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS github_items (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL, kind TEXT NOT NULL, number INTEGER NOT NULL, title TEXT NOT NULL,
    state TEXT NOT NULL, author TEXT, labels TEXT DEFAULT '[]', url TEXT, body TEXT, created_at TEXT, updated_at TEXT, linked_error_id TEXT
  );
  CREATE TABLE IF NOT EXISTS memory_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, project_id TEXT NOT NULL, kind TEXT NOT NULL, ref_id TEXT DEFAULT '',
    summary TEXT, status TEXT DEFAULT 'queued', operation_id TEXT DEFAULT '', tags TEXT DEFAULT '[]', created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY, value TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id);
  CREATE INDEX IF NOT EXISTS idx_errors_project ON errors(project_id);
  CREATE INDEX IF NOT EXISTS idx_attempts_error ON error_attempts(error_id);
  CREATE INDEX IF NOT EXISTS idx_solutions_error ON error_solutions(error_id);
  CREATE INDEX IF NOT EXISTS idx_events_project ON events(project_id);
`;

async function ensureSchema(): Promise<void> {
  if (!global.__superiorSchema) {
    global.__superiorSchema = (async () => {
      const client = getClient();
      for (const stmt of SCHEMA_SQL.split(";").map((s) => s.trim()).filter(Boolean)) {
        await client.execute(stmt);
      }
      if (dbTarget().local) {
        try {
          await client.execute("PRAGMA journal_mode = WAL");
          await client.execute("PRAGMA busy_timeout = 5000");
        } catch {
          /* pragmas are best-effort */
        }
      }
    })().catch((e) => {
      global.__superiorSchema = undefined;
      throw e;
    });
  }
  await global.__superiorSchema;
}

export type SqlArg = string | number | bigint | null | Uint8Array;

function normalizeArg(a: unknown): SqlArg {
  if (a === undefined) return null;
  if (typeof a === "boolean") return a ? 1 : 0;
  if (a instanceof Date) return a.toISOString();
  return a as SqlArg;
}

/** Run a SELECT and return plain row objects (bigint values normalised to JS numbers). */
export async function all<T = Record<string, unknown>>(sql: string, ...args: unknown[]): Promise<T[]> {
  await ensureSchema();
  const rs = await getClient().execute({ sql, args: args.map(normalizeArg) });
  return rs.rows.map((r) => {
    const raw = r as unknown as Record<string, unknown> & unknown[];
    const out: Record<string, unknown> = {};
    rs.columns.forEach((col, i) => {
      const v = raw[col] !== undefined ? raw[col] : raw[i];
      out[col] = typeof v === "bigint" ? Number(v) : v;
    });
    return out as T;
  });
}

export async function get<T = Record<string, unknown>>(sql: string, ...args: unknown[]): Promise<T | undefined> {
  const rows = await all<T>(sql, ...args);
  return rows[0];
}

export async function run(sql: string, ...args: unknown[]): Promise<void> {
  await ensureSchema();
  await getClient().execute({ sql, args: args.map(normalizeArg) });
}

/** Execute many statements atomically (libSQL batch runs them in one write transaction). */
export async function batch(stmts: { sql: string; args?: unknown[] }[]): Promise<void> {
  if (!stmts.length) return;
  await ensureSchema();
  await getClient().batch(
    stmts.map((s) => ({ sql: s.sql, args: (s.args || []).map(normalizeArg) })),
    "write"
  );
}

export const PROJECT_ID = "proj_superior";

export function parseJson<T>(v: unknown, fallback: T): T {
  if (typeof v !== "string" || !v) return fallback;
  try {
    return JSON.parse(v) as T;
  } catch {
    return fallback;
  }
}

export function nowIso() {
  return new Date().toISOString();
}

export function agoIso(ms: number) {
  return new Date(Date.now() - ms).toISOString();
}

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export async function nextId(prefix: string, table: string, idCol = "id", width = 3): Promise<string> {
  const rows = await all<{ id: string }>(`SELECT ${idCol} AS id FROM ${table}`);
  if (prefix === "E-") {
    // Error ids continue the seeded case series (E-101…E-105 → next is E-106+)
    let emax = 105;
    for (const r of rows) {
      const m = String(r.id).match(/^E-(\d+)$/);
      if (m) emax = Math.max(emax, parseInt(m[1], 10));
    }
    return `E-${emax + 1}`;
  }
  // Continue from the highest numeric suffix actually present (e.g. F-09 → F-10, D-006 → D-007, T-115 → T-116)
  let max = 0;
  for (const r of rows) {
    const m = String(r.id).match(/(\d+)$/);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `${prefix}${String(max + 1).padStart(width, "0")}`;
}

export async function addEvent(projectId: string, kind: string, actor: string, title: string, detail = "", at = nowIso()): Promise<void> {
  await run(
    `INSERT INTO events (project_id, kind, actor, title, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    projectId,
    kind,
    actor,
    title,
    detail,
    at
  );
}

export async function getProject(projectId: string = PROJECT_ID): Promise<import("./types").Project | null> {
  const row = await get<Record<string, unknown>>(`SELECT * FROM projects WHERE id = ?`, projectId);
  if (!row) return null;
  return row as unknown as import("./types").Project;
}

export async function getWorkspace(workspaceId: string): Promise<import("./types").Workspace | null> {
  const row = await get<Record<string, unknown>>(`SELECT * FROM workspaces WHERE id = ?`, workspaceId);
  return (row as unknown as import("./types").Workspace) || null;
}

/**
 * Seed (or reset) the public demo project. Scoped strictly to the demo project id, so running it on a
 * multi-tenant database never touches other users' workspaces or projects.
 */
export async function seedDatabase(force = false): Promise<{ seeded: boolean }> {
  const existing = await get<{ c: number }>(`SELECT COUNT(*) AS c FROM projects WHERE id = ?`, PROJECT_ID);
  if (Number(existing?.c || 0) > 0 && !force) return { seeded: false };

  // The seed body below uses synchronous-looking calls; this collector batches every statement
  // into one libSQL write transaction (works identically on local file DBs and remote Turso).
  const stmts: { sql: string; args?: unknown[] }[] = [];
  const db = {
    prepare: (sql: string) => ({
      run: (...args: unknown[]) => {
        stmts.push({ sql, args });
      },
    }),
    exec: (sql: string) => {
      for (const s of sql.split(";")) if (s.trim()) stmts.push({ sql: s.trim() });
    },
  };

  db.exec(`
    DELETE FROM error_attempts WHERE error_id IN (SELECT id FROM errors WHERE project_id = '${PROJECT_ID}');
    DELETE FROM error_solutions WHERE error_id IN (SELECT id FROM errors WHERE project_id = '${PROJECT_ID}');
    DELETE FROM components WHERE project_id = '${PROJECT_ID}';
    DELETE FROM features WHERE project_id = '${PROJECT_ID}';
    DELETE FROM tasks WHERE project_id = '${PROJECT_ID}';
    DELETE FROM decisions WHERE project_id = '${PROJECT_ID}';
    DELETE FROM errors WHERE project_id = '${PROJECT_ID}';
    DELETE FROM events WHERE project_id = '${PROJECT_ID}';
    DELETE FROM github_items WHERE project_id = '${PROJECT_ID}';
    DELETE FROM memory_events WHERE project_id = '${PROJECT_ID}';
    DELETE FROM agent_tokens WHERE project_id = '${PROJECT_ID}';
    DELETE FROM settings WHERE key = 'github_synced_at' OR key = 'github_repo_meta' OR key LIKE '${PROJECT_ID}:%';
    DELETE FROM projects WHERE id = '${PROJECT_ID}';
  `);

  const t = nowIso();
  db.prepare(
    `INSERT OR IGNORE INTO workspaces (id, name, slug, owner_id, is_demo, created_at) VALUES ('ws_demo', 'Superior Demo', 'demo', NULL, 1, ?)`
  ).run(t);
  db.prepare(
    `INSERT INTO projects (id, name, slug, tagline, description, repo_url, github_repo, bank_id, mission, created_at, workspace_id, is_demo, status, default_branch, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    PROJECT_ID,
    "Superior",
    "superior",
    "One project. One evolving brain. Any agent.",
    "Superior is a persistent project intelligence layer that keeps every AI coding agent synchronized with a project's complete development context — architecture, features, tasks, decisions, errors, logs, GitHub issues and PRs. Agents read from and write to one shared brain powered by Hindsight, so context moves freely between Claude Code, Codex, OpenCode or any MCP client.",
    "https://github.com/VishruthSai123/superior-brain",
    "VishruthSai123/superior-brain",
    "superior",
    "You are the shared engineering brain for the Superior project. You remember its architecture, features, tasks, decisions, errors, failed debugging attempts, verified fixes, logs, GitHub issues and pull requests so any coding agent can pick up exactly where development stands and never repeat a known dead end.",
    agoIso(6 * DAY),
    "ws_demo",
    1,
    "ready",
    "main",
    null
  );

  // ---------- Components ----------
  const comps = [
    ["C-1", "Memory Engine (Hindsight)", "memory", "Persistent agent memory: retain, recall, reflect, observations and living Pages. Runs locally on :8888 with the Control Plane on :9999.", "Hindsight 1.3 · PostgreSQL + pgvector (pg0 embedded) · ONNX embeddings · MCP /mcp/{bank}", "running", JSON.stringify(["services/hindsight", "hindsight-control-plane (:9999)"]), 1],
    ["C-2", "Superior Core API", "backend", "Typed workflow API over SQLite (tasks, features, decisions, error cases, GitHub items) that mirrors every meaningful write into Hindsight with typed tags.", "Next.js 16 route handlers · node:sqlite (WAL) · TypeScript", "running", JSON.stringify(["src/app/api", "src/lib/db.ts", "src/lib/hindsight.ts"]), 2],
    ["C-3", "Error Intelligence", "intelligence", "Turns failures into case files: fingerprint normalisation, failed attempts (dead ends), verified fixes and anti-loop recall keyed by symptom.", "TypeScript · fingerprint normaliser · Hindsight sync retain", "running", JSON.stringify(["src/lib/errors.ts", "src/app/api/errors"]), 3],
    ["C-4", "MCP Gateway", "interface", "Stdio MCP server exposing Superior tools to Claude Code, Codex, OpenCode or any MCP client — read context, log errors, record attempts, verify fixes, update work.", "Node.js · @modelcontextprotocol/sdk · stdio", "running", JSON.stringify(["mcp/server.mjs"]), 4],
    ["C-5", "Brain Dashboard", "frontend", "Human view of the project brain: overview, living Pages, work board, decisions, error case files, GitHub pulse and agent activity.", "Next.js 16 · React 19 · shadcn/ui (Base UI) · Tailwind v4 · Recharts", "running", JSON.stringify(["src/app", "src/components"]), 5],
    ["C-6", "GitHub Sync", "integration", "Imports issues and pull requests from the tracked repository as first-class project context and links them to tasks and errors.", "GitHub REST via gh CLI token", "beta", JSON.stringify(["src/lib/github.ts", "src/app/api/github/sync"]), 6],
  ] as const;
  const insComp = db.prepare(`INSERT INTO components (id, project_id, name, kind, description, tech, status, file_paths, sort) VALUES (?,?,?,?,?,?,?,?,?)`);
  for (const c of comps) insComp.run(c[0], PROJECT_ID, c[1], c[2], c[3], c[4], c[5], c[6], c[7]);

  // ---------- Features ----------
  const feats: [string, string, string, string, number, string, string, string, number][] = [
    ["F-01", "Cross-agent context handoff", "Any agent gets the same current project context through get_project_context — no re-explaining from zero when switching between Claude Code, Codex and OpenCode.", "shipped", 100, "Claude Code", "P0", "C-4", 30 * MIN],
    ["F-02", "Hindsight memory sync", "Every project write (architecture, task, decision, error, fix, GitHub item) is retained into the project's Hindsight bank with typed tags; recall and reflect power the Brain.", "shipped", 100, "Codex", "P0", "C-1", 2 * HOUR],
    ["F-03", "Error intelligence case files", "Failures become case files with fingerprint, failed attempts (dead ends), verified fixes and recurrence counts — visible in the dashboard and over MCP.", "shipped", 100, "Claude Code", "P0", "C-3", 2 * DAY],
    ["F-04", "Verified fix recall (anti-loop)", "Before an agent debugs, recall returns the dead ends that already failed and the verified fix for the same fingerprint.", "beta", 85, "Codex", "P0", "C-3", 1 * DAY],
    ["F-05", "Living project wiki (Hindsight Pages)", "Hindsight Pages continuously rewrite the Project Brief, Architecture, Decisions and Known Failure Patterns from consolidated memory.", "shipped", 100, "Codex", "P1", "C-1", 5 * HOUR],
    ["F-06", "GitHub issues & PRs sync", "Sync issues and pull requests from the tracked repository into Superior and link them to tasks and error cases.", "in_progress", 75, "OpenCode", "P1", "C-6", 1 * DAY],
    ["F-07", "Curation & conflict resolution", "Duplicates merged, contradictory decisions superseded, stale Pages flagged for rebuild.", "in_progress", 50, "Codex", "P1", "C-1", 20 * HOUR],
    ["F-08", "Multi-project workspaces", "One dashboard, many project brains — strictly isolated Hindsight banks per project.", "planned", 15, "Claude Code", "P2", "C-2", 2 * DAY],
    ["F-09", "Brain snapshot export", "Export Pages, decisions and error playbooks as a portable markdown bundle.", "planned", 10, "OpenCode", "P2", "C-2", 3 * DAY],
  ];
  const insFeat = db.prepare(`INSERT INTO features (id, project_id, name, description, status, progress, owner, priority, component_id, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`);
  for (const f of feats) insFeat.run(f[0], PROJECT_ID, f[1], f[2], f[3], f[4], f[5], f[6], f[7], agoIso(f[8]));

  // ---------- Tasks ----------
  const tasks: [string, string, string, string, string, string, string, string, number, number][] = [
    ["T-101", "Wire synchronous retain on every verified fix", "verify_fix must write the solution to Hindsight synchronously so the next agent can recall it immediately.", "done", "P0", "Codex", JSON.stringify(["memory", "error-intel"]), "F-04", 4 * DAY, 1 * DAY],
    ["T-102", "Create living Pages: Project Brief, Architecture, Known Failure Patterns", "Bootstrap Hindsight mental models with source queries + tag scopes so every new session starts from settled knowledge.", "done", "P0", "Codex", JSON.stringify(["hindsight", "pages"]), "F-05", 5 * DAY, 2 * DAY],
    ["T-103", "Build stdio MCP server with project + error tools", "Expose get_project_context, recall_memory, ask_brain, report_error, add_debug_attempt, verify_fix, create_task, update_task, add_decision, add_feature, log_progress.", "done", "P0", "Claude Code", JSON.stringify(["mcp"]), "F-01", 6 * DAY, 2 * DAY],
    ["T-104", "Error case file schema + attempt timeline", "errors, error_attempts, error_solutions tables plus fingerprint dedupe in POST /api/errors.", "done", "P0", "Claude Code", JSON.stringify(["error-intel", "db"]), "F-03", 6 * DAY, 3 * DAY],
    ["T-105", "Render kanban board for tasks and feature progress", "Work page with backlog → todo → in progress → review → done columns and one-click status changes.", "done", "P1", "OpenCode", JSON.stringify(["ui"]), "F-01", 5 * DAY, 2 * DAY],
    ["T-106", "Seed Hindsight bank from project state", "Retain architecture, decisions, error case files and GitHub context; wait for operations before building Pages.", "done", "P0", "Codex", JSON.stringify(["hindsight"]), "F-02", 5 * DAY, 2 * DAY],
    ["T-107", "Auto-refresh 'Known Failure Patterns' page after verified fix", "After verify_fix, schedule a Page refresh when new observations land so the playbook never goes stale.", "in_progress", "P1", "Codex", JSON.stringify(["hindsight", "pages"]), "F-05", 4 * DAY, 7 * HOUR],
    ["T-108", "Sync PR review state from GitHub", "Pull review decision (approved / changes requested) and map merged PRs to done tasks.", "in_progress", "P1", "Claude Code", JSON.stringify(["github"]), "F-06", 3 * DAY, 1 * DAY],
    ["T-109", "Normalise stack-trace fingerprints across environments", "Strip Windows/Unix paths, line numbers and hex addresses so E-104 on another machine matches the same case.", "in_progress", "P1", "OpenCode", JSON.stringify(["error-intel"]), "F-04", 2 * DAY, 5 * HOUR],
    ["T-110", "Show cited memories under every Brain answer", "Reflect answers should list the recalled memories they were synthesised from.", "review", "P1", "Codex", JSON.stringify(["ui", "brain"]), "F-01", 2 * DAY, 3 * HOUR],
    ["T-111", "Supersede stale decisions automatically on conflict", "When two accepted decisions contradict, mark the older superseded and link the new one (D-6 proposal).", "todo", "P1", "Unassigned", JSON.stringify(["curation"]), "F-07", 1 * DAY, 8 * HOUR],
    ["T-112", "MCP tool: recall_similar_errors(query)", "Semantic search over error case files: Hindsight recall + join on E-ids so near-duplicate fingerprints are found too.", "todo", "P1", "Unassigned", JSON.stringify(["mcp", "error-intel"]), "F-04", 2 * DAY, 2 * DAY],
    ["T-113", "Slack digest of overnight agent activity", "Daily summary of what each agent did, what needs a human and which errors remain open.", "backlog", "P2", "Unassigned", JSON.stringify(["integrations"]), "F-08", 5 * DAY, 5 * DAY],
    ["T-114", "Export brain snapshot as markdown bundle", "Portable export of Pages + decisions + error playbooks for docs or offline agents.", "backlog", "P2", "Unassigned", JSON.stringify(["export"]), "F-09", 4 * DAY, 4 * DAY],
    ["T-115", "Multi-repo project linking", "One project spanning API + web + agent repos, sharing a single brain.", "backlog", "P2", "Unassigned", JSON.stringify(["workspace"]), "F-08", 3 * DAY, 3 * DAY],
  ];
  const insTask = db.prepare(`INSERT INTO tasks (id, project_id, title, description, status, priority, assignee, labels, feature_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  for (const k of tasks) insTask.run(k[0], PROJECT_ID, k[1], k[2], k[3], k[4], k[5], k[6], k[7], agoIso(k[8]), agoIso(k[9]));

  // ---------- Decisions ----------
  const decisions: [string, string, string, string, string, string, string, string, string, string][] = [
    ["D-001", "Use Hindsight as the single memory substrate", "accepted",
      "Superior needs semantic + keyword + graph + temporal recall, observation consolidation, living documents and an MCP endpoint. Building a memory engine from scratch before the hackathon deadline is not viable.",
      "All unstructured project knowledge lives in a per-project Hindsight bank (bank id = project slug, here `superior`). No custom vector store, no second memory service.",
      "Hindsight retain is asynchronous (LLM fact extraction) — read-after-write paths must use sync retain or fall back to structured state until indexing completes. Memory stays inspectable in the Hindsight Control Plane on :9999.",
      "Custom pgvector RAG pipeline; flat markdown files; stuffing context into long prompts.",
      "Team · HackwithHyderabad", agoIso(6 * DAY), JSON.stringify(["architecture", "memory"])],
    ["D-002", "Structured workflow state in SQLite, intelligence in Hindsight", "accepted",
      "Tasks, features, error case files and GitHub items need deterministic, instant CRUD for the dashboard and MCP tools, while Hindsight retain is asynchronous.",
      "SQLite (node:sqlite, WAL, busy_timeout 5000) is the system of record for typed entities. Every meaningful write is mirrored into Hindsight with tags `project:superior` and `type:<kind>`. Recall, reflect and Pages never power CRUD.",
      "Dashboard stays instant even while Hindsight indexes. Stable IDs (E-101, D-003…) become Hindsight document ids for idempotent re-retain and easy citations.",
      "Store everything as Hindsight documents only; add a separate Postgres service.",
      "Codex", agoIso(5 * DAY), JSON.stringify(["architecture", "storage"])],
    ["D-003", "A fix counts as verified only with recorded evidence", "accepted",
      "Agents confidently report fixes that were never checked; the next agent then trusts broken knowledge and repeats the failure.",
      "Solutions enter the brain only through `verify_fix`, which requires a verification command/type and evidence (test output, load test, shell check). Unverified ideas stay as attempts with outcome `worked` and are shown as provisional.",
      "The Known Failure Patterns playbook only contains reproducible knowledge. Failed attempts are kept as first-class dead ends and surfaced before any new fix is tried.",
      "Trust agent self-reports; discard failed attempts.",
      "Team", agoIso(4 * DAY), JSON.stringify(["error-intel", "trust"])],
    ["D-004", "One Hindsight bank per project, typed tags inside", "accepted",
      "Hindsight banks are strictly isolated, yet we need to scope recall to errors, decisions, tasks or architecture inside one project.",
      "Bank id equals the project slug (`superior`). Tags: `project:superior`, `type:architecture|feature|task|decision|error|attempt|fix|github|log`, plus `status:*` where useful. Pages are created with `tags_match: \"any\"`.",
      "One recall surface and simple tag filters per tool. Pages never rebuild empty because of the all_strict default for multi-tag mental models.",
      "One bank per entity type (12+ banks per project).",
      "Codex", agoIso(3 * DAY), JSON.stringify(["architecture", "memory"])],
    ["D-005", "MCP Gateway over stdio first, hosted HTTP MCP next", "accepted",
      "Every coding agent supports stdio MCP servers today; remote clients and browser agents need Streamable HTTP later.",
      "Ship `mcp/server.mjs` (stdio) calling the Superior REST API. Add `/api/mcp` (Streamable HTTP) after the demo.",
      "Agent config is per client (claude mcp add / ~/.codex/config.toml / opencode.json). Works on localhost and over SSH with zero hosting cost.",
      "Only Hindsight's built-in MCP endpoint (no typed project tools); HTTP only.",
      "Team", agoIso(1 * DAY), JSON.stringify(["mcp", "architecture"])],
    ["D-006", "Supersede decisions instead of editing history", "proposed",
      "A decision may change (for example adding a second embeddings model). Silently editing it destroys the reason behind earlier work.",
      "When a decision changes, mark the old one `superseded` and create a new one that references it. The dashboard and MCP recall show both.",
      "Pending review. Needs a conflict check in curation before it can be accepted.",
      "Edit decisions in place; delete stale ones.",
      "Claude Code", agoIso(20 * HOUR), JSON.stringify(["curation"])],
  ];
  const insDec = db.prepare(`INSERT INTO decisions (id, project_id, title, status, context, decision, consequences, alternatives, decided_by, decided_at, tags) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  for (const d of decisions) insDec.run(d[0], PROJECT_ID, d[1], d[2], d[3], d[4], d[5], d[6], d[7], d[8], d[9]);

  // ---------- Errors ----------
  type SeedErr = [string, string, string, string, string, string, string, string, string, string, number, number, number, number | null, string, string, string, string, string];
  const errs: SeedErr[] = [
    ["E-101", "Hindsight recall returns empty right after retain in an MCP tool chain",
      "hindsight-empty-recall-after-retain", "RecallEmptyAfterRetain: 0 results for freshly retained document",
      "AsyncIndexingRace", "recall(query='error playbook') returned 0 results for 10–30s right after retain() in the same MCP tool call.",
      "at recallMemory (mcp/server.mjs:212)\nat async handleGetProjectContext (mcp/server.mjs:88)\n// observed: retain operation still 'pending', recall ran 180 ms later",
      "Windows 11 · Node 22.14 · Hindsight 1.3.2 (embedded pg0 + ONNX embeddings)", "high", "resolved", 3, 5 * DAY, 4 * DAY, 4 * DAY, "T-101", "mcp/server.mjs", JSON.stringify(["hindsight", "mcp", "async"]), "agent", "Codex"],
    ["E-102", "SQLITE_BUSY: database is locked when seed script and dev server write together",
      "sqlite-busy-concurrent-writers", "SqliteError: database is locked (SQLITE_BUSY)",
      "SQLITE_BUSY", "SqliteError: database is locked — two Node processes wrote tasks and events while the seed script ran against data/superior.db.",
      "at DatabaseSync.prepare (node:sqlite:274:14)\nat insertEvent (src/lib/db.ts:141:22)\nSQLITE_BUSY: database is locked",
      "Windows 11 · Node 22.14 · node:sqlite (rollback journal, busy_timeout=0)", "medium", "resolved", 5, 4 * DAY, 3 * DAY, 3 * DAY, "T-106", "src/lib/db.ts", JSON.stringify(["sqlite", "db", "concurrency"]), "agent", "OpenCode"],
    ["E-103", "Codex ignores Superior MCP server added with Claude-style JSON config",
      "codex-mcp-config-format", "codex: no MCP tools discovered (config.toml section mismatch)",
      "ConfigError", "Superior tools never appeared in Codex CLI after adding an mcpServers JSON block. Codex reads TOML [mcp_servers.<name>] from ~/.codex/config.toml.",
      "# ~/.codex/config.toml\n[mcp.servers.superior]   # silently ignored\ncommand = \"node\"\nargs = [\"C:/Users/VISHRUTH/supmcp/mcp/server.mjs\"]",
      "Windows 11 · codex-cli 0.177.3", "medium", "investigating", 2, 2 * DAY, 5 * HOUR, null, "T-103", "mcp/README.md", JSON.stringify(["mcp", "codex", "config"]), "agent", "Codex"],
    ["E-104", "Hindsight Page 'Known Failure Patterns' rebuilds with empty content after adding a second tag",
      "pages-empty-content-tag-scope", "PageRefreshEmpty: content='' after refresh (tags=[project:superior, type:error])",
      "EmptyContent", "After tagging the page with both project:superior and type:error, refresh completes but the synthesized content is empty, even though 5 error memories exist in the bank.",
      "POST /v1/default/banks/superior/mental-models/mm_failures/refresh → 202\noperation completed: refresh_mental_model status=completed\nGET .../mental-models/mm_failures → content: \"\"  (is_stale=false)",
      "Hindsight 1.3.2 · bank superior", "high", "open", 2, 6 * HOUR, 25 * MIN, null, "T-107", "scripts/bootstrap-pages.mjs", JSON.stringify(["hindsight", "pages", "tags"]), "agent", "Claude Code"],
    ["E-105", "uv tool install hindsight-api fails with PyPI connection timeout on Windows",
      "uv-pypi-timeout-windows", "error: Request failed after 3 retries … pypi.org/simple/hindsight-api/ operation timed out",
      "NetworkError", "uv tool install hindsight-api retried the PyPI simple index 3 times (49.3s) and timed out; pip inside a fresh venv succeeded.",
      "error: Request failed after 3 retries in 49.3s\ncause: Failed to fetch: https://pypi.org/simple/hindsight-api/\ncause: client error (Connect): operation timed out",
      "Windows 11 · uv 0.12.17 · Python 3.12.4", "low", "resolved", 1, 1 * DAY, 1 * DAY, 1 * DAY, "T-106", "docs/SETUP.md", JSON.stringify(["hindsight", "install", "windows"]), "human", "Human"],
  ];
  const insErr = db.prepare(`INSERT INTO errors (id, project_id, title, fingerprint, signature, error_type, message, stack_trace, environment, severity, status, recurrence_count, first_seen_at, last_seen_at, resolved_at, related_task_id, file_path, tags, source, last_agent) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  for (const e of errs) {
    insErr.run(e[0], PROJECT_ID, e[1], e[2], e[3], e[4], e[5], e[6], e[7], e[8], e[9], e[10], agoIso(e[11]), agoIso(e[12]), e[13] ? agoIso(e[13]) : null, e[14], e[15], e[16], e[17], e[18]);
  }

  // ---------- Attempts ----------
  const attempts: [string, string, string, string, string, string, string, string, number][] = [
    ["A-001", "E-101", "Claude Code", "Poll recall in a tight 3× loop with 200ms sleep", "for i in 1..3: recall('error playbook'); sleep(200ms)", "failed", "Retain extraction was still pending — all 3 recalls returned 0 results and the tool call wasted 6s", "", 5 * DAY],
    ["A-002", "E-101", "Claude Code", "Raise max_tokens to 8192 and budget to high", "recall(query, max_tokens=8192, budget='high')", "failed", "Token budget was never the bottleneck — the facts were not indexed yet", "", 5 * DAY],
    ["A-003", "E-101", "Codex", "Suspect wrong bank_id and duplicate bank config", "curl :8888/v1/default/banks/superior", "failed", "Bank existed and the retain operation was still 'pending' in /operations — confirmed a race, not a config error", "", 5 * DAY],
    ["A-004", "E-102", "OpenCode", "Wrap every write in a 3-attempt retry with 50ms sleep", "withRetry(() => insertEvent(...), { retries: 3, sleepMs: 50 })", "failed", "Reduced failures from 12/40 to 5/40 concurrent writes; writers still collided during multi-row seeds", "", 4 * DAY],
    ["A-005", "E-102", "OpenCode", "Copy the DB into an in-memory database", "new DatabaseSync(':memory:')", "failed", "Writes stopped failing but data vanished after restart — unacceptable for a persistent brain", "", 3 * DAY],
    ["A-006", "E-103", "Codex", "Add the server under [mcp.servers.superior] in config.toml", "codex mcp list", "failed", "Section is not read by Codex CLI — tools/list stayed empty after restart", "", 1 * DAY],
    ["A-007", "E-103", "Codex", "Use [mcp_servers.superior] with command + args", "codex mcp list", "partial", "", "Tools now appear and get_project_context works; waiting for one clean end-to-end codex -p run before marking verified.", 5 * HOUR],
    ["A-008", "E-104", "Claude Code", "Trigger refresh_mental_model again and wait longer", "POST /v1/default/banks/superior/mental-models/mm_failures/refresh", "failed", "Not a timeout — every refresh finished 'completed' with empty content (ran twice, waited 90s each)", "", 5 * HOUR],
    ["A-009", "E-104", "Claude Code", "Re-create the page with the same two tags and a broader source query", "create_mental_model(name='mm_failures_v2', tags=[project:superior, type:error])", "failed", "New page mm_failures_v2 still built from 0 memories — the tag scope is the filter, not the query", "", 4 * HOUR],
    ["A-010", "E-105", "Human", "Re-run uv tool install with default retries", "uv tool install hindsight-api", "failed", "Same PyPI timeout after 3 retries (49s)", "", 1 * DAY],
  ];
  const insAtt = db.prepare(`INSERT INTO error_attempts (id, error_id, agent, approach, command, outcome, failure_reason, notes, created_at) VALUES (?,?,?,?,?,?,?,?,?)`);
  for (const a of attempts) insAtt.run(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], agoIso(a[8]));

  // ---------- Solutions ----------
  const sols: [string, string, string | null, string, string, string, string, string, string, number, number][] = [
    ["S-001", "E-101", "A-003",
      "Hindsight retain is asynchronous: LLM fact extraction and indexing finish after the HTTP call returns, so recall() immediately after retain() can miss the new document.",
      "Use synchronous retain for read-after-write paths (sync retain / wait for the operation to complete) and let SQLite state fill the gap until indexing finishes.",
      "1) In mcp/server.mjs use the sync retain option for verify_fix and add_decision.\n2) For bulk seeding poll GET /operations until status=completed before querying Pages.\n3) get_project_context reads SQLite for live state and uses Hindsight only for synthesis.",
      "test", "scripts/check-retain-recall.mjs — sync retain → immediate recall returned the document 24/24 runs (0/24 with async retain at <500 ms).",
      "Codex", 4 * DAY, 95],
    ["S-002", "E-102", "A-004",
      "The default rollback journal allows only one writer and busy_timeout was 0, so concurrent Node processes failed instantly instead of waiting for the lock.",
      "Enable WAL journal mode, set busy_timeout=5000 and wrap multi-row seeds in BEGIN IMMEDIATE transactions.",
      "db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');\nwrap seed in db.exec('BEGIN IMMEDIATE') … 'COMMIT';\nretry single interactive writes only on SQLITE_BUSY.",
      "load-test", "Stress harness: 40 parallel writes across 2 processes → 0 SQLITE_BUSY after fix (12/40 failed before). WAL files superior.db-wal / -shm present.",
      "OpenCode", 3 * DAY, 92],
    ["S-003", "E-105", "A-010",
      "uv's HTTP client timed out on the PyPI simple index from this network; pip's longer timeout and retry policy succeeded.",
      "Install the slim Hindsight API into a dedicated venv with pip and local ONNX models (no PyTorch).",
      "python -m venv ~/.hindsight/venv\n~/.hindsight/venv/Scripts/python -m pip install --no-cache-dir \"hindsight-api-slim[embedded-db,local-onnx]\" flashrank\nset HINDSIGHT_API_EMBEDDINGS_PROVIDER=onnx && HINDSIGHT_API_RERANKER_PROVIDER=flashrank\nhindsight-api",
      "shell-check", "Installed in ~4 min; GET http://localhost:8888/health → 200; Windows setup documented in README.",
      "Human", 1 * DAY, 88],
  ];
  const insSol = db.prepare(`INSERT INTO error_solutions (id, error_id, attempt_id, root_cause, fix_summary, fix_steps, verification, verification_evidence, verified_by, verified_at, confidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  for (const s of sols) insSol.run(s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7], s[8], agoIso(s[9]), s[10]);

  // ---------- Events ----------
  const events: [string, string, string, string, number][] = [
    ["agent", "Claude Code", "Logged failed attempt on E-104", "Re-created the page with the same two tags — still empty", 12 * MIN],
    ["error", "Claude Code", "Reported E-104 again (recurrence 2)", "'Known Failure Patterns' page refreshed with empty content", 25 * MIN],
    ["memory", "Hindsight", "Consolidated observations for bank superior", "Consolidation merged 6 new facts into existing beliefs", 2 * HOUR],
    ["agent", "Codex", "Recorded partial attempt on E-103", "[mcp_servers.superior] exposes tools — awaiting a clean end-to-end run", 5 * HOUR],
    ["task", "Codex", "Moved T-107 to In Progress", "Auto-refresh 'Known Failure Patterns' page after verified fix", 7 * HOUR],
    ["decision", "Claude Code", "Proposed D-006: supersede decisions instead of editing history", "Awaiting review by the team", 20 * HOUR],
    ["fix", "Codex", "Verified fix for E-101", "sync retain → immediate recall 24/24 · four days unbroken", 1 * DAY],
    ["memory", "Hindsight", "Retained 12 memories into bank superior", "Batch retain after error verification", 1 * DAY],
    ["error", "Codex", "Marked E-101 resolved", "Hindsight recall empty right after retain", 1 * DAY],
    ["github", "GitHub Sync", "Imported 5 GitHub items", "2 open issues · 1 closed issue · 1 open PR · 1 merged PR", 1 * DAY],
    ["agent", "Codex", "Reported E-103", "Codex ignores MCP server added with Claude-style JSON config", 2 * DAY],
    ["feature", "Team", "Shipped F-03 Error intelligence case files", "Case files with attempts + verified fixes live in the dashboard", 2 * DAY],
    ["agent", "OpenCode", "Verified fix for E-102", "WAL + busy_timeout=5000 → 0/40 SQLITE_BUSY", 3 * DAY],
    ["memory", "Hindsight", "Synthesised page 'Architecture'", "Living page rebuilt from the architecture memories", 3 * DAY],
    ["decision", "Codex", "Accepted D-004: one bank per project, typed tags inside", "Pages must use tags_match: any", 4 * DAY],
    ["error", "Claude Code", "Reported E-101", "Hindsight recall returned 0 results right after retain", 5 * DAY],
    ["system", "Superior", "Project brain initialised", "Bank superior created · 6 components · 9 features · 15 tasks imported", 6 * DAY],
  ];
  const insEv = db.prepare(`INSERT INTO events (project_id, kind, actor, title, detail, created_at) VALUES (?,?,?,?,?,?)`);
  for (const ev of events) insEv.run(PROJECT_ID, ev[0], ev[1], ev[2], ev[3], agoIso(ev[4]));

  // ---------- GitHub items ----------
  const gh: [string, string, number, string, string, string, string, string, string, number, number, string | null][] = [
    ["GH-14", "issue", 14, "MCP: expose recall_similar_errors(query) for near-duplicate fingerprints", "open", "vishruth-dev", JSON.stringify(["enhancement", "mcp"]), "Agents should be able to search case files semantically, not only by exact fingerprint. Wire Hindsight recall + solution join.", "https://github.com/VishruthSai123/superior-brain/issues/14", 2 * DAY, 6 * HOUR, null],
    ["GH-13", "issue", 13, "Known Failure Patterns page empty after tag scope change", "open", "codex-agent", JSON.stringify(["bug", "hindsight", "pages"]), "Repro: create a page with tags [project:superior, type:error] → refresh completes with empty content. Tracked as E-104.", "https://github.com/VishruthSai123/superior-brain/issues/13", 6 * HOUR, 25 * MIN, "E-104"],
    ["GH-11", "issue", 11, "Cross-agent handoff fails on Windows paths in MCP config", "closed", "claude-agent", JSON.stringify(["bug", "mcp"]), "Use forward slashes and the absolute node.exe path in stdio config. Fixed in mcp/README.md.", "https://github.com/VishruthSai123/superior-brain/issues/11", 3 * DAY, 2 * DAY, "E-103"],
    ["GH-12", "pr", 12, "feat(mcp): verify_fix + regression evidence", "open", "codex-agent", JSON.stringify(["mcp", "memory"]), "Adds verify_fix tool that writes the solution and sync-retains it to Hindsight. Verified 24/24 retain→recall.", "https://github.com/VishruthSai123/superior-brain/pull/12", 1 * DAY, 3 * HOUR, "E-101"],
    ["GH-10", "pr", 10, "feat(brain): render Hindsight Pages in the dashboard", "merged", "claude-agent", JSON.stringify(["ui", "hindsight"]), "Brain → Pages renders Hindsight mental models with staleness badges and a refresh action.", "https://github.com/VishruthSai123/superior-brain/pull/10", 4 * DAY, 2 * DAY, null],
  ];
  const insGh = db.prepare(`INSERT INTO github_items (id, project_id, kind, number, title, state, author, labels, url, body, created_at, updated_at, linked_error_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  for (const g of gh) insGh.run(g[0], PROJECT_ID, g[1], g[2], g[3], g[4], g[5], g[6], g[8], g[7], agoIso(g[9]), agoIso(g[10]), g[11]);

  // ---------- Memory mirror log (pending; the Hindsight seeder updates these) ----------
  const insMem = db.prepare(`INSERT INTO memory_events (project_id, kind, ref_id, summary, status, tags, created_at) VALUES (?,?,?,?,?,?,?)`);
  const memRows: [string, string, string, number][] = [
    ["architecture", "C-1", "Component C-1: Memory Engine (Hindsight)", 6 * DAY],
    ["decision", "D-001", "Decision D-001: Use Hindsight as the single memory substrate", 6 * DAY],
    ["error", "E-101", "Error case E-101: Hindsight recall returns empty right after retain", 5 * DAY],
    ["fix", "S-001", "Verified fix S-001 for E-101: synchronous retain for read-after-write", 4 * DAY],
    ["decision", "D-002", "Decision D-002: Structured workflow state in SQLite, intelligence in Hindsight", 5 * DAY],
    ["error", "E-102", "Error case E-102: SQLITE_BUSY when seed script and dev server write together", 4 * DAY],
    ["fix", "S-002", "Verified fix S-002 for E-102: WAL + busy_timeout + BEGIN IMMEDIATE", 3 * DAY],
    ["decision", "D-003", "Decision D-003: A fix counts as verified only with recorded evidence", 4 * DAY],
    ["decision", "D-004", "Decision D-004: One Hindsight bank per project, typed tags inside", 3 * DAY],
    ["error", "E-105", "Error case E-105: uv tool install hindsight-api times out on Windows", 1 * DAY],
    ["fix", "S-003", "Verified fix S-003 for E-105: pip install slim Hindsight API in a venv", 1 * DAY],
    ["error", "E-104", "Error case E-104: Known Failure Patterns page rebuilds with empty content", 6 * HOUR],
    ["error", "E-103", "Error case E-103: Codex ignores MCP server added with Claude-style JSON config", 2 * DAY],
    ["decision", "D-005", "Decision D-005: MCP Gateway over stdio first, hosted HTTP MCP next", 1 * DAY],
    ["github", "GH-14", "GitHub issue #14: MCP recall_similar_errors(query)", 2 * DAY],
    ["github", "GH-13", "GitHub issue #13: Known Failure Patterns page empty after tag scope change", 6 * HOUR],
  ];
  for (const m of memRows) insMem.run(PROJECT_ID, m[0], m[1], m[2], "queued", JSON.stringify(["project:superior", `type:${m[0]}`]), agoIso(m[3]));

  await batch(stmts);
  return { seeded: true };
}
