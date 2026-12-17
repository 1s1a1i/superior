import { NextResponse } from "next/server";
import { authorizeProject } from "@/lib/api-auth";
import { getActivity, getComponents, getDecisions, getMemoryEvents, getTasks } from "@/lib/queries";
import { logActivity } from "@/lib/mutations";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  const url = new URL(req.url);
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") || 80)));
  const [events, memoryEvents, tasks, components, decisions] = await Promise.all([
    getActivity(projectId, limit),
    getMemoryEvents(projectId, limit),
    getTasks(projectId),
    getComponents(projectId),
    getDecisions(projectId),
  ]);
  return NextResponse.json({ events, memoryEvents, tasks, components, decisions });
}

export async function POST(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  try {
    const body = await req.json();
    const title = String(body.title || "").trim();
    if (!title) return NextResponse.json({ error: "title is required" }, { status: 400 });
    const actor = String(body.actor || a.ctx.actor);
    await logActivity(projectId, { title, detail: String(body.detail || ""), actor });
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
