"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BrainCircuit,
  Bug,
  CheckCircle2,
  CircleAlert,
  Clock,
  GitBranch,
  LayoutDashboard,
  Plug,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  Workflow,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Markdown } from "@/components/markdown";
import { AgentAvatar, AgentPill, PageHeader, PriorityBadge, StatusBadge } from "@/components/ui-kit";
import { useProject } from "@/components/project-context";
import { timeAgo } from "@/lib/format";
import type { ActivityEvent, Component, Feature, Task } from "@/lib/types";

interface OverviewData {
  project: { name: string; tagline: string; description: string; bank_id: string; github_repo: string; repo_url: string };
  stats: {
    featuresShipped: number;
    featuresTotal: number;
    featuresAvgProgress: number;
    tasksDone: number;
    tasksTotal: number;
    tasksByStatus: Record<string, number>;
    errorsOpen: number;
    errorsInvestigating: number;
    errorsResolved: number;
    verifiedFixes: number;
    deadEnds: number;
    openIssues: number;
    openPRs: number;
    mergedPRs: number;
    memoryStored: number;
    memoryTotal: number;
  };
  focus: (Task & { feature_name?: string })[];
  openErrors: {
    id: string;
    title: string;
    status: string;
    severity: string;
    error_type: string;
    recurrence_count: number;
    attempts_count: number;
    dead_end_count: number;
    last_seen_at: string;
  }[];
  recentEvents: ActivityEvent[];
  components: Component[];
  features: Feature[];
  pages: { id: string; name: string; is_stale: boolean; last_refreshed_at: string | null; chars: number }[];
  agents: { name: string; actions: number; last_active: string }[];
  velocity: { day: string; label: string; done: number; memories: number; errors: number }[];
  github: { items: number; openIssues: number; openPRs: number; mergedPRs?: number; synced_at: string | null };
  hindsight: { ok: boolean; url: string; stats: Record<string, unknown> | null; bank: string };
}

interface PagesData {
  ok: boolean;
  pages: { id: string; name: string; content: string; is_stale: boolean; last_refreshed_at: string | null; is_page: boolean }[];
}

const chartConfig: ChartConfig = {
  memories: { label: "Memories captured", color: "var(--chart-1)" },
  done: { label: "Tasks completed", color: "var(--chart-2)" },
};

const COMPONENT_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  memory: BrainCircuit,
  backend: Server,
  intelligence: Bug,
  interface: Plug,
  frontend: LayoutDashboard,
  integration: GitBranch,
};

const EVENT_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  agent: Sparkles,
  error: CircleAlert,
  fix: ShieldCheck,
  memory: BrainCircuit,
  decision: Workflow,
  task: CheckCircle2,
  feature: Activity,
  github: GitBranch,
  system: Server,
};

function KpiCard({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Card className="py-0">
      <CardContent className="p-5">
        <div className="text-[12px] font-medium text-neutral-400">{label}</div>
        <div className="mt-2">{children}</div>
      </CardContent>
    </Card>
  );
}

export default function OverviewPage() {
  const { api, href } = useProject();
  const [data, setData] = useState<OverviewData | null>(null);
  const [pages, setPages] = useState<PagesData | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [o, p] = await Promise.all([
        fetch(api("/overview"), { cache: "no-store" }).then((r) => r.json()),
        fetch(api("/brain/pages"), { cache: "no-store" }).then((r) => r.json()),
      ]);
      if (o.error) throw new Error(o.error);
      setData(o);
      setPages(p);
    } catch (e) {
      toast.error("Failed to load overview: " + (e instanceof Error ? e.message : String(e)));
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  async function syncGithub() {
    setSyncing(true);
    try {
      const res = await fetch(api("/github/sync"), { method: "POST" });
      const j = await res.json();
      if (j.ok) {
        toast.success(j.message || "GitHub synced");
        load();
      } else {
        toast.error(j.error || "GitHub sync failed");
      }
    } catch (e) {
      toast.error("GitHub sync failed: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setSyncing(false);
    }
  }

  async function refreshPages() {
    setRefreshing(true);
    try {
      const res = await fetch(api("/brain/pages/refresh"), { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const j = await res.json();
      if (j.refreshed?.length) toast.success(`Refreshing ${j.refreshed.length} page${j.refreshed.length > 1 ? "s" : ""} from memory…`);
      else toast.error("No pages to refresh — check Hindsight");
      setTimeout(load, 4000);
    } catch (e) {
      toast.error("Refresh failed: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setRefreshing(false);
    }
  }

  if (!data) {
    return (
      <div className="space-y-6">
        <div className="space-y-3">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-9 w-56" />
          <Skeleton className="h-4 w-full max-w-xl" />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 min-[1400px]:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
          <Skeleton className="h-80 rounded-xl xl:col-span-2" />
          <Skeleton className="h-80 rounded-xl" />
        </div>
      </div>
    );
  }

  const s = data.stats;
  const brief = pages?.pages?.find((p) => /project brief|brief|overview/i.test(p.name) && p.content) || pages?.pages?.find((p) => p.content);
  const taskPct = Math.round((s.tasksDone / Math.max(1, s.tasksTotal)) * 100);

  return (
    <div>
      <PageHeader
        eyebrow="Project intelligence"
        title={data.project.name}
        subtitle={`${data.project.tagline ? `${data.project.tagline} ` : ""}Every agent reads from and writes to one Hindsight-powered brain — architecture, tasks, decisions, errors and verified fixes stay in sync.`}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={syncGithub} disabled={syncing}>
              <RefreshCw className={`size-3.5 ${syncing ? "animate-spin" : ""}`} /> {syncing ? "Syncing…" : "Sync GitHub"}
            </Button>
            <Button size="sm" nativeButton={false} render={<Link href={href("/brain")} />}>
              <Sparkles className="size-3.5" /> Ask the Brain
            </Button>
          </>
        }
      />

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 min-[1400px]:grid-cols-4">
        <KpiCard label="Features shipped">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[28px] font-semibold leading-none tracking-tight text-white">{s.featuresShipped}</span>
            <span className="text-[13px] text-neutral-500">/ {s.featuresTotal} features</span>
          </div>
          <Progress value={s.featuresAvgProgress} className="mt-3.5 h-1.5" />
          <div className="mt-2.5 text-[12px] text-neutral-500">
            {s.featuresAvgProgress}% average completion · {data.features.filter((f) => f.status === "in_progress").length} in progress
          </div>
        </KpiCard>

        <KpiCard label="Tasks complete">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[28px] font-semibold leading-none tracking-tight text-white">{s.tasksDone}</span>
            <span className="text-[13px] text-neutral-500">/ {s.tasksTotal} tasks</span>
          </div>
          <Progress value={taskPct} className="mt-3.5 h-1.5" />
          <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-neutral-500">
            <span>{s.tasksByStatus.in_progress || 0} in progress</span>
            <span className="text-neutral-700">·</span>
            <span>{s.tasksByStatus.review || 0} in review</span>
            <span className="text-neutral-700">·</span>
            <span>{s.tasksByStatus.todo || 0} todo</span>
          </div>
        </KpiCard>

        <KpiCard label="Error intelligence">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[28px] font-semibold leading-none tracking-tight text-white">{s.verifiedFixes}</span>
            <span className="text-[13px] text-neutral-500">verified fixes</span>
          </div>
          <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
            <StatusBadge status="open" label={`${s.errorsOpen} open`} />
            <StatusBadge status="investigating" label={`${s.errorsInvestigating} investigating`} />
            <StatusBadge status="resolved" label={`${s.errorsResolved} resolved`} />
          </div>
          <div className="mt-2.5 text-[12px] text-neutral-500">{s.deadEnds} dead ends remembered — agents skip them</div>
        </KpiCard>

        <KpiCard label="Hindsight memory">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[28px] font-semibold leading-none tracking-tight text-white">
              {Math.max(s.memoryStored, Number(data.hindsight.stats?.total_nodes || 0))}
            </span>
            <span className="text-[13px] text-neutral-500">memories in {data.hindsight.bank}</span>
          </div>
          <div className="mt-3.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]">
            <span className="inline-flex items-center gap-1.5 text-neutral-300">
              <span className={`size-1.5 rounded-full ${data.hindsight.ok ? "bg-emerald-400" : "bg-rose-400"}`} />
              {data.hindsight.ok ? "Hindsight online" : "Hindsight offline"}
            </span>
            <span className="text-neutral-700">·</span>
            <span className="text-neutral-500">{data.pages.length} living pages</span>
          </div>
          <div className="mt-2.5 text-[12px] text-neutral-500">
            {s.memoryStored} of {s.memoryTotal} project writes mirrored
          </div>
        </KpiCard>
      </div>

      {/* Brief + focus */}
      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
            <div>
              <div className="mb-1 flex flex-wrap items-center gap-2 text-[11px] font-medium uppercase tracking-[0.12em] text-neutral-500">
                <BrainCircuit className="size-3.5" /> Living page · Hindsight
                {(brief?.last_refreshed_at || brief) && (
                  <span className="normal-case tracking-normal text-neutral-500">· refreshed {timeAgo(brief?.last_refreshed_at)}</span>
                )}
              </div>
              <h2 className="text-[16px] font-semibold tracking-tight text-white">{brief?.name || "Project Brief"}</h2>
            </div>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="xs" onClick={refreshPages} disabled={refreshing}>
                <RefreshCw className={`size-3 ${refreshing ? "animate-spin" : ""}`} /> Refresh
              </Button>
              <Button variant="ghost" size="xs" nativeButton={false} render={<Link href={href("/brain")} />} className="text-neutral-200 hover:text-white">
                Open Brain <ArrowUpRight className="size-3" />
              </Button>
            </div>
          </div>
          <div className="scroll-thin mt-3 max-h-[340px] overflow-y-auto px-5 pb-5">
            {brief ? (
              <Markdown>{brief.content}</Markdown>
            ) : (
              <div className="flex flex-col items-start gap-2 py-8 text-[13px] text-neutral-400">
                <span className="inline-flex items-center gap-2 text-neutral-200">
                  <Sparkles className="size-4" /> {data.hindsight.ok ? "Hindsight is synthesising the Project Brief from memory…" : "Hindsight is offline — start the memory engine on :8888."}
                </span>
                <span className="max-w-lg text-[12.5px] leading-relaxed text-neutral-500">
                  Living pages are written by Hindsight from consolidated observations (architecture, decisions, error playbooks) and rewritten automatically as the project learns.
                </span>
              </div>
            )}
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between px-5 pt-5">
            <div>
              <h2 className="text-[15px] font-semibold tracking-tight text-white">Current focus</h2>
              <p className="mt-0.5 text-[12px] text-neutral-500">What the agents are moving right now</p>
            </div>
            <Button variant="ghost" size="xs" nativeButton={false} render={<Link href={href("/work")} />}>
              Board <ArrowRight className="size-3" />
            </Button>
          </div>
          <div className="mt-2 px-5 pb-3">
            {data.focus.length === 0 && (
              <div className="py-10 text-center text-[12.5px] text-neutral-500">Nothing in flight — pick something from the backlog.</div>
            )}
            <div className="divide-y divide-white/[0.06]">
              {data.focus.slice(0, 5).map((t) => (
                <div key={t.id} className="py-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="mono text-[11px] text-neutral-500">{t.id}</span>
                      <PriorityBadge priority={t.priority} />
                    </div>
                    <StatusBadge status={t.status} />
                  </div>
                  <div className="mt-1.5 text-[13px] font-medium leading-snug text-neutral-100">{t.title}</div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <AgentPill name={t.assignee || "Unassigned"} />
                    <span className="truncate text-[11px] text-neutral-500">{t.feature_name || ""}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>

      {/* Momentum + errors/agents */}
      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
            <div>
              <h2 className="text-[15px] font-semibold tracking-tight text-white">Momentum</h2>
              <p className="mt-0.5 text-[12px] text-neutral-500">Knowledge captured into Hindsight vs. tasks completed — last 7 days</p>
            </div>
            <div className="flex items-center gap-3 text-[11.5px] text-neutral-400">
              <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-[var(--chart-1)]" /> Memories</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-[var(--chart-2)]" /> Tasks done</span>
            </div>
          </div>
          <div className="px-3 pb-4 pt-3 sm:px-5">
            <ChartContainer config={chartConfig} className="h-[220px] w-full">
              <BarChart data={data.velocity} barGap={4}>
                <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} fontSize={11} stroke="#8a8a8a" />
                <YAxis tickLine={false} axisLine={false} width={24} fontSize={11} allowDecimals={false} stroke="#8a8a8a" />
                <ChartTooltip cursor={{ fill: "rgba(255,255,255,0.04)" }} content={<ChartTooltipContent />} />
                <Bar dataKey="memories" fill="var(--color-memories)" radius={[4, 4, 0, 0]} maxBarSize={24} />
                <Bar dataKey="done" fill="var(--color-done)" radius={[4, 4, 0, 0]} maxBarSize={24} />
              </BarChart>
            </ChartContainer>
          </div>
        </Card>

        <div className="space-y-3">
          <Card>
            <div className="flex items-center justify-between px-5 pt-5">
              <h2 className="text-[15px] font-semibold tracking-tight text-white">Open error cases</h2>
              <Button variant="ghost" size="xs" nativeButton={false} render={<Link href={href("/errors")} />}>
                All cases <ArrowRight className="size-3" />
              </Button>
            </div>
            <div className="mt-1 px-5 pb-3">
              {data.openErrors.length === 0 && <div className="py-6 text-center text-[12.5px] text-neutral-500">No open errors — brain is clean.</div>}
              <div className="divide-y divide-white/[0.06]">
                {data.openErrors.slice(0, 3).map((e) => (
                  <Link key={e.id} href={href(`/errors/${e.id}`)} className="group block py-3 transition-colors">
                    <div className="flex items-center justify-between gap-2">
                      <span className="mono text-[11px] text-neutral-500">{e.id}</span>
                      <div className="flex items-center gap-1.5">
                        <StatusBadge status={e.severity} />
                        <StatusBadge status={e.status} />
                      </div>
                    </div>
                    <div className="mt-1.5 line-clamp-2 text-[13px] font-medium leading-snug text-neutral-100 group-hover:text-white">{e.title}</div>
                    <div className="mt-1.5 text-[11.5px] text-neutral-500">
                      {e.attempts_count} attempt{e.attempts_count === 1 ? "" : "s"} · {e.dead_end_count} dead end{e.dead_end_count === 1 ? "" : "s"} · recurred ×{e.recurrence_count}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </Card>

          <Card>
            <div className="px-5 pt-5">
              <h2 className="text-[15px] font-semibold tracking-tight text-white">Agents in sync</h2>
            </div>
            <div className="mt-2 px-5 pb-4">
              {data.agents.slice(0, 5).map((a) => (
                <div key={a.name} className="flex items-center justify-between py-2">
                  <AgentPill name={a.name} />
                  <div className="text-right">
                    <div className="text-[12px] text-neutral-300">{a.actions} actions</div>
                    <div className="text-[11px] text-neutral-500">{timeAgo(a.last_active)}</div>
                  </div>
                </div>
              ))}
              <Link
                href={href("/agents")}
                className="mt-2 flex items-center justify-center gap-1.5 rounded-full border border-white/[0.08] py-2 text-[12px] text-neutral-300 transition-colors hover:border-white/20 hover:text-white"
              >
                Connect another agent <ArrowRight className="size-3" />
              </Link>
            </div>
          </Card>
        </div>
      </div>

      {/* Architecture */}
      <div className="mt-8">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-semibold tracking-tight text-white">Architecture at a glance</h2>
            <p className="mt-0.5 text-[12.5px] text-neutral-500">The components agents are told about the moment they connect.</p>
          </div>
          <span className="rounded-full border border-white/[0.08] px-2.5 py-1 text-[11px] text-neutral-400">{data.components.length} components</span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 min-[1400px]:grid-cols-3">
          {data.components.map((c) => {
            const Icon = COMPONENT_ICONS[c.kind] || Server;
            return (
              <Card key={c.id} className="py-0">
                <CardContent className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <Icon className="size-4 shrink-0 text-neutral-400" />
                      <div className="text-[13.5px] font-semibold text-neutral-100">{c.name}</div>
                    </div>
                    <span className="mt-0.5 inline-flex shrink-0 items-center gap-1.5 text-[11px] text-neutral-500">
                      <span className={`size-1.5 rounded-full ${c.status === "running" ? "bg-emerald-400" : "bg-sky-400"}`} /> {c.status}
                    </span>
                  </div>
                  <p className="mt-2.5 text-[12.5px] leading-relaxed text-neutral-400">{c.description}</p>
                  <div className="mono mt-3 text-[11px] leading-relaxed text-neutral-500">{c.tech}</div>
                  <div className="mono mt-1 text-[10.5px] text-neutral-600">{c.id} · {c.kind}</div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Activity */}
      <div className="mt-8">
        <Card>
          <div className="flex items-center justify-between px-5 pt-5">
            <h2 className="text-[15px] font-semibold tracking-tight text-white">Recent activity</h2>
            <span className="inline-flex items-center gap-1.5 text-[11.5px] text-neutral-500">
              <Clock className="size-3" /> live from the event log
            </span>
          </div>
          <div className="mt-1 grid grid-cols-1 gap-x-8 px-5 pb-3 md:grid-cols-2">
            {data.recentEvents.map((ev) => {
              const Icon = EVENT_ICONS[ev.kind] || Server;
              return (
                <div key={ev.id} className="flex items-start gap-3 border-b border-white/[0.06] py-3 last:border-0">
                  <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.05] text-neutral-300">
                    <Icon className="size-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[12.5px] font-medium text-neutral-100">{ev.title}</span>
                      <span className="shrink-0 text-[11px] text-neutral-500">{timeAgo(ev.created_at)}</span>
                    </div>
                    <div className="truncate text-[12px] text-neutral-500">{ev.detail}</div>
                  </div>
                  <div className="mt-0.5 shrink-0">
                    <AgentAvatar name={ev.actor || "System"} />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    </div>
  );
}
