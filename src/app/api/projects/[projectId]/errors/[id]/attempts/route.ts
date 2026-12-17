import { NextResponse } from "next/server";
import { authorizeProject } from "@/lib/api-auth";
import { addAttempt } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request, { params }: { params: Promise<{ projectId: string; id: string }> }) {
  const { projectId, id } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  try {
    const body = await req.json();
    if (!body.approach) return NextResponse.json({ error: "approach is required" }, { status: 400 });
    const result = await addAttempt(id, { ...body, agent: body.agent || a.ctx.actor }, projectId);
    if (!result) return NextResponse.json({ error: "error case not found" }, { status: 404 });
    return NextResponse.json(result, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
