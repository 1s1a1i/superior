import { NextResponse } from "next/server";
import { authorizeProject } from "@/lib/api-auth";
import { getFeatures, getTasks } from "@/lib/queries";
import { createTask } from "@/lib/mutations";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  const [tasks, features] = await Promise.all([getTasks(projectId), getFeatures(projectId)]);
  return NextResponse.json({ tasks, features });
}

export async function POST(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  try {
    const body = await req.json();
    const title = String(body.title || "").trim();
    if (!title) return NextResponse.json({ error: "title is required" }, { status: 400 });
    const task = await createTask(projectId, { ...body, title, actor: body.actor || a.ctx.actor });
    return NextResponse.json({ task }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
