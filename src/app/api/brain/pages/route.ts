import { NextResponse } from "next/server";
import { DEFAULT_BANK, hsPageTree, type HsMentalModel } from "@/lib/hindsight";
import { getBrainModels } from "@/lib/queries";

export const dynamic = "force-dynamic";

export interface BrainPageView {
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

export type PagesPayload = {
  ok: boolean;
  error?: string;
  pages: BrainPageView[];
  tree: unknown[];
  bank: string;
};

export async function getPagesPayload(force = false): Promise<PagesPayload> {
  const brain = await getBrainModels(force);
  if (!brain.ok) {
    return { ok: false, error: brain.error, pages: [], tree: [], bank: DEFAULT_BANK };
  }
  const tree = await hsPageTree(DEFAULT_BANK);
  const models: HsMentalModel[] = brain.models;
  const pages: BrainPageView[] = models.map((m) => ({
    id: m.id,
    name: m.name,
    content: (m.content || "").trim(),
    source_query: m.source_query || "",
    tags: m.tags || [],
    is_stale: !!m.is_stale,
    last_refreshed_at: m.last_refreshed_at || null,
    created_at: m.created_at || null,
    is_page: !!(m.is_page || m.is_knowledge_page),
  }));
  // Order: Project Brief first, then the rest by last refreshed / name
  const order = ["Project Brief", "Architecture", "Decisions Log", "Known Failure Patterns", "Current Progress", "GitHub Pulse"];
  pages.sort((a, b) => {
    const ai = order.findIndex((o) => a.name.toLowerCase().includes(o.toLowerCase()));
    const bi = order.findIndex((o) => b.name.toLowerCase().includes(o.toLowerCase()));
    if (ai !== -1 || bi !== -1) return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    return a.name.localeCompare(b.name);
  });
  return { ok: true, pages, tree, bank: DEFAULT_BANK };
}

export async function GET(req: Request) {
  const force = new URL(req.url).searchParams.get("refresh") === "1";
  const data = await getPagesPayload(force);
  return NextResponse.json(data);
}
