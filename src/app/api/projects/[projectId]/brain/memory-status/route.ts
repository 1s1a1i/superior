import { NextResponse } from "next/server";
import { run } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Used by scripts/bootstrap-hindsight.mjs to mark queued memory mirrors as stored once Hindsight
 * has accepted the retained documents — no direct SQLite access required.
 */
export async function POST(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await params;
    const body = await req.json().catch(() => ({}));
    if (body?.action === "mark_stored") {
      await run(`UPDATE memory_events SET status = 'stored' WHERE project_id = ? AND status != 'stored'`, projectId);
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
