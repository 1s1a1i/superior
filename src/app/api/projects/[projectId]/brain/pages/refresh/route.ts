import { NextResponse } from "next/server";
import { authorizeProject } from "@/lib/api-auth";
import { hsListMentalModels, hsRefreshMentalModel } from "@/lib/hindsight";
import { addEvent } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  try {
    const body = await req.json().catch(() => ({}));
    const id = body.id ? String(body.id) : "";
    let targets: { id: string; name: string }[] = [];
    if (id) {
      targets = [{ id, name: String(body.name || id) }];
    } else {
      const models = await hsListMentalModels(a.ctx.bank, { detail: "metadata" });
      targets = models.map((m) => ({ id: m.id, name: m.name }));
    }
    const refreshed: string[] = [];
    const failed: { id: string; error: string }[] = [];
    for (const t of targets) {
      try {
        await hsRefreshMentalModel(a.ctx.bank, t.id);
        refreshed.push(t.name);
      } catch (e) {
        failed.push({ id: t.id, error: e instanceof Error ? e.message.slice(0, 160) : String(e) });
      }
    }
    if (refreshed.length) {
      await addEvent(
        projectId,
        "memory",
        String(body.actor || a.ctx.actor),
        `Refreshed ${refreshed.length} living page${refreshed.length > 1 ? "s" : ""}`,
        refreshed.join(", ")
      );
    }
    return NextResponse.json({ ok: failed.length === 0, refreshed, failed });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
