import { NextResponse } from "next/server";
import { listErrors, logError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  const errors = await listErrors();
  return NextResponse.json({ errors });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    if (!body.title && !body.message) {
      return NextResponse.json({ error: "title or message is required" }, { status: 400 });
    }
    const result = await logError(body);
    return NextResponse.json(result, { status: result.existing ? 200 : 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
