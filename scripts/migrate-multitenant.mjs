#!/usr/bin/env node
// Adds multi-tenant tables/columns (workspaces, users, membership, agent tokens) and backfills
// the existing seeded project as the public demo workspace. Idempotent.
// Usage:
//   node scripts/migrate-multitenant.mjs --target local
//   node scripts/migrate-multitenant.mjs --target cloud   (reads Turso creds from temp files or TURSO_* env)

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@libsql/client";

const target = process.argv.includes("--target") ? process.argv[process.argv.indexOf("--target") + 1] : "local";
let url;
let authToken;
if (target === "cloud") {
  const d = "C:/Users/VISHRUTH/AppData/Local/Temp/opencode";
  url = process.env.TURSO_DATABASE_URL || fs.readFileSync(path.join(d, "turso-url.txt"), "utf8").trim();
  authToken = process.env.TURSO_AUTH_TOKEN || fs.readFileSync(path.join(d, "turso-token.txt"), "utf8").trim();
} else {
  const file = path.resolve("data/superior.db");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  url = "file:" + file.replace(/\\/g, "/");
}
const c = createClient({ url, authToken });

const newTables = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, email TEXT, name TEXT, avatar_url TEXT, created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS workspaces (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT, owner_id TEXT, is_demo INTEGER DEFAULT 0, created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS workspace_members (
    id INTEGER PRIMARY KEY AUTOINCREMENT, workspace_id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'member', created_at TEXT NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_members_unique ON workspace_members(workspace_id, user_id)`,
  `CREATE TABLE IF NOT EXISTS agent_tokens (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL, workspace_id TEXT, label TEXT, agent TEXT, token_prefix TEXT,
    token_hash TEXT NOT NULL, created_by TEXT, last_used_at TEXT, revoked_at TEXT, created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_agent_tokens_project ON agent_tokens(project_id)`,
  `CREATE INDEX IF NOT EXISTS idx_agent_tokens_hash ON agent_tokens(token_hash)`,
];

for (const sql of newTables) await c.execute(sql);

// Add columns to projects if missing
const info = await c.execute("PRAGMA table_info(projects)");
const have = new Set(info.rows.map((r) => String(r.name)));
const adds = [
  ["workspace_id", "TEXT"],
  ["is_demo", "INTEGER DEFAULT 0"],
  ["status", "TEXT DEFAULT 'ready'"],
  ["default_branch", "TEXT DEFAULT 'main'"],
  ["created_by", "TEXT"],
];
for (const [name, type] of adds) {
  if (!have.has(name)) {
    await c.execute(`ALTER TABLE projects ADD COLUMN ${name} ${type}`);
    console.log("added column projects." + name);
  }
}

const now = new Date().toISOString();
// Demo workspace + backfill the seeded project
await c.execute({
  sql: `INSERT OR IGNORE INTO workspaces (id, name, slug, owner_id, is_demo, created_at) VALUES ('ws_demo', 'Superior Demo', 'demo', NULL, 1, ?)`,
  args: [now],
});
await c.execute({
  sql: `INSERT OR IGNORE INTO workspaces (id, name, slug, owner_id, is_demo, created_at) VALUES ('ws_legacy', 'Migrated workspace', 'migrated', NULL, 0, ?)`,
  args: [now],
});
await c.execute(`UPDATE projects SET workspace_id = 'ws_demo', is_demo = 1, status = 'ready', default_branch = COALESCE(default_branch, 'main') WHERE id = 'proj_superior' AND (workspace_id IS NULL OR workspace_id = '')`);
await c.execute(`UPDATE projects SET workspace_id = 'ws_legacy', is_demo = 0, status = COALESCE(status, 'ready') WHERE workspace_id IS NULL OR workspace_id = ''`);

const counts = {};
for (const t of ["projects", "workspaces", "users", "agent_tokens", "workspace_members"]) {
  counts[t] = Number((await c.execute(`SELECT COUNT(*) AS n FROM ${t}`)).rows[0].n);
}
const p = (await c.execute("SELECT id, name, workspace_id, is_demo, bank_id, status FROM projects WHERE id = 'proj_superior'")).rows[0];
console.log("target:", target, "| counts:", JSON.stringify(counts), "| demo project:", JSON.stringify(p ? { ...p } : null));
c.close();
