import { NextResponse } from "next/server";
import { addAttempt } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await req.json();
    if (!body.approach) return NextResponse.json({ error: "approach is required" }, { status: 400 });
    const result = await addAttempt(id, body);
    if (!result) return NextResponse.json({ error: "error case not found" }, { status: 404 });
    return NextResponse.json(result, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
