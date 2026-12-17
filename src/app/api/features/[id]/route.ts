import { NextResponse } from "next/server";
import { getDb, addEvent, nowIso, PROJECT_ID } from "@/lib/db";
import { getFeatures } from "@/lib/queries";
import { fireAndForgetRetain, projectTags, featureDocumentText, DEFAULT_BANK } from "@/lib/hindsight";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await req.json();
    const db = getDb();
    const cur = db.prepare(`SELECT * FROM features WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
    if (!cur) return NextResponse.json({ error: "feature not found" }, { status: 404 });
    const next = { ...cur };
    for (const k of ["name", "description", "status", "owner", "priority", "component_id"] as const) {
      if (body[k] !== undefined) next[k] = String(body[k]);
    }
    if (body.progress !== undefined) next.progress = Math.max(0, Math.min(100, Number(body.progress)));
    db.prepare(`UPDATE features SET name = ?, description = ?, status = ?, progress = ?, owner = ?, priority = ?, component_id = ?, updated_at = ? WHERE id = ?`).run(
      String(next.name),
      String(next.description || ""),
      String(next.status),
      Number(next.progress ?? 0),
      String(next.owner || "Unassigned"),
      String(next.priority || "P1"),
      String(next.component_id || ""),
      nowIso(),
      id
    );
    const actor = String(body.actor || "Human");
    addEvent(PROJECT_ID, "feature", actor, `Updated feature ${id}`, `${next.name} → ${next.status} (${next.progress}%)`);
    fireAndForgetRetain(DEFAULT_BANK, [
      {
        content: featureDocumentText({ id, name: String(next.name), status: String(next.status), progress: Number(next.progress ?? 0), owner: String(next.owner || ""), description: String(next.description || "") }),
        context: `feature ${id}`,
        tags: projectTags("superior", "feature", ["status:" + String(next.status)]),
        document_id: `feature-${id}`,
        metadata: { feature_id: id, kind: "feature" },
      },
    ]);
    return NextResponse.json({ feature: getFeatures().find((f) => f.id === id) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
