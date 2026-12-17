import { NextResponse } from "next/server";
import { getDb, addEvent, nowIso, PROJECT_ID, parseJson } from "@/lib/db";
import { getTasks } from "@/lib/queries";
import { fireAndForgetRetain, projectTags, taskDocumentText, DEFAULT_BANK } from "@/lib/hindsight";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await req.json();
    const db = getDb();
    const cur = db.prepare(`SELECT * FROM tasks WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
    if (!cur) return NextResponse.json({ error: "task not found" }, { status: 404 });
    const actor = String(body.actor || "Human");
    const next: Record<string, unknown> = { ...cur };
    for (const k of ["title", "description", "status", "priority", "assignee", "feature_id"] as const) {
      if (body[k] !== undefined) next[k] = String(body[k]);
    }
    if (Array.isArray(body.labels)) next.labels = JSON.stringify(body.labels.map(String));
    db.prepare(
      `UPDATE tasks SET title = ?, description = ?, status = ?, priority = ?, assignee = ?, labels = ?, feature_id = ?, updated_at = ? WHERE id = ?`
    ).run(
      String(next.title),
      String(next.description || ""),
      String(next.status),
      String(next.priority),
      String(next.assignee),
      String(next.labels || "[]"),
      String(next.feature_id || ""),
      nowIso(),
      id
    );
    const changed: string[] = [];
    if (body.status !== undefined && body.status !== cur.status) changed.push(`status ${cur.status} → ${body.status}`);
    if (body.assignee !== undefined && body.assignee !== cur.assignee) changed.push(`assignee → ${body.assignee}`);
    const verb = body.status === "done" && cur.status !== "done" ? `Completed ${id}` : `Updated ${id}`;
    addEvent(PROJECT_ID, "task", actor, verb, `${next.title}${changed.length ? ` (${changed.join(", ")})` : ""}`);
    const labels = parseJson<string[]>(next.labels, []);
    fireAndForgetRetain(DEFAULT_BANK, [
      {
        content: taskDocumentText({
          id,
          title: String(next.title),
          status: String(next.status),
          priority: String(next.priority),
          assignee: String(next.assignee),
          description: String(next.description || ""),
          labels,
        }),
        context: `task ${id}`,
        tags: projectTags("superior", "task", ["status:" + String(next.status)]),
        document_id: `task-${id}`,
        metadata: { task_id: id, kind: "task" },
      },
    ]);
    const task = getTasks().find((t) => t.id === id);
    return NextResponse.json({ task });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
