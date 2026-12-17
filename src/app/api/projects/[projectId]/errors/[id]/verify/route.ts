import { NextResponse } from "next/server";
import { authorizeProject } from "@/lib/api-auth";
import { verifyFix } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: Request, { params }: { params: Promise<{ projectId: string; id: string }> }) {
  const { projectId, id } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  try {
    const body = await req.json();
    if (!body.fix_summary || !body.root_cause || !body.verification_evidence) {
      return NextResponse.json(
        { error: "root_cause, fix_summary and verification_evidence are required to verify a fix" },
        { status: 400 }
      );
    }
    const result = await verifyFix(
      id,
      {
        root_cause: String(body.root_cause),
        fix_summary: String(body.fix_summary),
        fix_steps: body.fix_steps ? String(body.fix_steps) : "",
        verification: String(body.verification || "manual"),
        verification_evidence: String(body.verification_evidence),
        verified_by: String(body.verified_by || body.actor || a.ctx.actor),
        attempt_id: body.attempt_id ? String(body.attempt_id) : undefined,
        confidence: body.confidence !== undefined ? Number(body.confidence) : 90,
      },
      projectId
    );
    if (!result) return NextResponse.json({ error: "error case not found" }, { status: 404 });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
