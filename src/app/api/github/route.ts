import { NextResponse } from "next/server";
import { getGithubItems, getGithubMeta } from "@/lib/github";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ items: getGithubItems(), meta: getGithubMeta() });
}
