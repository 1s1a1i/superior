import { NextResponse } from "next/server";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Reports which Supabase auth providers are enabled (so the login UI only offers working options). */
export async function GET() {
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: SUPABASE_ANON_KEY },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    const j = (await res.json()) as { external?: Record<string, boolean> };
    return NextResponse.json({ email: true, github: !!j.external?.github });
  } catch {
    return NextResponse.json({ email: true, github: false });
  }
}
