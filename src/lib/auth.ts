import crypto from "node:crypto";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { addEvent, all, get, getClient, getProject, getWorkspace, nowIso, PROJECT_ID, run } from "./db";
import type { AgentTokenRow, Project, Workspace } from "./types";

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatar_url?: string | null;
}

/** Cookie-aware Supabase client for server components & route handlers. */
export async function supabaseServer() {
  const cookieStore = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a server component where cookies are read-only — safe to ignore.
        }
      },
    },
  });
}

/** Service-role client (admin user creation etc.). Never expose to the browser. */
export function supabaseAdmin() {
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function getAuthUser(): Promise<AuthUser | null> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return null;
  try {
    const supabase = await supabaseServer();
    let { data, error } = await supabase.auth.getUser();
    if (error || !data?.user) {
      // Access token may have expired — try refreshing with the refresh-token cookie.
      const refreshed = await supabase.auth.refreshSession();
      if (!refreshed.error && refreshed.data?.user) {
        data = { user: refreshed.data.user };
        error = null;
      }
    }
    const u = data?.user;
    if (error || !u) return null;
    const meta = (u.user_metadata || {}) as Record<string, unknown>;
    return {
      id: u.id,
      email: u.email || "",
      name: String(meta.name || meta.full_name || (u.email || "").split("@")[0] || "User"),
      avatar_url: (meta.avatar_url as string) || null,
    };
  } catch {
    return null;
  }
}

function randId(prefix: string, bytes = 6): string {
  return `${prefix}${crypto.randomBytes(bytes).toString("hex")}`;
}

function slugify(s: string): string {
  return (s || "project")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32) || "project";
}

export async function isWorkspaceMember(workspaceId: string, userId: string): Promise<boolean> {
  const ws = await getWorkspace(workspaceId);
  if (!ws) return false;
  if (ws.owner_id && ws.owner_id === userId) return true;
  const m = await get<{ id: number }>(`SELECT id FROM workspace_members WHERE workspace_id = ? AND user_id = ?`, workspaceId, userId);
  return !!m;
}

/** Upsert the user row and make sure they have a personal workspace. Returns the primary workspace. */
export async function ensureUserWorkspace(user: AuthUser): Promise<Workspace> {
  const now = nowIso();
  await run(
    `INSERT INTO users (id, email, name, avatar_url, created_at) VALUES (?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET email = excluded.email, name = excluded.name, avatar_url = excluded.avatar_url`,
    user.id,
    user.email,
    user.name,
    user.avatar_url || null,
    now
  );
  const existing = await get<Workspace & { id: string }>(
    `SELECT w.* FROM workspaces w
     LEFT JOIN workspace_members m ON m.workspace_id = w.id AND m.user_id = ?
     WHERE w.is_demo = 0 AND (w.owner_id = ? OR m.user_id IS NOT NULL)
     ORDER BY datetime(w.created_at) ASC LIMIT 1`,
    user.id,
    user.id
  );
  if (existing) return existing;
  const id = randId("ws_");
  const name = `${user.name.split(" ")[0] || "Personal"}'s workspace`;
  await run(`INSERT INTO workspaces (id, name, slug, owner_id, is_demo, created_at) VALUES (?,?,?,?,0,?)`, id, name, slugify(name) + "-" + id.slice(-4), user.id, now);
  await run(`INSERT INTO workspace_members (workspace_id, user_id, role, created_at) VALUES (?,?,?,?)`, id, user.id, "owner", now);
  return (await getWorkspace(id))!;
}

export async function listUserWorkspaces(userId: string): Promise<Workspace[]> {
  return all<Workspace>(
    `SELECT DISTINCT w.* FROM workspaces w
     LEFT JOIN workspace_members m ON m.workspace_id = w.id AND m.user_id = ?
     WHERE w.is_demo = 0 AND (w.owner_id = ? OR m.user_id IS NOT NULL)
     ORDER BY datetime(w.created_at) ASC`,
    userId,
    userId
  );
}

export interface ProjectSummary extends Project {
  tasks_total?: number;
  tasks_done?: number;
  errors_open?: number;
  tokens_count?: number;
}

export async function listProjects(workspaceId: string): Promise<ProjectSummary[]> {
  const projects = await all<ProjectSummary>(`SELECT * FROM projects WHERE workspace_id = ? ORDER BY datetime(created_at) DESC`, workspaceId);
  return Promise.all(
    projects.map(async (p) => {
      const [t, e, k] = await Promise.all([
        get<{ total: number; done: number }>(`SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS done FROM tasks WHERE project_id = ?`, p.id),
        get<{ open: number }>(`SELECT COUNT(*) AS open FROM errors WHERE project_id = ? AND status != 'resolved'`, p.id),
        get<{ c: number }>(`SELECT COUNT(*) AS c FROM agent_tokens WHERE project_id = ? AND revoked_at IS NULL`, p.id),
      ]);
      return {
        ...p,
        tasks_total: Number(t?.total || 0),
        tasks_done: Number(t?.done || 0),
        errors_open: Number(e?.open || 0),
        tokens_count: Number(k?.c || 0),
      };
    })
  );
}

// ───────────────────────────── Agent tokens ─────────────────────────────

export function hashAgentToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

export interface CreatedAgentToken {
  id: string;
  token: string;
  prefix: string;
  label: string;
  agent: string | null;
  created_at: string;
}

export async function createAgentToken(input: {
  projectId: string;
  workspaceId?: string | null;
  label: string;
  agent?: string | null;
  createdBy?: string | null;
}): Promise<CreatedAgentToken> {
  const raw = `sup_agt_${crypto.randomBytes(24).toString("hex")}`;
  const id = randId("tok_", 5);
  const prefix = raw.slice(0, 16);
  const now = nowIso();
  await run(
    `INSERT INTO agent_tokens (id, project_id, workspace_id, label, agent, token_prefix, token_hash, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
    id,
    input.projectId,
    input.workspaceId || null,
    input.label.slice(0, 80),
    input.agent ? input.agent.slice(0, 40) : null,
    prefix,
    hashAgentToken(raw),
    input.createdBy || null,
    now
  );
  return { id, token: raw, prefix, label: input.label.slice(0, 80), agent: input.agent || null, created_at: now };
}

export interface PublicAgentToken {
  id: string;
  label: string;
  agent: string | null;
  token_prefix: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

export async function listAgentTokens(projectId: string): Promise<PublicAgentToken[]> {
  const rows = await all<AgentTokenRow>(
    `SELECT * FROM agent_tokens WHERE project_id = ? ORDER BY datetime(created_at) DESC`,
    projectId
  );
  return rows.map((t) => ({ id: t.id, label: t.label, agent: t.agent, token_prefix: t.token_prefix, created_at: t.created_at, last_used_at: t.last_used_at, revoked_at: t.revoked_at }));
}

export async function revokeAgentToken(projectId: string, tokenId: string): Promise<boolean> {
  const t = await get<AgentTokenRow>(`SELECT * FROM agent_tokens WHERE id = ? AND project_id = ?`, tokenId, projectId);
  if (!t) return false;
  await run(`UPDATE agent_tokens SET revoked_at = ? WHERE id = ?`, nowIso(), tokenId);
  return true;
}

export interface VerifiedAgentToken {
  tokenId: string;
  project: Project;
  label: string;
  agent: string | null;
  firstUse: boolean;
}

/** Validate an agent bearer token and mark first use (which powers the onboarding "agent connected" state). */
export async function verifyAgentToken(raw: string): Promise<VerifiedAgentToken | null> {
  if (!raw || !raw.startsWith("sup_agt_")) return null;
  const hash = hashAgentToken(raw);
  const row = await get<AgentTokenRow>(`SELECT * FROM agent_tokens WHERE token_hash = ? AND revoked_at IS NULL`, hash);
  if (!row) return null;
  const project = await getProject(row.project_id);
  if (!project) return null;
  const now = nowIso();
  const firstUse = !row.last_used_at;
  await run(`UPDATE agent_tokens SET last_used_at = ? WHERE id = ?`, now, row.id);
  if (firstUse) {
    const label = row.label || row.agent || "Agent";
    await addEvent(project.id, "agent", label, `Agent connected: ${label}`, "First authenticated call through the Superior MCP server");
  }
  return { tokenId: row.id, project, label: row.label || row.agent || "Agent", agent: row.agent, firstUse };
}

// ───────────────────────────── Access resolution ─────────────────────────────

export interface ProjectAccess {
  project: Project;
  via: "user" | "demo" | "agent";
  user: AuthUser | null;
  agentLabel?: string;
}

export type AccessResult = { access: ProjectAccess; error?: undefined; status?: undefined } | { access?: undefined; error: string; status: number };

function bearerFrom(req: Request | null): string {
  if (!req) return "";
  const h = req.headers.get("authorization") || req.headers.get("Authorization") || "";
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : "";
}

/**
 * Resolve access to a project:
 *  - demo project (is_demo = 1): public (guests allowed)
 *  - agent bearer token (Authorization: Bearer sup_agt_…): token must belong to this project
 *  - signed-in user: must be owner/member of the project's workspace
 */
export async function resolveProject(req: Request | null, projectId: string): Promise<AccessResult> {
  const project = await getProject(projectId);
  if (!project) return { error: "Project not found", status: 404 };
  if (project.is_demo) {
    return { access: { project, via: "demo", user: null } };
  }
  const bearer = bearerFrom(req);
  if (bearer.startsWith("sup_agt_")) {
    const tok = await verifyAgentToken(bearer);
    if (tok && tok.project.id === project.id) {
      return { access: { project, via: "agent", user: null, agentLabel: tok.label } };
    }
    return { error: "Invalid agent token", status: 401 };
  }
  const user = await getAuthUser();
  if (!user) return { error: "Sign in required", status: 401 };
  if (project.workspace_id && (await isWorkspaceMember(project.workspace_id, user.id))) {
    return { access: { project, via: "user", user } };
  }
  return { error: "You do not have access to this project", status: 403 };
}

/** Project ids are globally unique slugs like p_ab12cd34. Bank ids are per-project and Hindsight-safe. */
export function newProjectIds(name: string): { id: string; slug: string; bankId: string } {
  const id = randId("p_", 5);
  const base = slugify(name);
  const slug = `${base}-${id.slice(-4)}`;
  const bankId = `proj-${id}-${base}`.slice(0, 80);
  return { id, slug, bankId };
}

/** Default demo project id re-exported for convenience. */
export const DEMO_PROJECT_ID = PROJECT_ID;

/** Ensure the current libSQL client has the multi-tenant schema (used by API routes after deploy). */
export async function dbReady(): Promise<void> {
  await getClient().execute("SELECT 1");
}
