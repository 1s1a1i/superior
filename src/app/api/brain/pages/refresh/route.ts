import { NextResponse } from "next/server";
import { DEFAULT_BANK, hsListMentalModels, hsRefreshMentalModel } from "@/lib/hindsight";
import { addEvent, PROJECT_ID } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const id = body.id ? String(body.id) : "";
    let targets: { id: string; name: string }[] = [];
    if (id) {
      targets = [{ id, name: String(body.name || id) }];
    } else {
      const models = await hsListMentalModels(DEFAULT_BANK, { detail: "metadata" });
      targets = models.map((m) => ({ id: m.id, name: m.name }));
    }
    const refreshed: string[] = [];
    const failed: { id: string; error: string }[] = [];
    for (const t of targets) {
      try {
        await hsRefreshMentalModel(DEFAULT_BANK, t.id);
        refreshed.push(t.name);
      } catch (e) {
        failed.push({ id: t.id, error: e instanceof Error ? e.message.slice(0, 160) : String(e) });
      }
    }
    if (refreshed.length) {
      await addEvent(PROJECT_ID, "memory", String(body.actor || "Hindsight"), `Refreshed ${refreshed.length} living page${refreshed.length > 1 ? "s" : ""}`, refreshed.join(", "));
    }
    return NextResponse.json({ ok: failed.length === 0, refreshed, failed });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
