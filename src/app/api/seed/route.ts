import { NextResponse } from "next/server";
import { seedDatabase } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const force = new URL(req.url).searchParams.get("force") === "1" || new URL(req.url).searchParams.get("force") === "true";
  const result = seedDatabase(force);
  return NextResponse.json(result);
}
