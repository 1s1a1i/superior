"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowUpRight,
  BrainCircuit,
  Bug,
  Check,
  ChevronsUpDown,
  GitBranch,
  LayoutDashboard,
  ListTodo,
  LogIn,
  LogOut,
  Menu,
  Plug,
  Plus,
  Scale,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useProject } from "@/components/project-context";

const NAV = [
  {
    section: "Project",
    items: [{ path: "/", label: "Overview", icon: LayoutDashboard }],
  },
  {
    section: "Intelligence",
    items: [
      { path: "/brain", label: "The Brain", icon: BrainCircuit },
      { path: "/decisions", label: "Decisions", icon: Scale },
      { path: "/errors", label: "Error Intelligence", icon: Bug },
    ],
  },
  {
    section: "Execution",
    items: [
      { path: "/work", label: "Work", icon: ListTodo },
      { path: "/github", label: "GitHub Pulse", icon: GitBranch },
    ],
  },
  {
    section: "Connect",
    items: [{ path: "/agents", label: "Agents & MCP", icon: Plug }],
  },
];

interface StatusPayload {
  hindsight: { ok: boolean; url: string; bank: string };
  project: { name: string; slug: string; repo: string; bank: string; is_demo?: boolean } | null;
  server: { api_url: string; mcp_path: string; control_plane_url: string; mcp_http_url?: string };
  stats: Record<string, unknown> | null;
  pages: { id: string; name: string; chars: number }[];
  memory_events: { total: number; stored: number };
}

interface MePayload {
  user: { id: string; email: string; name: string };
  workspace: { id: string; name: string };
  projects: { id: string; name: string; github_repo?: string; is_demo?: number }[];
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
  me,
  onNavigate,
  onLogout,
}: {
  pathname: string;
  status: StatusPayload | null;
  me: MePayload | null;
  onNavigate?: () => void;
  onLogout: () => void;
}) {
  const { projectId, projectName, isDemo, href } = useProject();
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const online = status?.hindsight?.ok ?? false;
  const memoryCount = status ? Math.max(num(status.stats?.total_nodes), status.memory_events?.stored || 0) : 0;
  const pageCount = status?.pages?.length || 0;
  const repo = status?.project?.repo || "";
  const controlPlaneUrl = status?.server?.control_plane_url || "https://ui.hindsight.ai";
  const close = () => {
    setSwitcherOpen(false);
    onNavigate?.();
  };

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

      {/* Workspace / project switcher */}
      <div className="relative mx-3 mb-2">
        <button
          type="button"
          onClick={() => setSwitcherOpen((v) => !v)}
          className="w-full rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2.5 text-left transition-colors hover:border-white/[0.12] hover:bg-white/[0.04]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[10.5px] font-medium uppercase tracking-[0.08em] text-neutral-500">
              {isDemo ? "Public demo workspace" : me?.workspace?.name || "Workspace"}
            </span>
            <ChevronsUpDown className="size-3 shrink-0 text-neutral-500" />
          </div>
          <div className="mt-0.5 flex items-center justify-between gap-2">
            <span className="truncate text-[13px] font-medium text-neutral-100">{projectName}</span>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/[0.07] px-1.5 py-0.5 text-[10px] text-neutral-400">
              <GitBranch className="size-2.5" /> main
            </span>
          </div>
          <div className="mt-0.5 truncate text-[11.5px] text-neutral-500">{repo || "Project memory bank"}</div>
        </button>

        {switcherOpen && (
          <>
            <button
              type="button"
              aria-label="Close project switcher"
              className="fixed inset-0 z-40 cursor-default"
              onClick={() => setSwitcherOpen(false)}
            />
            <div className="absolute left-0 right-0 z-50 mt-1 overflow-hidden rounded-xl border border-white/10 bg-[#161616] p-1.5 shadow-2xl shadow-black/50">
              {me && (
                <>
                  <div className="px-2 pb-1 pt-1 text-[10.5px] font-medium uppercase tracking-[0.08em] text-neutral-500">Your projects</div>
                  {me.projects.length === 0 && (
                    <div className="px-2 py-1.5 text-[12px] text-neutral-500">No projects yet.</div>
                  )}
                  {me.projects.map((p) => (
                    <Link
                      key={p.id}
                      href={`/p/${p.id}`}
                      onClick={close}
                      className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] text-neutral-300 transition-colors hover:bg-white/[0.06] hover:text-white"
                    >
                      <span className="truncate">{p.name}</span>
                      {p.id === projectId && <Check className="ml-auto size-3.5 shrink-0 text-emerald-400" />}
                    </Link>
                  ))}
                  <div className="my-1 h-px bg-white/[0.06]" />
                </>
              )}
              {isDemo && (
                <Link
                  href={`/p/${projectId}`}
                  onClick={close}
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] text-neutral-300 transition-colors hover:bg-white/[0.06] hover:text-white"
                >
                  <Sparkles className="size-3.5 text-neutral-500" /> Live demo project
                  <Check className="ml-auto size-3.5 shrink-0 text-emerald-400" />
                </Link>
              )}
              <Link
                href="/onboarding"
                onClick={close}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] text-neutral-300 transition-colors hover:bg-white/[0.06] hover:text-white"
              >
                <Plus className="size-3.5 text-neutral-500" /> New project
              </Link>
              <Link
                href="/projects"
                onClick={close}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] text-neutral-300 transition-colors hover:bg-white/[0.06] hover:text-white"
              >
                <LayoutDashboard className="size-3.5 text-neutral-500" /> All projects
              </Link>
            </div>
          </>
        )}
      </div>

      {/* Navigation */}
      <nav className="scroll-thin flex-1 overflow-y-auto px-3 pb-3">
        {NAV.map((group) => (
          <div key={group.section}>
            <div className="px-2.5 pb-1.5 pt-4 text-[11px] font-medium text-neutral-500">{group.section}</div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const target = href(item.path);
                const active =
                  item.path === "/"
                    ? pathname === `/p/${projectId}` || pathname === `/p/${projectId}/`
                    : pathname === target || pathname.startsWith(target + "/");
                const Icon = item.icon;
                return (
                  <Link
                    key={item.path}
                    href={target}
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
              ? `${memoryCount > 0 ? `${memoryCount} memories` : "bank " + (status?.hindsight.bank || "")} · ${pageCount} pages`
              : "Memory engine is not reachable right now."}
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

      {/* Account */}
      <div className="border-t border-sidebar-border px-4 py-3">
        {me ? (
          <div className="flex items-center gap-2.5">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-[11.5px] font-medium text-neutral-200">
              {(me.user.name || me.user.email || "U").slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-[12px] font-medium text-neutral-200">{me.user.name}</div>
              <div className="truncate text-[11px] text-neutral-500">{me.user.email}</div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              title="Sign out"
              aria-label="Sign out"
              className="rounded-md p-1.5 text-neutral-500 transition-colors hover:bg-white/[0.06] hover:text-white"
            >
              <LogOut className="size-3.5" />
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="text-[11.5px] leading-relaxed text-neutral-500">
              You&apos;re exploring the public demo. Sign in to create your own workspace and connect your agent.
            </div>
            <Link
              href="/login"
              className="flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-2 text-[12px] font-medium text-neutral-100 transition-colors hover:bg-white/[0.08]"
            >
              <LogIn className="size-3.5" /> Sign in
            </Link>
          </div>
        )}
      </div>
    </>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { projectId, api } = useProject();
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [me, setMe] = useState<MePayload | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const load = useCallback(() => {
    fetch(api("/brain/status"), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setStatus(d))
      .catch(() => {});
    fetch("/api/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && d.user) setMe(d);
        else setMe(null);
      })
      .catch(() => {});
  }, [api]);

  useEffect(() => {
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [load, pathname, projectId]);

  const logout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      /* ignore */
    }
    setMe(null);
    router.push("/");
    router.refresh();
  };

  const online = status?.hindsight?.ok ?? false;

  return (
    <div className="min-h-screen bg-background">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[260px] flex-col border-r border-sidebar-border bg-sidebar lg:flex">
        <SidebarBody pathname={pathname} status={status} me={me} onLogout={logout} />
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
            <SidebarBody
              pathname={pathname}
              status={status}
              me={me}
              onNavigate={() => setMobileOpen(false)}
              onLogout={logout}
            />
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
        <Link href={`/p/${projectId}`} className="flex items-center gap-2.5">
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
