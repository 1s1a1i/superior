import { NextResponse } from "next/server";
import { ensureUserWorkspace, supabaseServer } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** OAuth / email-link callback: exchanges the auth code for a session cookie, then onboards. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const next = url.searchParams.get("next") || "/projects";
  if (code) {
    try {
      const supabase = await supabaseServer();
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      const user = data?.user;
      if (!error && user) {
        const meta = (user.user_metadata || {}) as Record<string, unknown>;
        await ensureUserWorkspace({
          id: user.id,
          email: user.email || "",
          name: String(meta.name || meta.full_name || meta.user_name || (user.email || "").split("@")[0] || "User"),
          avatar_url: (meta.avatar_url as string) || null,
        });
        return NextResponse.redirect(new URL(next, url.origin));
      }
    } catch {
      /* fall through to login with error */
    }
  }
  return NextResponse.redirect(new URL("/login?error=oauth_failed", url.origin));
}
