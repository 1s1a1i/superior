import { NextResponse } from "next/server";
import { authorizeProject } from "@/lib/api-auth";
import { getProject, run } from "@/lib/db";
import { ingestProject } from "@/lib/ingest";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Ingest the project's connected GitHub repository into its Hindsight bank and create the six
 * living Pages. Optionally pass `{ repo: "owner/repo" }` to connect/change the repo first.
 * Safe to call more than once.
 */
export async function POST(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  if (a.ctx.via === "agent") {
    return NextResponse.json({ error: "Repository ingestion is a human action; agent tokens cannot change project settings." }, { status: 403 });
  }
  try {
    const body = await req.json().catch(() => ({}));
    if (body?.repo !== undefined) {
      const raw = String(body.repo || "").trim();
      let repo = "";
      if (raw) {
        const m = raw.match(/github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#].*)?$/i) || raw.match(/^([\w.-]+)\/([\w.-]+)$/);
        if (!m) return NextResponse.json({ error: "Repository must look like owner/repo or a GitHub URL" }, { status: 400 });
        repo = `${m[1]}/${m[2]}`;
      }
      await run(`UPDATE projects SET github_repo = ?, repo_url = ? WHERE id = ?`, repo, repo ? `https://github.com/${repo}` : "", projectId);
    }
    const project = await getProject(projectId);
    if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 });
    const result = await ingestProject(projectId);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
