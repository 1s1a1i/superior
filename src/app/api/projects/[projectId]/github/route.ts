import { NextResponse } from "next/server";
import { authorizeProject } from "@/lib/api-auth";
import { getGithubItems, getGithubMeta } from "@/lib/github";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  const [items, meta] = await Promise.all([getGithubItems(projectId), getGithubMeta(projectId)]);
  return NextResponse.json({
    items,
    meta: { ...meta, repo: a.ctx.project.github_repo || "", repo_url: a.ctx.project.repo_url || "" },
  });
}
