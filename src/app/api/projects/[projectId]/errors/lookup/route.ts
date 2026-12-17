import { NextResponse } from "next/server";
import { authorizeProject } from "@/lib/api-auth";
import { searchErrors } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  const q = new URL(req.url).searchParams.get("q") || "";
  return NextResponse.json(await searchErrors(q, projectId));
}
