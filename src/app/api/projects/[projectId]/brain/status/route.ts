import path from "node:path";
import { NextResponse } from "next/server";
import { authorizeProject, publicBaseUrl } from "@/lib/api-auth";
import { HINDSIGHT_URL, hsHealth, hsListMentalModels, hsListOperations, hsStats } from "@/lib/hindsight";
import { getMemoryEvents } from "@/lib/queries";
import { get } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  const { project, bank, slug } = a.ctx;
  const health = await hsHealth();
  const [stats, models, ops, memEvents, storedRow] = await Promise.all([
    health.ok ? hsStats(bank) : Promise.resolve(null),
    health.ok ? hsListMentalModels(bank, { detail: "content" }).catch(() => []) : Promise.resolve([]),
    health.ok ? hsListOperations(bank, 8) : Promise.resolve([]),
    getMemoryEvents(projectId, 500),
    get<{ c: number }>(`SELECT COUNT(*) AS c FROM memory_events WHERE project_id = ? AND status = 'stored'`, projectId),
  ]);
  const byStatus: Record<string, number> = {};
  for (const m of memEvents) byStatus[m.status] = (byStatus[m.status] || 0) + 1;
  const apiUrl = publicBaseUrl();
  return NextResponse.json({
    hindsight: {
      ok: health.ok,
      url: HINDSIGHT_URL,
      bank,
      detail: health.detail || null,
      cloud: !!process.env.HINDSIGHT_API_KEY,
    },
    project: project
      ? { id: project.id, name: project.name, slug: project.slug, repo: project.github_repo, bank, is_demo: !!project.is_demo }
      : null,
    access: { via: a.ctx.via, is_demo: a.ctx.isDemo },
    // Runtime facts so UI snippets/links reflect the actual deployment instead of hardcoded paths.
    server: {
      api_url: apiUrl,
      mcp_http_url: `${apiUrl}/api/mcp`,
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
