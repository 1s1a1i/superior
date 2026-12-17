import { NextResponse } from "next/server";
import { addEvent, nowIso, nextId, PROJECT_ID, run } from "@/lib/db";
import { getDecisions } from "@/lib/queries";
import { DEFAULT_BANK, decisionDocumentText, hsRetain, projectTags } from "@/lib/hindsight";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  return NextResponse.json({ decisions: await getDecisions() });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const title = String(body.title || "").trim();
    if (!title) return NextResponse.json({ error: "title is required" }, { status: 400 });
    const id = await nextId("D-", "decisions");
    const now = nowIso();
    const status = ["accepted", "proposed", "superseded"].includes(body.status) ? body.status : "accepted";
    const decided_by = String(body.decided_by || body.actor || "Agent");
    const tags = Array.isArray(body.tags) ? body.tags.map(String) : [];
    await run(
      `INSERT INTO decisions (id, project_id, title, status, context, decision, consequences, alternatives, decided_by, decided_at, tags) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      PROJECT_ID,
      title.slice(0, 240),
      status,
      String(body.context || "").slice(0, 3000),
      String(body.decision || "").slice(0, 3000),
      String(body.consequences || "").slice(0, 3000),
      String(body.alternatives || "").slice(0, 2000),
      decided_by,
      now,
      JSON.stringify(tags)
    );
    await addEvent(PROJECT_ID, "decision", decided_by, `${status === "proposed" ? "Proposed" : "Recorded"} ${id}: ${title}`, body.decision ? String(body.decision).slice(0, 160) : "");
    const doc = { id, title, status, context: String(body.context || ""), decision: String(body.decision || ""), consequences: String(body.consequences || ""), alternatives: String(body.alternatives || ""), decided_by, decided_at: now };
    let memory: "stored" | "queued" | "failed" = "queued";
    try {
      await hsRetain(
        DEFAULT_BANK,
        [
          {
            content: decisionDocumentText(doc),
            context: `decision ${id}`,
            tags: projectTags("superior", "decision", ["status:" + status]),
            document_id: `decision-${id}`,
            metadata: { decision_id: id, kind: "decision", status },
          },
        ],
        { async: false, timeoutMs: 45_000 }
      );
      memory = "stored";
    } catch {
      memory = "failed";
    }
    await run(
      `INSERT INTO memory_events (project_id, kind, ref_id, summary, status, tags, created_at) VALUES (?,?,?,?,?,?,?)`,
      PROJECT_ID,
      "decision",
      id,
      `Decision ${id}: ${title}`,
      memory === "stored" ? "stored" : "failed",
      JSON.stringify(projectTags("superior", "decision")),
      now
    );
    return NextResponse.json({ decision: (await getDecisions()).find((d) => d.id === id), memory }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
