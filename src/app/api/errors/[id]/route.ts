import { NextResponse } from "next/server";
import { getErrorDetail } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const error = await getErrorDetail(id);
  if (!error) return NextResponse.json({ error: "error case not found" }, { status: 404 });
  return NextResponse.json({ error });
}
