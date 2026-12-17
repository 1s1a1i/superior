import { NextResponse } from "next/server";
import { authorizeProject } from "@/lib/api-auth";
import { rememberMemory } from "@/lib/mutations";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  try {
    const body = await req.json();
    const content = String(body.content || "").trim();
    if (!content) return NextResponse.json({ error: "content is required" }, { status: 400 });
    const r = await rememberMemory(projectId, {
      content,
      context: body.context ? String(body.context) : undefined,
      actor: String(body.actor || a.ctx.actor),
      kind: String(body.kind || "memory"),
    });
    return NextResponse.json(r);
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
