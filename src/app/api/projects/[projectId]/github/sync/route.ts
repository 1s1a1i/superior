import { NextResponse } from "next/server";
import { authorizeProject } from "@/lib/api-auth";
import { syncGitHub } from "@/lib/github";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  const result = await syncGitHub(projectId);
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}
