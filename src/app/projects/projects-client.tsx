"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BrainCircuit, Bug, GitBranch, ListTodo, LogOut, Plug, Plus, Sparkles } from "lucide-react";
import { timeAgo } from "@/lib/format";

interface ProjectCard {
  id: string;
  name: string;
  description: string;
  github_repo: string;
  created_at: string;
  tasks_total: number;
  tasks_done: number;
  errors_open: number;
  tokens_count: number;
}

export function ProjectsClient({
  user,
  workspace,
  workspaces,
  projects,
}: {
  user: { id: string; name: string; email: string };
  workspace: { id: string; name: string };
  workspaces: { id: string; name: string }[];
  projects: ProjectCard[];
}) {
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function logout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      /* ignore */
    }
    router.push("/");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-white text-[#171717]">
              <BrainCircuit className="size-[18px]" strokeWidth={2.2} />
            </span>
            <span className="text-[15px] font-semibold tracking-tight text-white">Superior</span>
          </Link>
          <div className="ml-auto flex items-center gap-3">
            <div className="hidden text-right leading-tight sm:block">
              <div className="text-[12.5px] font-medium text-neutral-200">{user.name}</div>
              <div className="text-[11px] text-neutral-500">{user.email}</div>
            </div>
            <button
              type="button"
              onClick={logout}
              disabled={loggingOut}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 text-[12.5px] text-neutral-300 transition-colors hover:bg-white/[0.06] hover:text-white"
            >
              <LogOut className="size-3.5" /> Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="text-[11.5px] font-medium uppercase tracking-[0.12em] text-neutral-500">Workspace</div>
            <h1 className="mt-1 text-[28px] font-semibold tracking-tight text-white">{workspace.name}</h1>
            <p className="mt-1.5 max-w-xl text-[13.5px] leading-relaxed text-neutral-400">
              Each project has its own repository, its own isolated Hindsight memory bank, its own living Pages and its own agent tokens.
            </p>
          </div>
          <Link
            href="/onboarding"
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-white px-4 text-[13.5px] font-medium text-[#171717] transition-colors hover:bg-neutral-200"
          >
            <Plus className="size-4" /> New project
          </Link>
        </div>

        {projects.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-white/[0.12] px-6 py-14 text-center">
            <div className="mx-auto flex size-11 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03] text-neutral-200">
              <GitBranch className="size-5" />
            </div>
            <h2 className="mt-4 text-[18px] font-semibold tracking-tight text-white">Create your first project brain</h2>
            <p className="mx-auto mt-2 max-w-md text-[13px] leading-relaxed text-neutral-400">
              Connect a GitHub repository (or start blank), let Superior ingest it into a dedicated Hindsight bank, then connect your
              coding agent over hosted MCP.
            </p>
            <Link
              href="/onboarding"
              className="mt-5 inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-white px-5 text-[13.5px] font-medium text-[#171717] transition-colors hover:bg-neutral-200"
            >
              <Plus className="size-4" /> New project
            </Link>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((p) => (
              <Link
                key={p.id}
                href={`/p/${p.id}`}
                className="group flex flex-col rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5 transition-colors hover:border-white/[0.2] hover:bg-white/[0.04]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="truncate text-[15.5px] font-semibold tracking-tight text-white">{p.name}</h2>
                    <div className="mt-0.5 flex items-center gap-1.5 truncate text-[11.5px] text-neutral-500">
                      <GitBranch className="size-3 shrink-0" /> {p.github_repo || "No repository connected"}
                    </div>
                  </div>
                  <span className="size-2 shrink-0 rounded-full bg-emerald-400" title="Ready" />
                </div>
                <p className="mt-3 line-clamp-2 min-h-[34px] text-[12.5px] leading-relaxed text-neutral-400">
                  {p.description || "Project brain ready."}
                </p>
                <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-3.5 text-[11.5px] text-neutral-400">
                  <span className="inline-flex items-center gap-1.5">
                    <ListTodo className="size-3.5 text-neutral-500" /> {p.tasks_done}/{p.tasks_total}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Bug className="size-3.5 text-neutral-500" /> {p.errors_open} open
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Plug className="size-3.5 text-neutral-500" /> {p.tokens_count} {p.tokens_count === 1 ? "agent" : "agents"}
                  </span>
                </div>
                <div className="mt-3 flex items-center justify-between text-[11px] text-neutral-500">
                  <span>created {timeAgo(p.created_at)}</span>
                  <span className="text-neutral-300 opacity-0 transition-opacity group-hover:opacity-100">Open dashboard →</span>
                </div>
              </Link>
            ))}
          </div>
        )}

        {workspaces.length > 1 && (
          <div className="mt-6 text-[12px] text-neutral-500">
            Workspaces you belong to: {workspaces.map((w) => w.name).join(" · ")}
          </div>
        )}

        <div className="mt-10 flex flex-col items-start justify-between gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] px-5 py-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <Sparkles className="size-4 text-neutral-400" />
            <div className="text-[12.5px] text-neutral-400">
              <span className="font-medium text-neutral-200">Just exploring?</span> Open the seeded public demo project — no account changes needed.
            </div>
          </div>
          <Link
            href="/p/proj_superior"
            className="inline-flex h-9 shrink-0 items-center rounded-lg border border-white/[0.12] px-3.5 text-[12.5px] font-medium text-neutral-100 transition-colors hover:bg-white/[0.06]"
          >
            Explore live demo
          </Link>
        </div>
      </main>
    </div>
  );
}
