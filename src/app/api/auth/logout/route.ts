import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const supabase = await supabaseServer();
    await supabase.auth.signOut();
  } catch {
    /* clearing cookies below is enough for the client */
  }
  return NextResponse.json({ ok: true });
}
