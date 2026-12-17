import { NextResponse } from "next/server";
import { authorizeProject } from "@/lib/api-auth";
import { listErrors, logError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  const errors = await listErrors(projectId);
  return NextResponse.json({ errors });
}

export async function POST(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  try {
    const body = await req.json();
    if (!body.title && !body.message) {
      return NextResponse.json({ error: "title or message is required" }, { status: 400 });
    }
    const result = await logError({ ...body, agent: body.agent || a.ctx.actor }, projectId);
    return NextResponse.json(result, { status: result.existing ? 200 : 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
