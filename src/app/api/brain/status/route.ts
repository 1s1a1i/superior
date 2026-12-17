import { NextResponse } from "next/server";
import { DEFAULT_BANK, HINDSIGHT_URL, hsHealth, hsListMentalModels, hsListOperations, hsStats } from "@/lib/hindsight";
import { getMemoryEvents } from "@/lib/queries";
import { getDb, PROJECT_ID } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const health = await hsHealth();
  const [stats, models, ops] = health.ok
    ? await Promise.all([hsStats(DEFAULT_BANK), hsListMentalModels(DEFAULT_BANK, { detail: "content" }).catch(() => []), hsListOperations(DEFAULT_BANK, 8)])
    : [null, [], []];
  const memEvents = getMemoryEvents(500);
  const byStatus: Record<string, number> = {};
  for (const m of memEvents) byStatus[m.status] = (byStatus[m.status] || 0) + 1;
  const db = getDb();
  const row = db.prepare(`SELECT COUNT(*) AS c FROM memory_events WHERE project_id = ? AND status = 'stored'`).get(PROJECT_ID) as { c: number };
  return NextResponse.json({
    hindsight: { ok: health.ok, url: HINDSIGHT_URL, bank: DEFAULT_BANK, detail: health.detail || null },
    stats,
    operations: ops.slice(0, 6).map((o) => ({ id: o.id, type: o.type, status: o.status, created_at: o.created_at })),
    pages: models.map((m) => ({
      id: m.id,
      name: m.name,
      is_stale: !!m.is_stale,
      is_page: !!(m.is_page || m.is_knowledge_page),
      chars: (m.content || "").length,
      last_refreshed_at: m.last_refreshed_at || null,
      tags: m.tags || [],
    })),
    memory_events: { total: memEvents.length, stored: row.c, by_status: byStatus },
  });
}
