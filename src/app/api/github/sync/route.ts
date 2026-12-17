import { NextResponse } from "next/server";
import { syncGitHub } from "@/lib/github";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST() {
  const result = await syncGitHub();
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}
