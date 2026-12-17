import { NextResponse } from "next/server";
import { addEvent, nowIso, nextId, PROJECT_ID, run } from "@/lib/db";
import { getFeatures, getTasks } from "@/lib/queries";
import { fireAndForgetRetain, projectTags, taskDocumentText, DEFAULT_BANK } from "@/lib/hindsight";

export const dynamic = "force-dynamic";

export async function GET() {
  const [tasks, features] = await Promise.all([getTasks(), getFeatures()]);
  return NextResponse.json({ tasks, features });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const title = String(body.title || "").trim();
    if (!title) return NextResponse.json({ error: "title is required" }, { status: 400 });
    const id = await nextId("T-", "tasks");
    const now = nowIso();
    const status = ["backlog", "todo", "in_progress", "review", "done"].includes(body.status) ? body.status : "todo";
    const priority = ["P0", "P1", "P2"].includes(body.priority) ? body.priority : "P1";
    const assignee = String(body.assignee || "Unassigned");
    const actor = String(body.actor || body.assignee || "Human");
    const labels = Array.isArray(body.labels) ? body.labels.map(String) : [];
    const feature_id = body.feature_id ? String(body.feature_id) : "";
    await run(
      `INSERT INTO tasks (id, project_id, title, description, status, priority, assignee, labels, feature_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      PROJECT_ID,
      title.slice(0, 240),
      String(body.description || "").slice(0, 4000),
      status,
      priority,
      assignee,
      JSON.stringify(labels),
      feature_id,
      now,
      now
    );
    await addEvent(PROJECT_ID, "task", actor, `Created ${id}`, title);
    await fireAndForgetRetain(DEFAULT_BANK, [
      {
        content: taskDocumentText({ id, title, status, priority, assignee, description: body.description, labels }),
        context: `task ${id}`,
        tags: projectTags("superior", "task", ["status:" + status]),
        document_id: `task-${id}`,
        metadata: { task_id: id, kind: "task" },
      },
    ]);
    const task = (await getTasks()).find((t) => t.id === id);
    return NextResponse.json({ task }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
