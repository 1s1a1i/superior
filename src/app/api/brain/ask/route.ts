import { NextResponse } from "next/server";
import { DEFAULT_BANK, hsReflect } from "@/lib/hindsight";
import { addEvent, PROJECT_ID } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const query = String(body.query || "").trim();
    if (!query) return NextResponse.json({ error: "query is required" }, { status: 400 });
    const actor = String(body.actor || "Human");
    const r = await hsReflect(DEFAULT_BANK, query, {
      context: body.context ? String(body.context) : "Question asked from the Superior project brain dashboard",
      budget: body.budget || "low",
      max_tokens: body.max_tokens ? Number(body.max_tokens) : 900,
    });
    await addEvent(PROJECT_ID, "memory", actor, "Asked the brain", query.slice(0, 160));
    return NextResponse.json({ ok: true, answer: r.text || "", based_on: r.based_on || null, usage: r.usage || null });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e), answer: "" }, { status: 502 });
  }
}
