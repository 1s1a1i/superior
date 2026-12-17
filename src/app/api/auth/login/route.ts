import { NextResponse } from "next/server";
import { ensureUserWorkspace, supabaseServer } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!email || !password) return NextResponse.json({ error: "Email and password are required" }, { status: 400 });

    const supabase = await supabaseServer();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data?.user) {
      return NextResponse.json({ error: error?.message || "Invalid email or password" }, { status: 401 });
    }
    const meta = (data.user.user_metadata || {}) as Record<string, unknown>;
    const name = String(meta.name || email.split("@")[0]);
    await ensureUserWorkspace({ id: data.user.id, email, name, avatar_url: null });
    return NextResponse.json({ ok: true, user: { id: data.user.id, email, name } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
