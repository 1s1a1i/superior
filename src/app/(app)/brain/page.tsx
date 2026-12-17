"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  BookOpen,
  BrainCircuit,
  Database,
  ExternalLink,
  FileText,
  History,
  Loader2,
  MessageSquareText,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  StickyNote,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Markdown } from "@/components/markdown";
import { PageHeader, Spinner, StatusBadge } from "@/components/ui-kit";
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

function Tags({ tags }: { tags: string[] }) {
  return (
    <div className="flex flex-wrap gap-1">
      {tags.map((t) => (
        <span key={t} className="mono rounded-md border border-white/8 bg-white/[0.03] px-1.5 py-0.5 text-[10px] text-muted-foreground">
          {t}
        </span>
      ))}
    </div>
  );
}

export default function BrainPage() {
  const [tab, setTab] = useState("pages");
  const [pagesData, setPagesData] = useState<PagesPayload | null>(null);
  const [status, setStatus] = useState<BrainStatus | null>(null);
  const [selectedId, setSelectedId] = useState<string>("");
  const [refreshing, setRefreshing] = useState<string | "all" | "">("");
  const [loadingPages, setLoadingPages] = useState(true);

  const loadPages = useCallback(async () => {
    try {
      const r = await fetch("/api/brain/pages", { cache: "no-store" });
      const d: PagesPayload = await r.json();
      setPagesData(d);
      setSelectedId((cur) => cur || d.pages?.[0]?.id || "");
    } catch {
      setPagesData({ ok: false, error: "Failed to reach /api/brain/pages", pages: [], bank: "superior" });
    } finally {
      setLoadingPages(false);
    }
  }, []);

  const loadStatus = useCallback(async () => {
    try {
      const r = await fetch("/api/brain/status", { cache: "no-store" });
      setStatus(await r.json());
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    loadPages();
    loadStatus();
  }, [loadPages, loadStatus]);

  async function refreshPage(id?: string, name?: string) {
    setRefreshing(id || "all");
    try {
      const res = await fetch("/api/brain/pages/refresh", {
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
        // Hindsight refreshes pages asynchronously; poll a few times so content appears when ready.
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
        subtitle={`Every memory lives in Hindsight bank "${pagesData?.bank || "superior"}" — Pages are living documents Hindsight rewrites from consolidated observations as the project learns.`}
        actions={
          <>
            <Button variant="outline" size="sm" nativeButton={false} render={<a href="http://localhost:9999" target="_blank" rel="noreferrer" />} className="h-8 border-white/10 bg-white/[0.03]">
              <ExternalLink className="size-3.5" /> Memory Explorer
            </Button>
            <Button variant="outline" size="sm" onClick={() => refreshPage()} disabled={refreshing !== "" || !online} className="h-8 border-white/10 bg-white/[0.03]">
              <RefreshCw className={`size-3.5 ${refreshing === "all" ? "animate-spin" : ""}`} /> Refresh all pages
            </Button>
          </>
        }
      />

      {!online && !loadingPages && (
        <div className="mb-4 rounded-xl border border-rose-500/25 bg-rose-500/8 px-4 py-3 text-[12.5px] text-rose-200">
          Hindsight is not reachable right now ({pagesData?.error?.slice(0, 140) || "offline"}). Start the memory engine and refresh this page.
        </div>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <TabsList className="h-9 bg-white/[0.04] p-1">
            <TabsTrigger value="pages" className="gap-1.5 px-3 text-[12.5px]">
              <BookOpen className="size-3.5" /> Living Pages
            </TabsTrigger>
            <TabsTrigger value="ask" className="gap-1.5 px-3 text-[12.5px]">
              <Sparkles className="size-3.5" /> Ask the Brain
            </TabsTrigger>
            <TabsTrigger value="recall" className="gap-1.5 px-3 text-[12.5px]">
              <Search className="size-3.5" /> Recall
            </TabsTrigger>
            <TabsTrigger value="stream" className="gap-1.5 px-3 text-[12.5px]">
              <History className="size-3.5" /> Memory stream
            </TabsTrigger>
          </TabsList>
          <div className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
            <span className={`size-1.5 rounded-full ${online ? "bg-emerald-400" : "bg-rose-400"}`} />
            {online ? "Hindsight connected" : "Hindsight offline"} · {status?.pages?.length ?? pagesData?.pages.length ?? 0} pages · {status?.memory_events?.stored ?? 0} writes retained
          </div>
        </div>

        {/* ---------- Pages ---------- */}
        <TabsContent value="pages">
          {loadingPages ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[300px_1fr]">
              <Skeleton className="h-96" />
              <Skeleton className="h-96" />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[300px_1fr]">
              <div className="space-y-2">
                {pagesData?.pages.map((p) => {
                  const active = selected?.id === p.id;
                  return (
                    <button
                      key={p.id}
                      onClick={() => setSelectedId(p.id)}
                      className={`w-full rounded-xl border p-3 text-left transition-colors ${
                        active ? "border-indigo-400/40 bg-indigo-500/10" : "border-white/8 bg-card/60 hover:border-white/15 hover:bg-white/[0.035]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <FileText className={`size-3.5 ${active ? "text-indigo-300" : "text-muted-foreground"}`} />
                          <span className="text-[12.5px] font-medium text-foreground">{p.name}</span>
                        </div>
                        {p.is_stale ? (
                          <Badge variant="outline" className="h-4.5 border-amber-500/25 bg-amber-500/10 px-1.5 text-[9.5px] text-amber-300">stale</Badge>
                        ) : (
                          <Badge variant="outline" className="h-4.5 border-emerald-500/25 bg-emerald-500/10 px-1.5 text-[9.5px] text-emerald-300">fresh</Badge>
                        )}
                      </div>
                      <div className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">{p.source_query || "Living document synthesised from memory"}</div>
                      <div className="mt-2 flex items-center justify-between text-[10px] text-muted-foreground/80">
                        <span>{p.content ? `${p.content.length.toLocaleString()} chars` : "empty"}</span>
                        <span>refreshed {timeAgo(p.last_refreshed_at)}</span>
                      </div>
                    </button>
                  );
                })}
                {pagesData?.pages.length === 0 && (
                  <Card className="border-dashed border-white/10 bg-card/50">
                    <CardContent className="p-4 text-[12px] leading-relaxed text-muted-foreground">
                      No Hindsight pages yet. Create mental models for the Project Brief, Architecture, Decisions and Known Failure Patterns, then refresh them.
                    </CardContent>
                  </Card>
                )}
                <div className="rounded-xl border border-dashed border-white/10 p-3 text-[11px] leading-relaxed text-muted-foreground">
                  <span className="font-medium text-foreground/80">How Pages work:</span> each page answers one question and is rebuilt by Hindsight from the bank&apos;s consolidated observations — a reconciled view of what currently holds, not a hand-edited wiki.
                </div>
              </div>

              {selected ? (
                <Card className="card-glow min-h-[520px] border-white/8 bg-card/80">
                  <CardContent className="p-6">
                    <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-white/8 pb-4">
                      <div className="min-w-0">
                        <div className="mb-1 flex items-center gap-2">
                          <Badge variant="outline" className="h-5 border-fuchsia-500/25 bg-fuchsia-500/10 px-1.5 text-[10px] uppercase tracking-wider text-fuchsia-300">
                            <BrainCircuit className="mr-1 size-2.5" /> Hindsight page
                          </Badge>
                          {selected.is_stale && <Badge variant="outline" className="h-5 border-amber-500/25 bg-amber-500/10 px-1.5 text-[10px] text-amber-300">stale — memory changed</Badge>}
                          <span className="text-[11px] text-muted-foreground">refreshed {timeAgo(selected.last_refreshed_at)}</span>
                        </div>
                        <h2 className="text-[20px] font-semibold tracking-tight text-white">{selected.name}</h2>
                        {selected.source_query && (
                          <p className="mt-1 text-[12px] italic text-muted-foreground">
                            <span className="not-italic font-medium text-foreground/70">Source query:</span> {selected.source_query}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => refreshPage(selected.id, selected.name)}
                          disabled={refreshing !== ""}
                          className="h-8 border-white/10 bg-white/[0.03]"
                        >
                          <RefreshCw className={`size-3.5 ${refreshing === selected.id ? "animate-spin" : ""}`} /> Rewrite from memory
                        </Button>
                      </div>
                    </div>
                    {selected.content ? (
                      <div className="scroll-thin max-h-[62vh] overflow-y-auto pr-2">
                        <Markdown>{selected.content}</Markdown>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center gap-3 py-20 text-center">
                        {refreshing ? (
                          <>
                            <Loader2 className="size-6 animate-spin text-indigo-300" />
                            <div className="text-[13px] text-foreground">Hindsight is reading the bank and rewriting this page…</div>
                            <div className="max-w-sm text-[12px] text-muted-foreground">This usually takes 10–40 seconds. The page will appear here automatically.</div>
                          </>
                        ) : (
                          <>
                            <FileText className="size-6 text-muted-foreground" />
                            <div className="text-[13px] text-foreground">This page has no content yet.</div>
                            <div className="max-w-sm text-[12px] text-muted-foreground">
                              Trigger a rewrite — Hindsight reflects over the memories in scope and writes the page. (Multi-tag pages must use <span className="mono">tags_match: any</span>, otherwise the scope can match zero memories.)
                            </div>
                            <Button size="sm" onClick={() => refreshPage(selected.id, selected.name)} disabled={refreshing !== ""} className="mt-1 h-8 bg-indigo-500 text-white hover:bg-indigo-400">
                              <RefreshCw className="size-3.5" /> Rewrite from memory
                            </Button>
                          </>
                        )}
                      </div>
                    )}
                    <div className="mt-5 border-t border-white/8 pt-3">
                      <Tags tags={selected.tags || []} />
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <Card className="border-dashed border-white/10 bg-card/50">
                  <CardContent className="flex h-full min-h-[320px] items-center justify-center p-6 text-[13px] text-muted-foreground">
                    Select a page on the left to read what the project brain currently believes.
                  </CardContent>
                </Card>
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
      const res = await fetch("/api/brain/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: text }) });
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
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_280px]">
      <Card className="card-glow border-white/8 bg-card/80">
        <CardContent className="p-5">
          <div className="mb-3 flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-300">
              <MessageSquareText className="size-4" />
            </span>
            <div>
              <div className="text-[14px] font-semibold text-white">Ask the Brain</div>
              <div className="text-[11.5px] text-muted-foreground">Hindsight reflect reasons across memories, observations and Pages to answer.</div>
            </div>
          </div>
          <div className="flex gap-2">
            <Textarea
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) ask();
              }}
              placeholder="e.g. What should a new agent know before debugging E-104?"
              className="min-h-[72px] resize-none border-white/10 bg-white/[0.03] text-[13px]"
              disabled={loading}
            />
            <Button onClick={() => ask()} disabled={loading || !query.trim() || !online} className="h-auto shrink-0 bg-indigo-500 px-4 text-white hover:bg-indigo-400">
              {loading ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              {loading ? "Thinking…" : "Ask"}
            </Button>
          </div>

          {loading && (
            <div className="mt-5 flex items-center gap-3 rounded-xl border border-indigo-400/20 bg-indigo-500/[0.06] px-4 py-3 text-[12.5px] text-indigo-200">
              <Spinner />
              Hindsight is recalling memories and reflecting… this can take 10–40 seconds on a subscription LLM.
            </div>
          )}
          {error && (
            <div className="mt-5 rounded-xl border border-rose-500/25 bg-rose-500/8 px-4 py-3 text-[12.5px] text-rose-200">
              {error.includes("unreachable") ? "Hindsight is offline — start the memory engine to ask the brain." : error}
            </div>
          )}
          {answer && !loading && (
            <div className="mt-5 rounded-xl border border-white/8 bg-white/[0.025] p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <Badge variant="outline" className="h-5 border-fuchsia-500/25 bg-fuchsia-500/10 px-1.5 text-[10px] uppercase tracking-wider text-fuchsia-300">
                  <Sparkles className="mr-1 size-2.5" /> Hindsight reflect
                </Badge>
                <span className="text-[10.5px] text-muted-foreground">
                  {meta?.ms ? `${(meta.ms / 1000).toFixed(1)}s · ` : ""}synthesised from bank memory
                </span>
              </div>
              <Markdown>{answer}</Markdown>
              {meta?.query && <div className="mt-3 border-t border-white/8 pt-2 text-[11px] text-muted-foreground">Question: {meta.query}</div>}
            </div>
          )}
          {!answer && !loading && !error && (
            <div className="mt-5 rounded-xl border border-dashed border-white/10 px-4 py-5 text-[12.5px] leading-relaxed text-muted-foreground">
              Ask anything about the project&apos;s state. Hindsight pulls world facts, experiences and consolidated observations from the bank, then answers with the project&apos;s mission in mind.
            </div>
          )}
        </CardContent>
      </Card>
      <div className="space-y-2">
        <div className="px-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">Try asking</div>
        {SUGGESTED.map((q) => (
          <button
            key={q}
            onClick={() => ask(q)}
            disabled={loading || !online}
            className="flex w-full items-start gap-2 rounded-xl border border-white/8 bg-card/60 p-3 text-left text-[12px] leading-relaxed text-foreground/90 transition-colors hover:border-indigo-400/30 hover:bg-indigo-500/[0.06] disabled:opacity-50"
          >
            <Sparkles className="mt-0.5 size-3.5 shrink-0 text-indigo-300" />
            {q}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ================= Recall ================= */
function RecallTab({ online }: { online: boolean }) {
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
      const res = await fetch("/api/brain/recall", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: text }) });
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

  const TYPE_STYLES: Record<string, string> = {
    world: "border-sky-500/25 bg-sky-500/10 text-sky-300",
    experience: "border-violet-500/25 bg-violet-500/10 text-violet-300",
    observation: "border-emerald-500/25 bg-emerald-500/10 text-emerald-300",
  };

  return (
    <div>
      <div className="mb-4 flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && recall()}
            placeholder="Search the raw memory bank — semantic + keyword + graph + temporal recall"
            className="h-10 border-white/10 bg-white/[0.03] pl-9 text-[13px]"
          />
        </div>
        <Button onClick={() => recall()} disabled={loading || !query.trim() || !online} className="h-10 bg-indigo-500 px-4 text-white hover:bg-indigo-400">
          {loading ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Recall
        </Button>
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {["verified fix", "why did we choose Hindsight", "SQLITE_BUSY dead ends", "What is the architecture?"].map((q) => (
          <button key={q} onClick={() => recall(q)} disabled={loading || !online} className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-[11.5px] text-muted-foreground transition-colors hover:border-indigo-400/30 hover:text-foreground disabled:opacity-50">
            {q}
          </button>
        ))}
      </div>

      {error && <div className="rounded-xl border border-rose-500/25 bg-rose-500/8 px-4 py-3 text-[12.5px] text-rose-200">{error.includes("unreachable") ? "Hindsight is offline." : error}</div>}
      {loading && (
        <div className="flex items-center gap-2 py-10 text-[13px] text-muted-foreground">
          <Spinner /> Running four retrieval strategies in parallel (semantic · BM25 · graph · temporal)…
        </div>
      )}
      {items && !loading && (
        <div>
          <div className="mb-2 text-[12px] text-muted-foreground">
            {items.length} memories recalled for <span className="text-foreground">“{searched}”</span>
          </div>
          <div className="space-y-2.5">
            {items.map((m) => (
              <Card key={m.id} className="border-white/8 bg-card/70 py-0">
                <CardContent className="p-4">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className={`h-5 px-1.5 text-[10px] capitalize ${TYPE_STYLES[m.type] || TYPE_STYLES.world}`}>{m.type}</Badge>
                    {m.context && <span className="text-[11px] text-muted-foreground">{m.context}</span>}
                    <span className="ml-auto text-[10.5px] text-muted-foreground">{timeAgo(m.mentioned_at)}</span>
                  </div>
                  <div className="text-[13px] leading-relaxed text-foreground/95">{m.text}</div>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <Tags tags={m.tags || []} />
                    {m.document_id && <span className="mono text-[10px] text-muted-foreground/70">doc: {m.document_id}</span>}
                  </div>
                </CardContent>
              </Card>
            ))}
            {items.length === 0 && (
              <div className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-[12.5px] text-muted-foreground">
                No memories matched. Try seeding the bank or asking a broader question.
              </div>
            )}
          </div>
        </div>
      )}
      {!items && !loading && !error && (
        <div className="rounded-xl border border-dashed border-white/10 px-4 py-10 text-center text-[12.5px] leading-relaxed text-muted-foreground">
          Recall searches individual memories — facts, experiences and observations — rather than whole Pages.
          <br /> Use it when you need the exact evidence behind what the brain believes.
        </div>
      )}
    </div>
  );
}

/* ================= Memory Stream ================= */
function StreamTab({ status }: { status: BrainStatus | null }) {
  const [events, setEvents] = useState<MemoryEvent[] | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const loaded = useRef(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/activity?limit=120", { cache: "no-store" });
      const j = await r.json();
      setEvents((j.memoryEvents || []) as MemoryEvent[]);
    } catch {
      setEvents([]);
    }
  }, []);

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
      const res = await fetch("/api/brain/remember", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content, context: "note added from dashboard" }) });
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

  const KIND_COLORS: Record<string, string> = {
    architecture: "text-sky-300",
    decision: "text-violet-300",
    error: "text-rose-300",
    fix: "text-emerald-300",
    attempt: "text-amber-300",
    feature: "text-teal-300",
    task: "text-sky-300",
    github: "text-zinc-300",
    page: "text-fuchsia-300",
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]">
      <Card className="border-white/8 bg-card/80">
        <CardContent className="p-0">
          <div className="flex items-center justify-between border-b border-white/8 px-4 py-3">
            <div className="text-[13px] font-semibold text-white">Memory writes mirrored into Hindsight</div>
            <span className="text-[11px] text-muted-foreground">{status?.memory_events?.stored ?? 0} stored of {status?.memory_events?.total ?? 0}</span>
          </div>
          <div className="scroll-thin max-h-[58vh] overflow-y-auto">
            {(events || []).map((m) => (
              <div key={m.id} className="flex items-start gap-3 border-b border-white/[0.05] px-4 py-2.5 last:border-0">
                <span className={`mono mt-0.5 w-20 shrink-0 text-[10.5px] ${KIND_COLORS[m.kind] || "text-muted-foreground"}`}>{m.kind}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12.5px] text-foreground/95">{m.summary}</div>
                  <div className="mt-0.5 text-[10.5px] text-muted-foreground">{m.ref_id} · {timeAgo(m.created_at)}</div>
                </div>
                <StatusBadge status={m.status === "stored" ? "stored" : m.status === "failed" ? "failed" : "queued"} />
              </div>
            ))}
            {events && events.length === 0 && <div className="p-8 text-center text-[12.5px] text-muted-foreground">No memory writes yet.</div>}
            {!events && <div className="p-8 text-center text-[12.5px] text-muted-foreground">Loading…</div>}
          </div>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <Card className="border-white/8 bg-card/80">
          <CardContent className="p-4">
            <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-white">
              <StickyNote className="size-4 text-indigo-300" /> Add a memory
            </div>
            <p className="mb-3 text-[11.5px] leading-relaxed text-muted-foreground">Retain a fact, convention or lesson straight into the bank. Tagged <span className="mono">type:memory</span> and scoped to this project.</p>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Retry allowlist for payments must exclude 429 from the idempotency cache." className="min-h-[90px] border-white/10 bg-white/[0.03] text-[12.5px]" />
            <Button onClick={remember} disabled={saving || !note.trim()} size="sm" className="mt-3 h-8 w-full bg-indigo-500 text-white hover:bg-indigo-400">
              {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Database className="size-3.5" />} {saving ? "Retaining…" : "Retain in Hindsight"}
            </Button>
          </CardContent>
        </Card>
        <Card className="border-white/8 bg-card/80">
          <CardContent className="p-4">
            <div className="mb-2 text-[13px] font-semibold text-white">Bank stats</div>
            <pre className="scroll-thin max-h-56 overflow-auto rounded-lg bg-black/30 p-3 text-[10.5px] leading-relaxed text-muted-foreground">
              {JSON.stringify(status?.stats || { note: "Hindsight offline or stats unavailable" }, null, 2)}
            </pre>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
