"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { CircleCheck, CircleDot, ExternalLink, GitFork, GitMerge, GitPullRequest, RefreshCw, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader, StatusBadge } from "@/components/ui-kit";
import { useProject } from "@/components/project-context";
import { timeAgo } from "@/lib/format";
import type { GithubItem } from "@/lib/types";

interface Meta {
  synced_at: string | null;
  repo?: string;
  repo_url?: string;
  repo_meta: { full_name?: string; description?: string; stars?: number; open_issues?: number } | null;
}

function ItemRow({ item }: { item: GithubItem }) {
  const { href } = useProject();
  const isPr = item.kind === "pr";
  return (
    <div className="py-4">
      <div className="flex items-start gap-3">
        {isPr ? (
          item.state === "merged" ? (
            <GitMerge className="mt-0.5 size-4 shrink-0 text-neutral-400" />
          ) : (
            <GitPullRequest className={`mt-0.5 size-4 shrink-0 ${item.state === "open" ? "text-neutral-200" : "text-neutral-500"}`} />
          )
        ) : item.state === "open" ? (
          <CircleDot className="mt-0.5 size-4 shrink-0 text-neutral-200" />
        ) : (
          <CircleCheck className="mt-0.5 size-4 shrink-0 text-neutral-500" />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mono text-[11.5px] text-neutral-500">#{item.number}</span>
            <StatusBadge status={item.state} />
            {item.labels.map((l) => (
              <span key={l} className="rounded-full border border-white/[0.07] px-2 py-0.5 text-[10.5px] text-neutral-500">
                {l}
              </span>
            ))}
          </div>
          <div className="mt-1.5 text-[13.5px] font-medium leading-snug text-neutral-100">{item.title}</div>
          {item.body && <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-neutral-500">{item.body}</p>}
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11.5px] text-neutral-500">
            <span>@{item.author}</span>
            <span>updated {timeAgo(item.updated_at)}</span>
            {item.linked_error_id && (
              <Link
                href={href(`/errors/${item.linked_error_id}`)}
                className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] px-2 py-0.5 text-[10.5px] text-neutral-300 transition-colors hover:border-white/25 hover:text-white"
              >
                linked case {item.linked_error_id} →
              </Link>
            )}
            {item.url && (
              <a href={item.url} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-neutral-400 transition-colors hover:text-white">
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
  const { api } = useProject();
  const [items, setItems] = useState<GithubItem[] | null>(null);
  const [meta, setMeta] = useState<Meta>({ synced_at: null, repo_meta: null });
  const [syncing, setSyncing] = useState(false);
  const [lastError, setLastError] = useState("");

  const load = useCallback(async () => {
    try {
      const j = await fetch(api("/github"), { cache: "no-store" }).then((r) => r.json());
      setItems(j.items || []);
      setMeta(j.meta || { synced_at: null, repo_meta: null });
    } catch {
      toast.error("Failed to load GitHub items");
      setItems([]);
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  async function sync() {
    setSyncing(true);
    setLastError("");
    try {
      const res = await fetch(api("/github/sync"), { method: "POST" });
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
  const repoName = meta.repo_meta?.full_name || meta.repo || "repository";

  return (
    <div>
      <PageHeader
        eyebrow="GitHub pulse"
        title="GitHub Pulse"
        subtitle="Issues and pull requests are imported as first-class project context and linked to error case files and tasks — so agents see what humans and other agents are already tracking."
        actions={
          <>
            <Button variant="outline" size="sm" nativeButton={false} render={<a href={`https://github.com/${repoName}`} target="_blank" rel="noreferrer" />}>
              <GitFork className="size-3.5" /> Open repo
            </Button>
            <Button size="sm" onClick={sync} disabled={syncing}>
              <RefreshCw className={`size-3.5 ${syncing ? "animate-spin" : ""}`} /> {syncing ? "Syncing…" : "Sync GitHub"}
            </Button>
          </>
        }
      />

      {lastError && (
        <div className="mb-4 rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-[12.5px] leading-relaxed text-neutral-300">
          <span className="font-medium text-neutral-100">GitHub sync could not complete.</span> {lastError}. Showing the last synced snapshot — push the
          repository (with issues/PRs) and retry.
        </div>
      )}

      <Card className="mb-3 py-0">
        <CardContent className="flex flex-col gap-5 p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-start gap-3.5">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-neutral-200">
              <GitFork className="size-5" />
            </span>
            <div className="min-w-0">
              <div className="text-[15px] font-semibold text-white">{repoName}</div>
              <div className="mt-1 max-w-xl text-[12.5px] leading-relaxed text-neutral-400">
                {meta.repo_meta?.description || "The persistent project intelligence layer for AI coding agents — tracked here so GitHub activity becomes shared memory."}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-neutral-500">
                <span className="inline-flex items-center gap-1"><Star className="size-3" /> {meta.repo_meta?.stars ?? "—"} stars</span>
                <span>last synced {meta.synced_at ? timeAgo(meta.synced_at) : "never (seeded snapshot)"}</span>
              </div>
            </div>
          </div>
          <div className="grid shrink-0 grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] px-4 py-3">
              <div className="text-[20px] font-semibold leading-none text-white">{openIssues}</div>
              <div className="mt-1.5 text-[10.5px] text-neutral-500">open issues</div>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] px-4 py-3">
              <div className="text-[20px] font-semibold leading-none text-white">{openPrs}</div>
              <div className="mt-1.5 text-[10.5px] text-neutral-500">open PRs</div>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] px-4 py-3">
              <div className="text-[20px] font-semibold leading-none text-white">{mergedPrs}</div>
              <div className="mt-1.5 text-[10.5px] text-neutral-500">merged PRs</div>
            </div>
          </div>
        </CardContent>
      </Card>

      <p className="mb-6 max-w-3xl text-[12px] leading-relaxed text-neutral-500">
        <span className="font-medium text-neutral-400">How GitHub enters the brain:</span> sync pulls issues and pull requests through the GitHub API
        using your <span className="mono text-neutral-400">gh</span> session, upserts them in SQLite, links matching case files, and logs the sync as
        a project event. Agents reading <span className="mono text-neutral-400">get_project_context</span> see open issues and PRs next to tasks and errors.
      </p>

      {!items ? (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          <Skeleton className="h-80 rounded-xl" />
          <Skeleton className="h-80 rounded-xl" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          <Card className="py-0">
            <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-3.5">
              <div className="flex items-center gap-2 text-[13.5px] font-semibold text-white">
                <CircleDot className="size-4 text-neutral-400" /> Issues
                <span className="rounded-full bg-white/[0.06] px-2 text-[11px] font-normal text-neutral-400">{issues.length}</span>
              </div>
              <span className="text-[11.5px] text-neutral-500">{openIssues} open</span>
            </div>
            <div className="divide-y divide-white/[0.06] px-5">
              {issues.map((i) => (
                <ItemRow key={i.id} item={i} />
              ))}
              {issues.length === 0 && <div className="py-10 text-center text-[12.5px] text-neutral-500">No issues synced.</div>}
            </div>
          </Card>

          <Card className="py-0">
            <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-3.5">
              <div className="flex items-center gap-2 text-[13.5px] font-semibold text-white">
                <GitPullRequest className="size-4 text-neutral-400" /> Pull requests
                <span className="rounded-full bg-white/[0.06] px-2 text-[11px] font-normal text-neutral-400">{prs.length}</span>
              </div>
              <span className="text-[11.5px] text-neutral-500">{openPrs} open · {mergedPrs} merged</span>
            </div>
            <div className="divide-y divide-white/[0.06] px-5">
              {prs.map((p) => (
                <ItemRow key={p.id} item={p} />
              ))}
              {prs.length === 0 && <div className="py-10 text-center text-[12.5px] text-neutral-500">No pull requests synced.</div>}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
