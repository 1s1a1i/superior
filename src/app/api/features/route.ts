import { NextResponse } from "next/server";
import { addEvent, nowIso, nextId, PROJECT_ID, run } from "@/lib/db";
import { getFeatures } from "@/lib/queries";
import { fireAndForgetRetain, projectTags, featureDocumentText, DEFAULT_BANK } from "@/lib/hindsight";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ features: await getFeatures() });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const name = String(body.name || "").trim();
    if (!name) return NextResponse.json({ error: "name is required" }, { status: 400 });
    const id = await nextId("F-", "features", "id", 2);
    const now = nowIso();
    const status = ["planned", "in_progress", "beta", "shipped"].includes(body.status) ? body.status : "planned";
    const progress = Math.max(0, Math.min(100, Number(body.progress ?? 0)));
    const owner = String(body.owner || "Unassigned");
    const priority = String(body.priority || "P1");
    const component_id = String(body.component_id || "");
    const actor = String(body.actor || "Human");
    await run(
      `INSERT INTO features (id, project_id, name, description, status, progress, owner, priority, component_id, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
      id,
      PROJECT_ID,
      name.slice(0, 200),
      String(body.description || "").slice(0, 3000),
      status,
      progress,
      owner,
      priority,
      component_id,
      now
    );
    await addEvent(PROJECT_ID, "feature", actor, `Added feature ${id}`, `${name} (${status} ${progress}%)`);
    await fireAndForgetRetain(DEFAULT_BANK, [
      {
        content: featureDocumentText({ id, name, status, progress, owner, description: body.description }),
        context: `feature ${id}`,
        tags: projectTags("superior", "feature", ["status:" + status]),
        document_id: `feature-${id}`,
        metadata: { feature_id: id, kind: "feature" },
      },
    ]);
    return NextResponse.json({ feature: (await getFeatures()).find((f) => f.id === id) }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
