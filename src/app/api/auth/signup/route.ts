import { NextResponse } from "next/server";
import { ensureUserWorkspace, supabaseAdmin, supabaseServer } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * Email + password sign-up. Uses the service role to create an already-confirmed user (no email
 * confirmation step needed for the hackathon flow) and immediately signs them in with cookies.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const name = String(body.name || "").trim() || email.split("@")[0];
    if (!email || !email.includes("@")) return NextResponse.json({ error: "Enter a valid email address" }, { status: 400 });
    if (password.length < 6) return NextResponse.json({ error: "Password must be at least 6 characters" }, { status: 400 });

    const admin = supabaseAdmin();
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name } });
    if (created.error || !created.data?.user) {
      const msg = created.error?.message || "Could not create account";
      const status = /already|registered|exists/i.test(msg) ? 409 : 400;
      return NextResponse.json({ error: status === 409 ? "An account with this email already exists — sign in instead." : msg }, { status });
    }

    const supabase = await supabaseServer();
    const signIn = await supabase.auth.signInWithPassword({ email, password });
    if (signIn.error || !signIn.data?.user) {
      return NextResponse.json({ error: signIn.error?.message || "Account created, but sign-in failed. Try signing in." }, { status: 400 });
    }
    await ensureUserWorkspace({ id: signIn.data.user.id, email, name, avatar_url: null });
    return NextResponse.json({ ok: true, user: { id: signIn.data.user.id, email, name } }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
