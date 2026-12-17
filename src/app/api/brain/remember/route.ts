import { NextResponse } from "next/server";
import { DEFAULT_BANK, hsRetain, projectTags } from "@/lib/hindsight";
import { addEvent, getProject, nowIso, PROJECT_ID, run } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const content = String(body.content || "").trim();
    if (!content) return NextResponse.json({ error: "content is required" }, { status: 400 });
    const actor = String(body.actor || "Human");
    const kind = String(body.kind || "memory");
    const project = await getProject();
    const tags = projectTags(project?.slug || "superior", kind, ["source:dashboard"]);
    const r = await hsRetain(
      DEFAULT_BANK,
      [{ content: content.slice(0, 8000), context: String(body.context || "manual note from dashboard"), tags, metadata: { kind, actor } }],
      { async: false, timeoutMs: 60_000 }
    );
    await addEvent(PROJECT_ID, "memory", actor, "Added a memory to the brain", content.slice(0, 140));
    await run(
      `INSERT INTO memory_events (project_id, kind, ref_id, summary, status, tags, created_at) VALUES (?,?,?,?,?,?,?)`,
      PROJECT_ID,
      kind,
      "manual",
      content.slice(0, 140),
      "stored",
      JSON.stringify(tags),
      nowIso()
    );
    return NextResponse.json({ ok: true, result: r });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
