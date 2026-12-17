import { NextResponse } from "next/server";
import { searchErrors } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q") || "";
  return NextResponse.json(await searchErrors(q));
}
