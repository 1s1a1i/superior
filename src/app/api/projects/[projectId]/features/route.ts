import { NextResponse } from "next/server";
import { authorizeProject } from "@/lib/api-auth";
import { getFeatures } from "@/lib/queries";
import { createFeature } from "@/lib/mutations";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  return NextResponse.json({ features: await getFeatures(projectId) });
}

export async function POST(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  try {
    const body = await req.json();
    const name = String(body.name || "").trim();
    if (!name) return NextResponse.json({ error: "name is required" }, { status: 400 });
    const feature = await createFeature(projectId, { ...body, name, actor: body.actor || a.ctx.actor });
    return NextResponse.json({ feature }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
