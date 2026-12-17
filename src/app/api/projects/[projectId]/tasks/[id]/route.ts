import { NextResponse } from "next/server";
import { authorizeProject } from "@/lib/api-auth";
import { updateTask } from "@/lib/mutations";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, { params }: { params: Promise<{ projectId: string; id: string }> }) {
  const { projectId, id } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  try {
    const body = await req.json();
    const task = await updateTask(projectId, id, { ...body, actor: body.actor || a.ctx.actor });
    if (!task) return NextResponse.json({ error: "task not found" }, { status: 404 });
    return NextResponse.json({ task });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
