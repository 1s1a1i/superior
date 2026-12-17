import path from "node:path";
import { NextResponse } from "next/server";
import { DEFAULT_BANK, HINDSIGHT_URL, hsHealth, hsListMentalModels, hsListOperations, hsStats } from "@/lib/hindsight";
import { getMemoryEvents } from "@/lib/queries";
import { get, getProject, PROJECT_ID } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const health = await hsHealth();
  const [stats, models, ops, memEvents, storedRow, project] = await Promise.all([
    health.ok ? hsStats(DEFAULT_BANK) : Promise.resolve(null),
    health.ok ? hsListMentalModels(DEFAULT_BANK, { detail: "content" }).catch(() => []) : Promise.resolve([]),
    health.ok ? hsListOperations(DEFAULT_BANK, 8) : Promise.resolve([]),
    getMemoryEvents(500),
    get<{ c: number }>(`SELECT COUNT(*) AS c FROM memory_events WHERE project_id = ? AND status = 'stored'`, PROJECT_ID),
    getProject(),
  ]);
  const byStatus: Record<string, number> = {};
  for (const m of memEvents) byStatus[m.status] = (byStatus[m.status] || 0) + 1;
  return NextResponse.json({
    hindsight: {
      ok: health.ok,
      url: HINDSIGHT_URL,
      bank: DEFAULT_BANK,
      detail: health.detail || null,
      cloud: !!process.env.HINDSIGHT_API_KEY,
    },
    project: project
      ? { name: project.name, slug: project.slug, repo: project.github_repo, bank: project.bank_id }
      : null,
    // Runtime facts so UI snippets/links reflect the actual deployment instead of hardcoded paths.
    server: {
      api_url:
        process.env.SUPERIOR_API_URL ||
        (process.env.VERCEL_PROJECT_PRODUCTION_URL
          ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
          : process.env.VERCEL_URL
            ? `https://${process.env.VERCEL_URL}`
            : "http://localhost:3000"),
      mcp_path: path.join(process.cwd(), "mcp", "server.mjs").replace(/\\/g, "/"),
      control_plane_url:
        process.env.HINDSIGHT_CP_URL ||
        (process.env.HINDSIGHT_API_KEY ? "https://ui.hindsight.ai" : "http://localhost:9999"),
    },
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
    memory_events: { total: memEvents.length, stored: Number(storedRow?.c || 0), by_status: byStatus },
  });
}
