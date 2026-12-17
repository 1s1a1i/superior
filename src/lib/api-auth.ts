import { NextResponse } from "next/server";
import { getAuthUser, isWorkspaceMember, resolveProject, type AuthUser } from "./auth";
import { getProject } from "./db";
import { DEFAULT_BANK } from "./hindsight";
import type { Project } from "./types";

export interface ProjectCtx {
  project: Project;
  projectId: string;
  bank: string;
  slug: string;
  via: "user" | "demo" | "agent";
  user: AuthUser | null;
  agentLabel?: string;
  isDemo: boolean;
  /** Default display name for writes made through this context. */
  actor: string;
}

export type Authorized = { ok: true; ctx: ProjectCtx } | { ok: false; response: NextResponse };

/**
 * Authorise access to a project-scoped API route.
 * - Public demo project: open (judges / "Explore live demo").
 * - Agent bearer token (`Authorization: Bearer sup_agt_…`): must belong to this project.
 * - Signed-in user: must belong to the project's workspace.
 */
export async function authorizeProject(req: Request, projectId: string): Promise<Authorized> {
  const r = await resolveProject(req, projectId);
  if (!r.access) {
    return { ok: false, response: NextResponse.json({ error: r.error || "Unauthorized" }, { status: r.status || 401 }) };
  }
  const a = r.access;
  const project = a.project;
  return {
    ok: true,
    ctx: {
      project,
      projectId: project.id,
      bank: project.bank_id || DEFAULT_BANK,
      slug: project.slug || project.id,
      via: a.via,
      user: a.user,
      agentLabel: a.agentLabel,
      isDemo: !!project.is_demo,
      actor: a.via === "user" ? a.user?.name || "User" : a.via === "agent" ? a.agentLabel || "Agent" : "Guest",
    },
  };
}

/** Human-only routes: must be signed in and a member of the project's workspace. */
export async function authorizeProjectOwner(
  req: Request,
  projectId: string
): Promise<{ ok: true; ctx: ProjectCtx; user: AuthUser } | { ok: false; response: NextResponse }> {
  const user = await getAuthUser();
  if (!user) return { ok: false, response: NextResponse.json({ error: "Sign in required" }, { status: 401 }) };
  const project = await getProject(projectId);
  if (!project) return { ok: false, response: NextResponse.json({ error: "Project not found" }, { status: 404 }) };
  if (project.is_demo) {
    return { ok: false, response: NextResponse.json({ error: "The demo project is read-only for settings. Create your own project to manage tokens and settings." }, { status: 403 }) };
  }
  if (!project.workspace_id || !(await isWorkspaceMember(project.workspace_id, user.id))) {
    return { ok: false, response: NextResponse.json({ error: "You do not have access to this project" }, { status: 403 }) };
  }
  return {
    ok: true,
    user,
    ctx: {
      project,
      projectId: project.id,
      bank: project.bank_id || DEFAULT_BANK,
      slug: project.slug || project.id,
      via: "user",
      user,
      isDemo: false,
      actor: user.name || "User",
    },
  };
}

/** Helper for human-only routes not scoped to a project yet (workspace/project creation). */
export async function requireUser(): Promise<{ ok: true; user: AuthUser } | { ok: false; response: NextResponse }> {
  const user = await getAuthUser();
  if (!user) return { ok: false, response: NextResponse.json({ error: "Sign in required" }, { status: 401 }) };
  return { ok: true, user };
}

/** Extract a bearer token from a request. */
export function bearerToken(req: Request): string {
  const h = req.headers.get("authorization") || "";
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : "";
}

/** Public base URL of this deployment (used for MCP snippets). */
export function publicBaseUrl(): string {
  if (process.env.SUPERIOR_API_URL) return process.env.SUPERIOR_API_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}
