import { NextResponse } from "next/server";
import { PROJECT_ID, run } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Used by scripts/bootstrap-hindsight.mjs (local or remote) to mark queued memory mirrors as stored
 * once Hindsight has accepted the retained documents — no direct SQLite access required.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    if (body?.action === "mark_stored") {
      await run(`UPDATE memory_events SET status = 'stored' WHERE project_id = ? AND status != 'stored'`, PROJECT_ID);
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
