import Link from "next/link";
import { redirect } from "next/navigation";
import { BrainCircuit } from "lucide-react";
import { getAuthUser } from "@/lib/auth";
import { getProject, PROJECT_ID } from "@/lib/db";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

function safeNext(next: string | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//")) return "/projects";
  return next;
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; mode?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  const user = await getAuthUser();
  if (user) redirect(next);
  const demoExists = !!(await getProject(PROJECT_ID));

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="flex h-16 items-center px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-white text-[#171717]">
            <BrainCircuit className="size-[18px]" strokeWidth={2.2} />
          </span>
          <span className="text-[15px] font-semibold tracking-tight text-white">Superior</span>
        </Link>
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pb-16 pt-6 sm:items-center sm:pt-0">
        <div className="w-full max-w-[400px]">
          <div className="mb-6 text-center">
            <h1 className="text-[24px] font-semibold tracking-tight text-white">Your project workspace</h1>
            <p className="mt-1.5 text-[13px] leading-relaxed text-neutral-400">
              Sign in to create projects, connect repositories and link your coding agents over MCP.
            </p>
          </div>
          <LoginForm
            initialMode={sp.mode === "signup" ? "signup" : "login"}
            next={next}
            initialError={sp.error === "github_not_enabled" ? "GitHub sign-in is not enabled on this Supabase project yet — use email and password." : sp.error ? "Sign-in could not be completed. Try again." : ""}
          />
          {demoExists && (
            <div className="mt-5 rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-3 text-center text-[12.5px] text-neutral-400">
              Just looking around?{" "}
              <Link href={`/p/${PROJECT_ID}`} className="font-medium text-neutral-100 underline-offset-4 hover:underline">
                Explore the live demo
              </Link>{" "}
              — no account needed.
            </div>
          )}
          <div className="mt-6 text-center text-[11.5px] text-neutral-600">
            <Link href="/" className="transition-colors hover:text-neutral-400">← Back to home</Link>
          </div>
        </div>
      </main>
    </div>
  );
}
