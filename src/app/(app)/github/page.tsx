"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { CircleDot, CircleCheck, ExternalLink, GitMerge, GitPullRequest, GitFork, RefreshCw, Star, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader, StatusBadge } from "@/components/ui-kit";
import { timeAgo } from "@/lib/format";
import type { GithubItem } from "@/lib/types";

interface Meta {
  synced_at: string | null;
  repo_meta: { full_name?: string; description?: string; stars?: number; open_issues?: number } | null;
}

function ItemCard({ item }: { item: GithubItem }) {
  const isPr = item.kind === "pr";
  return (
    <div className="rounded-xl border border-white/8 bg-white/[0.02] p-3.5 transition-colors hover:border-white/15">
      <div className="flex items-start gap-2.5">
        {isPr ? (
          item.state === "merged" ? (
            <GitMerge className="mt-0.5 size-4 shrink-0 text-violet-300" />
          ) : (
            <GitPullRequest className={`mt-0.5 size-4 shrink-0 ${item.state === "open" ? "text-emerald-300" : "text-rose-300"}`} />
          )
        ) : item.state === "open" ? (
          <CircleDot className="mt-0.5 size-4 shrink-0 text-emerald-300" />
        ) : (
          <CircleCheck className="mt-0.5 size-4 shrink-0 text-violet-300" />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mono text-[11px] text-muted-foreground">#{item.number}</span>
            <StatusBadge status={item.state} />
            {item.labels.map((l) => (
              <span key={l} className="rounded-full border border-white/8 bg-white/[0.03] px-2 py-0.5 text-[10px] text-muted-foreground">
                {l}
              </span>
            ))}
          </div>
          <div className="mt-1.5 text-[13px] font-medium leading-snug text-foreground">{item.title}</div>
          {item.body && <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-muted-foreground">{item.body}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
            <span>@{item.author}</span>
            <span>updated {timeAgo(item.updated_at)}</span>
            {item.linked_error_id && (
              <Link href={`/errors/${item.linked_error_id}`} className="inline-flex items-center gap-1 rounded-md border border-indigo-400/25 bg-indigo-500/10 px-1.5 py-0.5 text-[10.5px] text-indigo-200 hover:bg-indigo-500/20">
                linked case {item.linked_error_id} →
              </Link>
            )}
            {item.url && (
              <a href={item.url} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-indigo-300 hover:text-indigo-200">
                GitHub <ExternalLink className="size-3" />
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function GithubPage() {
  const [items, setItems] = useState<GithubItem[] | null>(null);
  const [meta, setMeta] = useState<Meta>({ synced_at: null, repo_meta: null });
  const [syncing, setSyncing] = useState(false);
  const [lastError, setLastError] = useState("");

  const load = useCallback(async () => {
    try {
      const j = await fetch("/api/github", { cache: "no-store" }).then((r) => r.json());
      setItems(j.items || []);
      setMeta(j.meta || { synced_at: null, repo_meta: null });
    } catch {
      toast.error("Failed to load GitHub items");
      setItems([]);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function sync() {
    setSyncing(true);
    setLastError("");
    try {
      const res = await fetch("/api/github/sync", { method: "POST" });
      const j = await res.json();
      if (j.ok) {
        toast.success(j.message || "GitHub synced");
        load();
      } else {
        setLastError(j.error || "Sync failed");
        toast.error(j.error || "GitHub sync failed");
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setLastError(msg);
      toast.error("GitHub sync failed: " + msg);
    } finally {
      setSyncing(false);
    }
  }

  const list = items || [];
  const issues = list.filter((i) => i.kind === "issue");
  const prs = list.filter((i) => i.kind === "pr");
  const openIssues = issues.filter((i) => i.state === "open").length;
  const openPrs = prs.filter((i) => i.state === "open").length;
  const mergedPrs = prs.filter((i) => i.state === "merged").length;
  const repoName = meta.repo_meta?.full_name || "VishruthSai123/superior-brain";

  return (
    <div>
      <PageHeader
        eyebrow="GitHub pulse"
        title="Issues & pull requests, inside the brain"
        subtitle="GitHub items are imported as first-class project context and linked to error case files and tasks — so agents see what humans and other agents are already tracking."
        actions={
          <>
            <Button variant="outline" size="sm" nativeButton={false} render={<a href={`https://github.com/${repoName}`} target="_blank" rel="noreferrer" />} className="h-8 border-white/10 bg-white/[0.03]">
              <GitFork className="size-3.5" /> Open repo
            </Button>
            <Button size="sm" onClick={sync} disabled={syncing} className="h-8 bg-indigo-500 text-white hover:bg-indigo-400">
              <RefreshCw className={`size-3.5 ${syncing ? "animate-spin" : ""}`} /> {syncing ? "Syncing…" : "Sync from GitHub"}
            </Button>
          </>
        }
      />

      {lastError && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.07] px-4 py-3 text-[12.5px] text-amber-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div>
            <div className="font-medium">GitHub sync could not complete</div>
            <div className="text-amber-200/80">{lastError}. Showing the last synced snapshot — push the repository (with issues/PRs) and retry.</div>
          </div>
        </div>
      )}

      <div className="mb-5 grid grid-cols-1 gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Card className="card-glow border-white/8 bg-card/80 py-0">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="flex items-center gap-3">
              <span className="flex size-11 items-center justify-center rounded-xl bg-white/[0.06] text-white">
                <GitFork className="size-5" />
              </span>
              <div>
                <div className="text-[15px] font-semibold text-white">{repoName}</div>
                <div className="mt-0.5 max-w-xl text-[12px] leading-relaxed text-muted-foreground">
                  {meta.repo_meta?.description || "The persistent project intelligence layer for AI coding agents — tracked here so GitHub activity becomes shared memory."}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1"><Star className="size-3 text-amber-300" /> {meta.repo_meta?.stars ?? "—"} stars</span>
                  <span>last synced {meta.synced_at ? timeAgo(meta.synced_at) : "never (seeded snapshot)"}</span>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-white/8 bg-white/[0.025] px-3 py-2">
                <div className="text-[18px] font-semibold leading-none text-white">{openIssues}</div>
                <div className="mt-1 text-[10px] uppercase tracking-wider text-muted-foreground">open issues</div>
              </div>
              <div className="rounded-lg border border-white/8 bg-white/[0.025] px-3 py-2">
                <div className="text-[18px] font-semibold leading-none text-white">{openPrs}</div>
                <div className="mt-1 text-[10px] uppercase tracking-wider text-muted-foreground">open PRs</div>
              </div>
              <div className="rounded-lg border border-white/8 bg-white/[0.025] px-3 py-2">
                <div className="text-[18px] font-semibold leading-none text-white">{mergedPrs}</div>
                <div className="mt-1 text-[10px] uppercase tracking-wider text-muted-foreground">merged PRs</div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-white/8 bg-card/80 py-0">
          <CardContent className="p-5">
            <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-white">
              <Badge variant="outline" className="h-5 border-fuchsia-500/25 bg-fuchsia-500/10 px-1.5 text-[10px] uppercase tracking-wider text-fuchsia-300">Memory</Badge>
              How GitHub enters the brain
            </div>
            <p className="text-[12px] leading-relaxed text-muted-foreground">
              Sync pulls issues and pull requests through the GitHub API (using your <span className="mono">gh</span> session), upserts them in SQLite, links matching case files, and logs the sync as a project event. Agents reading <span className="mono">get_project_context</span> see the open issues and PRs next to tasks and errors.
            </p>
          </CardContent>
        </Card>
      </div>

      {!items ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Skeleton className="h-80" />
          <Skeleton className="h-80" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="border-white/8 bg-card/70">
            <CardContent className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2 text-[13.5px] font-semibold text-white">
                  <CircleDot className="size-4 text-emerald-300" /> Issues
                  <span className="rounded-md bg-white/[0.06] px-1.5 text-[10.5px] font-normal text-muted-foreground">{issues.length}</span>
                </div>
                <span className="text-[11px] text-muted-foreground">{openIssues} open</span>
              </div>
              <div className="space-y-2.5">
                {issues.map((i) => (
                  <ItemCard key={i.id} item={i} />
                ))}
                {issues.length === 0 && <div className="rounded-lg border border-dashed border-white/10 px-4 py-8 text-center text-[12px] text-muted-foreground">No issues synced.</div>}
              </div>
            </CardContent>
          </Card>

          <Card className="border-white/8 bg-card/70">
            <CardContent className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2 text-[13.5px] font-semibold text-white">
                  <GitPullRequest className="size-4 text-violet-300" /> Pull requests
                  <span className="rounded-md bg-white/[0.06] px-1.5 text-[10.5px] font-normal text-muted-foreground">{prs.length}</span>
                </div>
                <span className="text-[11px] text-muted-foreground">{openPrs} open · {mergedPrs} merged</span>
              </div>
              <div className="space-y-2.5">
                {prs.map((p) => (
                  <ItemCard key={p.id} item={p} />
                ))}
                {prs.length === 0 && <div className="rounded-lg border border-dashed border-white/10 px-4 py-8 text-center text-[12px] text-muted-foreground">No pull requests synced.</div>}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
