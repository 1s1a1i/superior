import { NextResponse } from "next/server";
import { getActivity, getMemoryEvents, getTasks, getComponents } from "@/lib/queries";
import { getDecisions } from "@/lib/queries";
import { addEvent, getDb, getProject, nowIso, PROJECT_ID } from "@/lib/db";
import { DEFAULT_BANK, fireAndForgetRetain, projectTags } from "@/lib/hindsight";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") || 80)));
  return NextResponse.json({
    events: getActivity(limit),
    memoryEvents: getMemoryEvents(limit),
    tasks: getTasks(),
    components: getComponents(),
    decisions: getDecisions(),
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const title = String(body.title || "").trim();
    if (!title) return NextResponse.json({ error: "title is required" }, { status: 400 });
    const actor = String(body.actor || "Human");
    const detail = String(body.detail || "");
    const now = nowIso();
    addEvent(PROJECT_ID, "agent", actor, title.slice(0, 240), detail.slice(0, 600));
    const tags = projectTags(getProject()?.slug || "superior", "log", [`agent:${actor}`]);
    getDb()
      .prepare(`INSERT INTO memory_events (project_id, kind, ref_id, summary, status, tags, created_at) VALUES (?,?,?,?,?,?,?)`)
      .run(PROJECT_ID, "log", "agent", `${actor}: ${title}`.slice(0, 200), "queued", JSON.stringify(tags), now);
    fireAndForgetRetain(DEFAULT_BANK, [
      {
        content: `Progress log by ${actor}: ${title}${detail ? `\n${detail}` : ""}`,
        context: "agent progress log",
        tags,
        metadata: { actor, kind: "log" },
      },
    ]);
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
