import { NextResponse } from "next/server";
import { getGithubItems, getGithubMeta } from "@/lib/github";
import { getProject } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const project = getProject();
  return NextResponse.json({
    items: getGithubItems(),
    meta: { ...getGithubMeta(), repo: project?.github_repo || "", repo_url: project?.repo_url || "" },
  });
}
