"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BrainCircuit,
  Bug,
  ExternalLink,
  GitPullRequest,
  GitBranch,
  LayoutDashboard,
  ListTodo,
  Plug,
  Scale,
  Sparkles,
} from "lucide-react";

const NAV = [
  {
    section: "Project",
    items: [{ href: "/", label: "Overview", icon: LayoutDashboard }],
  },
  {
    section: "Intelligence",
    items: [
      { href: "/brain", label: "The Brain", icon: BrainCircuit },
      { href: "/decisions", label: "Decisions", icon: Scale },
      { href: "/errors", label: "Error Intelligence", icon: Bug },
    ],
  },
  {
    section: "Execution",
    items: [
      { href: "/work", label: "Work", icon: ListTodo },
      { href: "/github", label: "GitHub Pulse", icon: GitPullRequest },
    ],
  },
  {
    section: "Connect",
    items: [{ href: "/agents", label: "Agents & MCP", icon: Plug }],
  },
];

interface StatusPayload {
  hindsight: { ok: boolean; url: string; bank: string };
  stats: Record<string, unknown> | null;
  pages: { id: string; name: string; chars: number }[];
  memory_events: { total: number; stored: number };
}

function num(v: unknown): number {
  return typeof v === "number" ? v : 0;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [status, setStatus] = useState<StatusPayload | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () => {
      fetch("/api/brain/status")
        .then((r) => r.json())
        .then((d) => {
          if (alive) setStatus(d);
        })
        .catch(() => {});
    };
    load();
    const t = setInterval(load, 30_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [pathname]);

  const online = status?.hindsight?.ok ?? false;
  const memoryCount = status ? Math.max(num(status.stats?.total_nodes), status.memory_events?.stored || 0) : 0;
  const pageCount = status?.pages?.length || 0;

  return (
    <div className="flex min-h-screen w-full">
      {/* Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 flex w-[248px] flex-col border-r border-sidebar-border bg-sidebar/95 backdrop-blur">
        <div className="flex items-center gap-3 px-5 pb-4 pt-5">
          <div className="relative flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 shadow-lg shadow-indigo-500/25">
            <BrainCircuit className="size-5 text-white" strokeWidth={2.2} />
          </div>
          <div className="leading-tight">
            <div className="text-[17px] font-semibold tracking-tight text-white">Superior</div>
            <div className="text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground">Project intelligence</div>
          </div>
        </div>

        {/* Project chip */}
        <div className="mx-4 mb-3 rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="flex size-5 items-center justify-center rounded-md bg-emerald-500/15 text-emerald-300">
                <Sparkles className="size-3" />
              </span>
              <span className="text-[13px] font-medium text-foreground">Superior</span>
            </div>
            <span className="flex items-center gap-1 rounded-md bg-white/5 px-1.5 py-0.5 text-[10px] text-muted-foreground">
              <GitBranch className="size-2.5" /> main
            </span>
          </div>
          <div className="mt-1 truncate pl-7 text-[11px] text-muted-foreground">VishruthSai123/superior-brain</div>
        </div>

        <nav className="scroll-thin flex-1 overflow-y-auto px-3 pb-3">
          {NAV.map((group) => (
            <div key={group.section} className="mb-4">
              <div className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground/70">{group.section}</div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const active = item.href === "/" ? pathname === "/" : pathname === item.href || pathname.startsWith(item.href + "/");
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`group relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-colors ${
                        active
                          ? "bg-primary/15 font-medium text-white"
                          : "text-muted-foreground hover:bg-white/[0.04] hover:text-foreground"
                      }`}
                    >
                      {active && <span className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-primary" />}
                      <Icon className={`size-4 ${active ? "text-indigo-300" : "text-muted-foreground/80 group-hover:text-foreground"}`} />
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Hindsight status card */}
        <div className="mx-3 mb-3 rounded-xl border border-white/8 bg-white/[0.03] p-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-[12px] font-medium">
              <span className={`relative flex size-2 ${online ? "" : "opacity-80"}`}>
                {online && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />}
                <span className={`relative inline-flex size-2 rounded-full ${online ? "bg-emerald-400" : "bg-rose-400"}`} />
              </span>
              Hindsight memory
            </span>
            <span className={`text-[10px] font-medium ${online ? "text-emerald-300" : "text-rose-300"}`}>{online ? "ONLINE" : "OFFLINE"}</span>
          </div>
          <div className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
            {online ? (
              <>
                bank <span className="mono text-[10.5px] text-foreground/80">{status?.hindsight.bank || "superior"}</span> · {memoryCount > 0 ? `${memoryCount} memories` : "connected"} · {pageCount} pages
              </>
            ) : (
              <span>Start the local API on :8888 to enable recall, reflect and pages.</span>
            )}
          </div>
          <a
            href="http://localhost:9999"
            target="_blank"
            rel="noreferrer"
            className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-indigo-300 transition-colors hover:text-indigo-200"
          >
            Open Hindsight Control Plane <ExternalLink className="size-3" />
          </a>
        </div>

        <div className="border-t border-sidebar-border px-5 py-3 text-[10px] leading-relaxed text-muted-foreground/70">
          One project. One evolving brain. <span className="text-muted-foreground">Any agent.</span>
        </div>
      </aside>

      {/* Main */}
      <main className="bg-aurora ml-[248px] flex min-h-screen min-w-0 flex-1 flex-col">
        <div className="mx-auto w-full max-w-[1400px] flex-1 px-6 py-6 lg:px-8">{children}</div>
      </main>
    </div>
  );
}
