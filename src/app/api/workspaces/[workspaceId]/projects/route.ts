import { NextResponse } from "next/server";
import { addEvent, all, getProject, nowIso, run } from "@/lib/db";
import { getAuthUser, isWorkspaceMember, listProjects, newProjectIds } from "@/lib/auth";

export const dynamic = "force-dynamic";

const MAX_PROJECTS_PER_WORKSPACE = 10;

function parseRepo(input: unknown): string {
  const s = String(input || "").trim();
  if (!s) return "";
  const m = s.match(/github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#].*)?$/i) || s.match(/^([\w.-]+)\/([\w.-]+)$/);
  if (!m) return "";
  return `${m[1]}/${m[2]}`;
}

export async function POST(req: Request, { params }: { params: Promise<{ workspaceId: string }> }) {
  try {
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    const { workspaceId } = await params;
    if (!(await isWorkspaceMember(workspaceId, user.id))) {
      return NextResponse.json({ error: "You do not have access to this workspace" }, { status: 403 });
    }
    const existing = await all<{ id: string }>(`SELECT id FROM projects WHERE workspace_id = ?`, workspaceId);
    if (existing.length >= MAX_PROJECTS_PER_WORKSPACE) {
      return NextResponse.json({ error: `Workspace limit reached (${MAX_PROJECTS_PER_WORKSPACE} projects). Delete a project to add another.` }, { status: 400 });
    }

    const body = await req.json();
    const rawRepo = String(body.github_repo || "").trim();
    const repo = parseRepo(rawRepo);
    if (rawRepo && !repo) return NextResponse.json({ error: "Repository must look like owner/repo or a GitHub URL" }, { status: 400 });
    const name = String(body.name || (repo ? repo.split("/")[1] : "") || "").trim().slice(0, 80);
    if (!name) return NextResponse.json({ error: "Project name is required" }, { status: 400 });

    const { id, slug, bankId } = newProjectIds(name);
    const now = nowIso();
    const description = String(body.description || "").slice(0, 2000) || (repo ? `Project brain for ${repo}.` : `${name} project brain.`);
    const mission = `You are the shared engineering brain for ${name}. You remember its architecture, features, tasks, decisions, errors, failed debugging attempts, verified fixes, logs, GitHub issues and pull requests so any coding agent can pick up exactly where development stands and never repeat a known dead end.`;
    await run(
      `INSERT INTO projects (id, name, slug, tagline, description, repo_url, github_repo, bank_id, mission, created_at, workspace_id, is_demo, status, default_branch, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      name,
      slug,
      "",
      description,
      repo ? `https://github.com/${repo}` : "",
      repo,
      bankId,
      mission,
      now,
      workspaceId,
      0,
      "ready",
      String(body.default_branch || "main").slice(0, 40),
      user.id
    );
    await addEvent(id, "system", user.name, "Project created", repo ? `Connected repository ${repo}` : "Blank project — connect a repo in Settings anytime");
    const project = await getProject(id);
    const projects = await listProjects(workspaceId);
    return NextResponse.json({ project, projects }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
