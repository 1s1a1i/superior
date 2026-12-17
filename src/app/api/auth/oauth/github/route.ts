import { NextResponse } from "next/server";
import { SUPABASE_ANON_KEY, SUPABASE_URL, supabaseServer } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Starts GitHub OAuth via Supabase (only works if the GitHub provider is enabled in Supabase). */
export async function GET(req: Request) {
  try {
    const settings = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_ANON_KEY }, cache: "no-store" }).then((r) => r.json());
    if (!settings?.external?.github) {
      return NextResponse.redirect(new URL("/login?error=github_not_enabled", req.url));
    }
    const supabase = await supabaseServer();
    const origin = new URL(req.url).origin;
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "github",
      options: { redirectTo: `${origin}/auth/callback`, scopes: "read:user user:email" },
    });
    if (error || !data?.url) return NextResponse.redirect(new URL("/login?error=oauth_failed", req.url));
    return NextResponse.redirect(data.url);
  } catch {
    return NextResponse.redirect(new URL("/login?error=oauth_failed", req.url));
  }
}
