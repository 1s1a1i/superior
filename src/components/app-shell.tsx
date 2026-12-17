"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  BrainCircuit,
  Bug,
  GitBranch,
  LayoutDashboard,
  ListTodo,
  Menu,
  Plug,
  Scale,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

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
      { href: "/github", label: "GitHub Pulse", icon: GitBranch },
    ],
  },
  {
    section: "Connect",
    items: [{ href: "/agents", label: "Agents & MCP", icon: Plug }],
  },
];

interface StatusPayload {
  hindsight: { ok: boolean; url: string; bank: string };
  project: { name: string; slug: string; repo: string; bank: string } | null;
  server: { api_url: string; mcp_path: string; control_plane_url: string };
  stats: Record<string, unknown> | null;
  pages: { id: string; name: string; chars: number }[];
  memory_events: { total: number; stored: number };
}

function num(v: unknown): number {
  return typeof v === "number" ? v : 0;
}

function Logo() {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-white text-[#171717]">
      <BrainCircuit className="size-[18px]" strokeWidth={2.2} />
    </span>
  );
}

function SidebarBody({
  pathname,
  status,
  onNavigate,
}: {
  pathname: string;
  status: StatusPayload | null;
  onNavigate?: () => void;
}) {
  const online = status?.hindsight?.ok ?? false;
  const memoryCount = status ? Math.max(num(status.stats?.total_nodes), status.memory_events?.stored || 0) : 0;
  const pageCount = status?.pages?.length || 0;
  const projectName = status?.project?.name || "Superior";
  const projectRepo = status?.project?.repo || "";
  const controlPlaneUrl = status?.server?.control_plane_url || "http://localhost:9999";

  return (
    <>
      {/* Brand */}
      <div className="flex items-center gap-3 px-5 pb-4 pt-5">
        <Logo />
        <div className="leading-tight">
          <div className="text-[15px] font-semibold tracking-tight text-white">Superior</div>
          <div className="text-[11px] text-neutral-500">Project intelligence</div>
        </div>
      </div>

      {/* Project */}
      <div className="mx-4 mb-3 rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-[13px] font-medium text-neutral-100">{projectName}</span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/[0.07] px-1.5 py-0.5 text-[10px] text-neutral-400">
            <GitBranch className="size-2.5" /> main
          </span>
        </div>
        <div className="mt-1 truncate text-[11.5px] text-neutral-500">{projectRepo || "Project memory bank"}</div>
      </div>

      {/* Navigation */}
      <nav className="scroll-thin flex-1 overflow-y-auto px-3 pb-4">
        {NAV.map((group) => (
          <div key={group.section}>
            <div className="px-2.5 pb-1.5 pt-4 text-[11px] font-medium text-neutral-500">{group.section}</div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const active =
                  item.href === "/" ? pathname === "/" : pathname === item.href || pathname.startsWith(item.href + "/");
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onNavigate}
                    className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-colors ${
                      active
                        ? "bg-white/[0.08] font-medium text-white"
                        : "text-neutral-400 hover:bg-white/[0.04] hover:text-neutral-100"
                    }`}
                  >
                    <Icon className={`size-4 shrink-0 ${active ? "text-white" : "text-neutral-500"}`} />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Memory status */}
      <div className="mt-auto px-3 pb-3">
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-[12px] font-medium text-neutral-200">
              <span className={`size-1.5 rounded-full ${online ? "bg-emerald-400" : "bg-rose-400"}`} />
              Hindsight
            </span>
            <span className="text-[11px] text-neutral-500">{online ? "Connected" : "Offline"}</span>
          </div>
          <div className="mt-1.5 text-[11.5px] leading-relaxed text-neutral-500">
            {online
              ? `${memoryCount > 0 ? `${memoryCount} memories` : "bank " + (status?.hindsight.bank || "superior")} · ${pageCount} pages`
              : "Memory engine is not reachable on :8888."}
          </div>
          <a
            href={controlPlaneUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-flex items-center gap-1 text-[11.5px] text-neutral-300 transition-colors hover:text-white"
          >
            Memory explorer <ArrowUpRight className="size-3" />
          </a>
        </div>
      </div>

      <div className="border-t border-sidebar-border px-5 py-3 text-[11px] leading-relaxed text-neutral-600">
        One project. One evolving brain. <span className="text-neutral-400">Any agent.</span>
      </div>
    </>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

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

  return (
    <div className="min-h-screen bg-background">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[260px] flex-col border-r border-sidebar-border bg-sidebar lg:flex">
        <SidebarBody pathname={pathname} status={status} />
      </aside>

      {/* Mobile drawer */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent
          side="left"
          showCloseButton={false}
          className="w-[280px] max-w-[85vw] gap-0 border-sidebar-border bg-sidebar p-0 sm:max-w-[280px]"
        >
          <SheetTitle className="sr-only">Superior navigation</SheetTitle>
          <div className="flex h-full flex-col">
            <SidebarBody pathname={pathname} status={status} onNavigate={() => setMobileOpen(false)} />
          </div>
        </SheetContent>
      </Sheet>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-white/[0.07] bg-background/90 px-3 backdrop-blur lg:hidden">
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation"
          className="-ml-1 text-neutral-300"
        >
          <Menu className="size-5" />
        </Button>
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex size-7 items-center justify-center rounded-lg bg-white text-[#171717]">
            <BrainCircuit className="size-4" strokeWidth={2.2} />
          </span>
          <span className="text-[14px] font-semibold tracking-tight text-white">Superior</span>
        </Link>
        <span className="ml-auto inline-flex items-center gap-1.5 text-[11.5px] text-neutral-400">
          <span className={`size-1.5 rounded-full ${online ? "bg-emerald-400" : "bg-rose-400"}`} />
          {online ? "Online" : "Offline"}
        </span>
      </header>

      {/* Main */}
      <main className="min-h-screen lg:ml-[260px]">
        <div className="mx-auto w-full max-w-[1240px] px-4 py-6 sm:px-6 sm:py-8 lg:px-10">{children}</div>
      </main>
    </div>
  );
}
