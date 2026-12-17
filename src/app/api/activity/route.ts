import { NextResponse } from "next/server";
import { getActivity, getMemoryEvents, getTasks, getComponents, getDecisions } from "@/lib/queries";
import { addEvent, getProject, nowIso, PROJECT_ID, run } from "@/lib/db";
import { DEFAULT_BANK, fireAndForgetRetain, projectTags } from "@/lib/hindsight";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") || 80)));
  const [events, memoryEvents, tasks, components, decisions] = await Promise.all([
    getActivity(limit),
    getMemoryEvents(limit),
    getTasks(),
    getComponents(),
    getDecisions(),
  ]);
  return NextResponse.json({ events, memoryEvents, tasks, components, decisions });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const title = String(body.title || "").trim();
    if (!title) return NextResponse.json({ error: "title is required" }, { status: 400 });
    const actor = String(body.actor || "Human");
    const detail = String(body.detail || "");
    const now = nowIso();
    await addEvent(PROJECT_ID, "agent", actor, title.slice(0, 240), detail.slice(0, 600));
    const tags = projectTags((await getProject())?.slug || "superior", "log", [`agent:${actor}`]);
    await run(
      `INSERT INTO memory_events (project_id, kind, ref_id, summary, status, tags, created_at) VALUES (?,?,?,?,?,?,?)`,
      PROJECT_ID,
      "log",
      "agent",
      `${actor}: ${title}`.slice(0, 200),
      "queued",
      JSON.stringify(tags),
      now
    );
    const enqueued = await fireAndForgetRetain(DEFAULT_BANK, [
      {
        content: `Progress log by ${actor}: ${title}${detail ? `\n${detail}` : ""}`,
        context: "agent progress log",
        tags,
        metadata: { actor, kind: "log" },
      },
    ]);
    await run(`UPDATE memory_events SET status = ? WHERE project_id = ? AND kind = 'log' AND ref_id = 'agent' AND status = 'queued'`, enqueued ? "stored" : "failed", PROJECT_ID);
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
