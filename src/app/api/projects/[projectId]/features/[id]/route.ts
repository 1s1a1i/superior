import { NextResponse } from "next/server";
import { authorizeProject } from "@/lib/api-auth";
import { updateFeature } from "@/lib/mutations";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, { params }: { params: Promise<{ projectId: string; id: string }> }) {
  const { projectId, id } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  try {
    const body = await req.json();
    const feature = await updateFeature(projectId, id, { ...body, actor: body.actor || a.ctx.actor });
    if (!feature) return NextResponse.json({ error: "feature not found" }, { status: 404 });
    return NextResponse.json({ feature });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
