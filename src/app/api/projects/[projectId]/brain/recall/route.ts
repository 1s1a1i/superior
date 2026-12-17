import { NextResponse } from "next/server";
import { authorizeProject } from "@/lib/api-auth";
import { hsRecall } from "@/lib/hindsight";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  try {
    const body = await req.json();
    const query = String(body.query || "").trim();
    if (!query) return NextResponse.json({ error: "query is required" }, { status: 400 });
    const tags = Array.isArray(body.tags) && body.tags.length ? body.tags.map(String) : undefined;
    const r = await hsRecall(a.ctx.bank, query, {
      tags,
      tags_match: "any",
      max_tokens: body.max_tokens ? Number(body.max_tokens) : 1536,
      budget: body.budget || "mid",
    });
    const results = (r.results || []).map((x) => ({
      id: x.id,
      text: x.text,
      type: x.type || "world",
      context: x.context || "",
      tags: x.tags || [],
      mentioned_at: x.mentioned_at || null,
      document_id: x.document_id || null,
      score: x.scores ? Math.max(...Object.values(x.scores).filter((n) => typeof n === "number")) : null,
    }));
    return NextResponse.json({ ok: true, results, count: results.length });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e), results: [] }, { status: 502 });
  }
}
