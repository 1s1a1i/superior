import { NextResponse } from "next/server";
import { authorizeProject, authorizeProjectOwner, publicBaseUrl } from "@/lib/api-auth";
import { listAgentTokens } from "@/lib/auth";
import { getProject, nowIso, run } from "@/lib/db";
import { getIngestStatus } from "@/lib/ingest";
import { deleteProjectData } from "@/lib/mutations";

export const dynamic = "force-dynamic";

function parseRepo(input: unknown): string {
  const s = String(input || "").trim();
  if (!s) return "";
  const m =
    s.match(/github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#].*)?$/i) ||
    s.match(/^([\w.-]+)\/([\w.-]+)$/);
  if (!m) return "";
  return `${m[1]}/${m[2]}`;
}

export async function GET(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  const canManage = a.ctx.via === "user" && !a.ctx.isDemo;
  const [tokens, ingest] = await Promise.all([
    canManage ? listAgentTokens(projectId) : Promise.resolve([]),
    getIngestStatus(projectId),
  ]);
  return NextResponse.json({
    project: a.ctx.project,
    access: { via: a.ctx.via, is_demo: a.ctx.isDemo, can_manage: canManage },
    tokens,
    ingest,
    base_url: publicBaseUrl(),
  });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const a = await authorizeProjectOwner(req, projectId);
  if (!a.ok) return a.response;
  try {
    const body = await req.json();
    const project = a.ctx.project;
    const sets: string[] = [];
    const args: unknown[] = [];
    const add = (col: string, val: unknown) => {
      sets.push(`${col} = ?`);
      args.push(val);
    };
    if (body.name !== undefined) {
      const name = String(body.name).trim().slice(0, 80);
      if (!name) return NextResponse.json({ error: "Project name cannot be empty" }, { status: 400 });
      add("name", name);
    }
    if (body.description !== undefined) add("description", String(body.description).slice(0, 2000));
    if (body.tagline !== undefined) add("tagline", String(body.tagline).slice(0, 200));
    if (body.github_repo !== undefined) {
      const raw = String(body.github_repo || "").trim();
      const repo = parseRepo(raw);
      if (raw && !repo) return NextResponse.json({ error: "Repository must look like owner/repo or a GitHub URL" }, { status: 400 });
      add("github_repo", repo);
      add("repo_url", repo ? `https://github.com/${repo}` : "");
    }
    if (body.default_branch !== undefined) add("default_branch", String(body.default_branch || "main").slice(0, 40) || "main");
    if (!sets.length) return NextResponse.json({ project });
    args.push(projectId);
    await run(`UPDATE projects SET ${sets.join(", ")} WHERE id = ?`, ...args);
    const updated = await getProject(projectId);
    await run(
      `INSERT INTO events (project_id, kind, actor, title, detail, created_at) VALUES (?,?,?,?,?,?)`,
      projectId,
      "system",
      a.user.name || "User",
      "Updated project settings",
      "",
      nowIso()
    );
    return NextResponse.json({ project: updated });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const a = await authorizeProjectOwner(req, projectId);
  if (!a.ok) return a.response;
  try {
    await deleteProjectData(projectId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
