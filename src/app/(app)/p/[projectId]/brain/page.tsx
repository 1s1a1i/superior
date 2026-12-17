"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowUpRight,
  BookOpen,
  BrainCircuit,
  Database,
  FileText,
  History,
  Loader2,
  MessageSquareText,
  RefreshCw,
  Search,
  Send,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Markdown } from "@/components/markdown";
import { PageHeader, Spinner } from "@/components/ui-kit";
import { useProject } from "@/components/project-context";
import { timeAgo } from "@/lib/format";

interface BrainPageView {
  id: string;
  name: string;
  content: string;
  source_query: string;
  tags: string[];
  is_stale: boolean;
  last_refreshed_at: string | null;
  created_at: string | null;
  is_page: boolean;
}

interface PagesPayload {
  ok: boolean;
  error?: string;
  pages: BrainPageView[];
  bank: string;
}

interface BrainStatus {
  hindsight: { ok: boolean; url: string; bank: string };
  project: { name: string; slug: string; repo: string; bank: string } | null;
  server: { api_url: string; mcp_path: string; control_plane_url: string };
  stats: Record<string, unknown> | null;
  pages: { id: string; name: string; chars: number; is_stale: boolean }[];
  memory_events: { total: number; stored: number; by_status: Record<string, number> };
}

interface RecallItem {
  id: string;
  text: string;
  type: string;
  context: string;
  tags: string[];
  mentioned_at: string | null;
  score: number | null;
  document_id?: string | null;
}

interface MemoryEvent {
  id: number;
  kind: string;
  ref_id: string;
  summary: string;
  status: string;
  created_at: string;
}

const SUGGESTED = [
  "Where does development stand right now?",
  "What errors have we hit and which fixes are verified?",
  "What architecture decisions must a new agent respect?",
  "What failed approaches should I avoid when debugging?",
];

const TAB_CLASS =
  "h-8 flex-none rounded-full border-0 px-3.5 text-[12.5px] font-medium text-neutral-400 shadow-none transition-colors hover:bg-transparent hover:text-neutral-200 data-active:border-0 data-active:bg-white/[0.1] data-active:text-white dark:data-active:border-0 dark:data-active:bg-white/[0.1] dark:data-active:text-white dark:data-active:shadow-none";

function Tags({ tags }: { tags: string[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {tags.map((t) => (
        <span key={t} className="mono rounded-md border border-white/[0.07] bg-white/[0.03] px-1.5 py-0.5 text-[10px] text-neutral-500">
          {t}
        </span>
      ))}
    </div>
  );
}

export default function BrainPage() {
  const { api } = useProject();
  const [tab, setTab] = useState("pages");
  const [pagesData, setPagesData] = useState<PagesPayload | null>(null);
  const [status, setStatus] = useState<BrainStatus | null>(null);
  const [selectedId, setSelectedId] = useState<string>("");
  const [refreshing, setRefreshing] = useState<string | "all" | "">("");
  const [loadingPages, setLoadingPages] = useState(true);

  const loadPages = useCallback(async () => {
    try {
      const r = await fetch(api("/brain/pages"), { cache: "no-store" });
      const d: PagesPayload = await r.json();
      setPagesData(d);
      setSelectedId((cur) => cur || d.pages?.[0]?.id || "");
    } catch {
      setPagesData({ ok: false, error: "Failed to load living pages", pages: [], bank: "" });
    } finally {
      setLoadingPages(false);
    }
  }, [api]);

  const loadStatus = useCallback(async () => {
    try {
      const r = await fetch(api("/brain/status"), { cache: "no-store" });
      setStatus(await r.json());
    } catch {
      /* ignore */
    }
  }, [api]);

  useEffect(() => {
    loadPages();
    loadStatus();
  }, [loadPages, loadStatus]);

  async function refreshPage(id?: string, name?: string) {
    setRefreshing(id || "all");
    try {
      const res = await fetch(api("/brain/pages/refresh"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(id ? { id, name } : {}),
      });
      const j = await res.json();
      if (j.refreshed?.length) {
        toast.success(
          id
            ? `Hindsight is rewriting "${name || id}" from memory…`
            : `Refreshing ${j.refreshed.length} page${j.refreshed.length > 1 ? "s" : ""} from memory…`
        );
        [3000, 7000, 14000, 24000].forEach((ms) => setTimeout(() => loadPages(), ms));
      } else {
        toast.error(j.error || (j.failed?.[0]?.error ?? "Nothing refreshed"));
      }
    } catch (e) {
      toast.error("Refresh failed: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setTimeout(() => setRefreshing(""), 1500);
    }
  }

  const selected = pagesData?.pages.find((p) => p.id === selectedId) || pagesData?.pages[0];
  const online = status?.hindsight.ok ?? pagesData?.ok ?? false;

  return (
    <div>
      <PageHeader
        eyebrow="Powered by Hindsight"
        title="The Brain"
        subtitle={`Every memory lives in Hindsight bank "${pagesData?.bank || "superior"}". Pages are living documents Hindsight rewrites from consolidated observations as the project learns.`}
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={<a href={status?.server?.control_plane_url || "https://ui.hindsight.ai"} target="_blank" rel="noreferrer" />}
            >
              <ArrowUpRight className="size-3.5" /> Memory explorer
            </Button>
            <Button size="sm" onClick={() => refreshPage()} disabled={refreshing !== "" || !online}>
              <RefreshCw className={`size-3.5 ${refreshing === "all" ? "animate-spin" : ""}`} /> Refresh pages
            </Button>
          </>
        }
      />

      {!online && !loadingPages && (
        <div className="mb-5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-[12.5px] text-neutral-300">
          Hindsight is not reachable right now ({pagesData?.error?.slice(0, 140) || "offline"}). Start the memory engine and refresh this page.
        </div>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <div className="mb-5 flex flex-col gap-3">
          <TabsList className="no-scrollbar h-10 max-w-full justify-start overflow-x-auto rounded-full border border-white/[0.07] bg-white/[0.03] p-1">
            <TabsTrigger value="pages" className={TAB_CLASS}>
              <BookOpen className="size-3.5" /> Living Pages
            </TabsTrigger>
            <TabsTrigger value="ask" className={TAB_CLASS}>
              <Sparkles className="size-3.5" /> Ask the Brain
            </TabsTrigger>
            <TabsTrigger value="recall" className={TAB_CLASS}>
              <Search className="size-3.5" /> Recall
            </TabsTrigger>
            <TabsTrigger value="stream" className={TAB_CLASS}>
              <History className="size-3.5" /> Memory stream
            </TabsTrigger>
          </TabsList>
        </div>

        {/* ---------- Pages ---------- */}
        <TabsContent value="pages">
          {loadingPages ? (
            <div className="grid grid-cols-1 gap-3 xl:grid-cols-[300px_minmax(0,1fr)]">
              <Skeleton className="h-96 rounded-xl" />
              <Skeleton className="h-96 rounded-xl" />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 xl:grid-cols-[300px_minmax(0,1fr)]">
              <div className="space-y-2">
                {pagesData?.pages.map((p) => {
                  const active = selected?.id === p.id;
                  return (
                    <button
                      key={p.id}
                      onClick={() => setSelectedId(p.id)}
                      className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                        active
                          ? "border-white/20 bg-white/[0.07]"
                          : "border-white/[0.07] bg-[#2a2a2a] hover:border-white/[0.14] hover:bg-white/[0.045]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <FileText className={`size-3.5 shrink-0 ${active ? "text-white" : "text-neutral-500"}`} />
                          <span className="text-[13px] font-medium text-neutral-100">{p.name}</span>
                        </div>
                        <span className="mt-1 inline-flex shrink-0 items-center gap-1.5 text-[10.5px] text-neutral-500">
                          <span className={`size-1.5 rounded-full ${p.is_stale ? "bg-amber-400" : "bg-emerald-400"}`} />
                          {p.is_stale ? "stale" : "fresh"}
                        </span>
                      </div>
                      <div className="mt-1.5 line-clamp-2 text-[11.5px] leading-relaxed text-neutral-500">
                        {p.source_query || "Living document synthesised from memory"}
                      </div>
                      <div className="mt-2.5 flex items-center justify-between text-[10.5px] text-neutral-600">
                        <span>{p.content ? `${p.content.length.toLocaleString()} chars` : "empty"}</span>
                        <span>refreshed {timeAgo(p.last_refreshed_at)}</span>
                      </div>
                    </button>
                  );
                })}
                {pagesData?.pages.length === 0 && (
                  <div className="rounded-xl border border-dashed border-white/[0.1] p-5 text-[12.5px] leading-relaxed text-neutral-500">
                    No Hindsight pages yet. Create mental models for the Project Brief, Architecture, Decisions and Known Failure Patterns, then refresh them.
                  </div>
                )}
                <div className="rounded-xl border border-dashed border-white/[0.08] p-3.5 text-[11.5px] leading-relaxed text-neutral-500">
                  <span className="font-medium text-neutral-300">How Pages work:</span> each page answers one question and is rebuilt by Hindsight from the bank&apos;s consolidated observations — a reconciled view of what currently holds, not a hand-edited wiki.
                </div>
              </div>

              {selected ? (
                <Card>
                  <div className="flex flex-col gap-3 border-b border-white/[0.07] px-5 pb-4 pt-5 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-medium uppercase tracking-[0.12em] text-neutral-500">
                        <BrainCircuit className="size-3.5" /> Hindsight page
                        <span className="normal-case tracking-normal">· refreshed {timeAgo(selected.last_refreshed_at)}</span>
                        {selected.is_stale && (
                          <span className="inline-flex items-center gap-1.5 normal-case tracking-normal text-amber-300/90">
                            <span className="size-1.5 rounded-full bg-amber-400" /> memory changed since refresh
                          </span>
                        )}
                      </div>
                      <h2 className="text-[20px] font-semibold tracking-tight text-white">{selected.name}</h2>
                      {selected.source_query && (
                        <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-neutral-500">
                          <span className="font-medium text-neutral-400">Question:</span> {selected.source_query}
                        </p>
                      )}
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => refreshPage(selected.id, selected.name)}
                      disabled={refreshing !== ""}
                      className="shrink-0 self-start"
                    >
                      <RefreshCw className={`size-3.5 ${refreshing === selected.id ? "animate-spin" : ""}`} /> Rewrite from memory
                    </Button>
                  </div>
                  <CardContent className="pt-4">
                    {selected.content ? (
                      <div className="scroll-thin max-h-[60vh] overflow-y-auto pr-1">
                        <Markdown>{selected.content}</Markdown>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center gap-3 py-20 text-center">
                        {refreshing ? (
                          <>
                            <Loader2 className="size-5 animate-spin text-neutral-300" />
                            <div className="text-[13px] text-neutral-200">Hindsight is reading the bank and rewriting this page…</div>
                            <div className="max-w-sm text-[12px] text-neutral-500">This usually takes 10–40 seconds. The page will appear here automatically.</div>
                          </>
                        ) : (
                          <>
                            <FileText className="size-5 text-neutral-500" />
                            <div className="text-[13px] text-neutral-200">This page has no content yet.</div>
                            <div className="max-w-sm text-[12px] leading-relaxed text-neutral-500">
                              Trigger a rewrite — Hindsight reflects over the memories in scope and writes the page. Multi-tag pages must use <span className="mono">tags_match: any</span>, otherwise the scope can match zero memories.
                            </div>
                            <Button size="sm" onClick={() => refreshPage(selected.id, selected.name)} disabled={refreshing !== ""} className="mt-1">
                              <RefreshCw className="size-3.5" /> Rewrite from memory
                            </Button>
                          </>
                        )}
                      </div>
                    )}
                    <div className="mt-5 border-t border-white/[0.07] pt-3.5">
                      <Tags tags={selected.tags || []} />
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <div className="flex min-h-[320px] items-center justify-center rounded-xl border border-dashed border-white/[0.1] p-6 text-center text-[13px] text-neutral-500">
                  Select a page on the left to read what the project brain currently believes.
                </div>
              )}
            </div>
          )}
        </TabsContent>

        {/* ---------- Ask ---------- */}
        <AskTab online={online} onDone={loadStatus} />

        {/* ---------- Recall ---------- */}
        <RecallTab online={online} />

        {/* ---------- Stream ---------- */}
        <StreamTab status={status} />
      </Tabs>
    </div>
  );
}

/* ================= Ask the Brain ================= */
function AskTab({ online, onDone }: { online: boolean; onDone: () => void }) {
  const { api } = useProject();
  const [query, setQuery] = useState("");
  const [answer, setAnswer] = useState("");
  const [meta, setMeta] = useState<{ usage?: unknown; ms?: number; query?: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function ask(q?: string) {
    const text = (q ?? query).trim();
    if (!text || loading) return;
    setQuery(text);
    setLoading(true);
    setError("");
    setAnswer("");
    const started = Date.now();
    try {
      const res = await fetch(api("/brain/ask"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: text }) });
      const j = await res.json();
      if (!res.ok || !j.ok) throw new Error(j.error || "reflect failed");
      setAnswer(j.answer || "(empty answer)");
      setMeta({ usage: j.usage, ms: Date.now() - started, query: text });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl">
      <Card className="py-0">
        <div className="p-4 sm:p-5">
          <div className="mb-3 flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-full bg-white/[0.06] text-neutral-200">
              <MessageSquareText className="size-4" />
            </span>
            <div>
              <div className="text-[14px] font-semibold text-white">Ask the Brain</div>
              <div className="text-[12px] text-neutral-500">Hindsight reflect reasons across memories, observations and Pages to answer.</div>
            </div>
          </div>
          <Textarea
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) ask();
            }}
            placeholder="e.g. What should a new agent know before debugging E-104?"
            className="min-h-[92px] resize-none border-white/[0.08] bg-white/[0.03] text-[13.5px] leading-relaxed"
            disabled={loading}
          />
          <div className="mt-3 flex items-center justify-between gap-3">
            <span className="hidden text-[11.5px] text-neutral-500 sm:block">⌘ + Enter to send · takes 10–60s</span>
            <Button onClick={() => ask()} disabled={loading || !query.trim() || !online} className="ml-auto">
              {loading ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-3.5" />}
              {loading ? "Thinking…" : "Ask"}
            </Button>
          </div>
        </div>
      </Card>

      {loading && (
        <div className="mt-4 flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.03] px-4 py-3 text-[12.5px] text-neutral-300">
          <Spinner />
          Hindsight is recalling memories and reflecting… this can take 10–60 seconds on a subscription LLM.
        </div>
      )}
      {error && (
        <div className="mt-4 rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-[12.5px] text-rose-300">
          {error.includes("unreachable") ? "Hindsight is offline — start the memory engine to ask the brain." : error}
        </div>
      )}
      {answer && !loading && (
        <div className="mt-4 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-5 sm:p-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium uppercase tracking-[0.12em] text-neutral-500">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="size-3.5" /> Hindsight reflect
            </span>
            <span className="normal-case tracking-normal">{meta?.ms ? `${(meta.ms / 1000).toFixed(1)}s · ` : ""}synthesised from bank memory</span>
          </div>
          <Markdown>{answer}</Markdown>
        </div>
      )}
      {!answer && !loading && !error && (
        <div className="mt-3 rounded-xl border border-dashed border-white/[0.08] px-4 py-5 text-[12.5px] leading-relaxed text-neutral-500">
          Ask anything about the project&apos;s state. Hindsight pulls world facts, experiences and consolidated observations from the bank, then answers with the project&apos;s mission in mind.
        </div>
      )}

      <div className="mt-5">
        <div className="mb-2 px-1 text-[12px] font-medium text-neutral-500">Try asking</div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {SUGGESTED.map((q) => (
            <button
              key={q}
              onClick={() => ask(q)}
              disabled={loading || !online}
              className="rounded-xl border border-white/[0.07] bg-[#2a2a2a] px-4 py-3 text-left text-[12.5px] leading-relaxed text-neutral-300 transition-colors hover:border-white/[0.14] hover:bg-white/[0.045] hover:text-neutral-100 disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ================= Recall ================= */
function RecallTab({ online }: { online: boolean }) {
  const { api } = useProject();
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<RecallItem[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [searched, setSearched] = useState("");

  async function recall(q?: string) {
    const text = (q ?? query).trim();
    if (!text || loading) return;
    setQuery(text);
    setLoading(true);
    setError("");
    try {
      const res = await fetch(api("/brain/recall"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: text }) });
      const j = await res.json();
      if (!res.ok || !j.ok) throw new Error(j.error || "recall failed");
      setItems(j.results || []);
      setSearched(text);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-neutral-500" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && recall()}
            placeholder="Search the raw memory bank…"
            className="h-11 rounded-full border-white/[0.08] bg-white/[0.03] pl-10 text-[13.5px]"
          />
        </div>
        <Button onClick={() => recall()} disabled={loading || !query.trim() || !online} className="h-11 px-5">
          {loading ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Recall
        </Button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {["verified fix", "why did we choose Hindsight", "SQLITE_BUSY dead ends", "What is the architecture?"].map((q) => (
          <button
            key={q}
            onClick={() => recall(q)}
            disabled={loading || !online}
            className="rounded-full border border-white/[0.08] bg-white/[0.02] px-3 py-1.5 text-[12px] text-neutral-400 transition-colors hover:border-white/[0.16] hover:text-neutral-100 disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      {error && <div className="mt-4 rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-[12.5px] text-rose-300">{error.includes("unreachable") ? "Hindsight is offline." : error}</div>}
      {loading && (
        <div className="flex items-center gap-2 py-12 text-[13px] text-neutral-400">
          <Spinner /> Running four retrieval strategies in parallel (semantic · BM25 · graph · temporal)…
        </div>
      )}
      {items && !loading && (
        <div className="mt-5">
          <div className="mb-2.5 text-[12.5px] text-neutral-500">
            {items.length} memories recalled for <span className="text-neutral-200">“{searched}”</span>
          </div>
          <div className="space-y-2">
            {items.map((m) => (
              <Card key={m.id} className="py-0">
                <CardContent className="p-4">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[11.5px] text-neutral-500">
                    <span className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10.5px] font-medium capitalize text-neutral-300">{m.type}</span>
                    {m.context && <span>{m.context}</span>}
                    <span className="ml-auto">{timeAgo(m.mentioned_at)}</span>
                  </div>
                  <div className="text-[13px] leading-relaxed text-neutral-200">{m.text}</div>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <Tags tags={m.tags || []} />
                    {m.document_id && <span className="mono text-[10px] text-neutral-600">doc: {m.document_id}</span>}
                  </div>
                </CardContent>
              </Card>
            ))}
            {items.length === 0 && (
              <div className="rounded-xl border border-dashed border-white/[0.1] px-4 py-10 text-center text-[12.5px] text-neutral-500">
                No memories matched. Try seeding the bank or asking a broader question.
              </div>
            )}
          </div>
        </div>
      )}
      {!items && !loading && !error && (
        <div className="mt-6 rounded-xl border border-dashed border-white/[0.08] px-4 py-10 text-center text-[12.5px] leading-relaxed text-neutral-500">
          Recall searches individual memories — facts, experiences and observations — rather than whole Pages.
          <br /> Use it when you need the exact evidence behind what the brain believes.
        </div>
      )}
    </div>
  );
}

/* ================= Memory Stream ================= */
function StreamTab({ status }: { status: BrainStatus | null }) {
  const { api } = useProject();
  const [events, setEvents] = useState<MemoryEvent[] | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const loaded = useRef(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch(api("/activity?limit=120"), { cache: "no-store" });
      const j = await r.json();
      setEvents((j.memoryEvents || []) as MemoryEvent[]);
    } catch {
      setEvents([]);
    }
  }, [api]);

  useEffect(() => {
    if (!loaded.current) {
      loaded.current = true;
      load();
    }
  }, [load]);

  async function remember() {
    const content = note.trim();
    if (!content || saving) return;
    setSaving(true);
    try {
      const res = await fetch(api("/brain/remember"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content, context: "note added from dashboard" }) });
      const j = await res.json();
      if (!j.ok) throw new Error(j.error || "retain failed");
      toast.success("Retained into Hindsight memory");
      setNote("");
      load();
    } catch (e) {
      toast.error("Could not retain: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_320px]">
      <Card className="py-0">
        <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-3.5">
          <div className="text-[13.5px] font-semibold text-white">Memory writes mirrored into Hindsight</div>
          <span className="text-[11.5px] text-neutral-500">
            {status?.memory_events?.stored ?? 0} stored of {status?.memory_events?.total ?? 0}
          </span>
        </div>
        <div className="scroll-thin max-h-[58vh] overflow-y-auto px-5">
          {(events || []).map((m) => (
            <div key={m.id} className="flex items-center gap-3 border-b border-white/[0.06] py-3 last:border-0">
              <span className="mono w-20 shrink-0 text-[10.5px] text-neutral-500">{m.kind}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12.5px] text-neutral-200">{m.summary}</div>
                <div className="mt-0.5 text-[11px] text-neutral-500">{m.ref_id} · {timeAgo(m.created_at)}</div>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] capitalize text-neutral-400">
                <span className={`size-1.5 rounded-full ${m.status === "stored" ? "bg-emerald-400" : m.status === "failed" ? "bg-rose-400" : "bg-amber-400"}`} />
                {m.status}
              </span>
            </div>
          ))}
          {events && events.length === 0 && <div className="py-10 text-center text-[12.5px] text-neutral-500">No memory writes yet.</div>}
          {!events && <div className="py-10 text-center text-[12.5px] text-neutral-500">Loading…</div>}
        </div>
      </Card>

      <div className="space-y-3">
        <Card className="py-0">
          <CardContent className="p-4">
            <div className="mb-1.5 text-[13.5px] font-semibold text-white">Add a memory</div>
            <p className="mb-3 text-[12px] leading-relaxed text-neutral-500">
              Retain a fact, convention or lesson straight into the bank, scoped to this project.
            </p>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Retry allowlist for payments must exclude 429 from the idempotency cache."
              className="min-h-[92px] border-white/[0.08] bg-white/[0.03] text-[12.5px]"
            />
            <Button onClick={remember} disabled={saving || !note.trim()} size="sm" className="mt-3 w-full">
              {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Database className="size-3.5" />} {saving ? "Retaining…" : "Retain in Hindsight"}
            </Button>
          </CardContent>
        </Card>
        <Card className="py-0">
          <CardContent className="p-4">
            <div className="mb-2 text-[13.5px] font-semibold text-white">Bank stats</div>
            <pre className="scroll-thin max-h-56 overflow-auto rounded-lg bg-black/25 p-3 text-[10.5px] leading-relaxed text-neutral-500">
              {JSON.stringify(status?.stats || { note: "Hindsight offline or stats unavailable" }, null, 2)}
            </pre>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
