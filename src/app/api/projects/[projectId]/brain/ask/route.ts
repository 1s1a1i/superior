import { NextResponse } from "next/server";
import { authorizeProject } from "@/lib/api-auth";
import { hsReflect } from "@/lib/hindsight";
import { addEvent } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  try {
    const body = await req.json();
    const query = String(body.query || "").trim();
    if (!query) return NextResponse.json({ error: "query is required" }, { status: 400 });
    const actor = String(body.actor || a.ctx.actor);
    const r = await hsReflect(a.ctx.bank, query, {
      context: body.context ? String(body.context) : "Question asked from the Superior project brain dashboard",
      budget: body.budget || "low",
      max_tokens: body.max_tokens ? Number(body.max_tokens) : 900,
    });
    await addEvent(projectId, "memory", actor, "Asked the brain", query.slice(0, 160));
    return NextResponse.json({ ok: true, answer: r.text || "", based_on: r.based_on || null, usage: r.usage || null });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e), answer: "" }, { status: 502 });
  }
}
