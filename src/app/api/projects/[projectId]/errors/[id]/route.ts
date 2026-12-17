import { NextResponse } from "next/server";
import { authorizeProject } from "@/lib/api-auth";
import { getErrorDetail } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ projectId: string; id: string }> }) {
  const { projectId, id } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  const error = await getErrorDetail(id, projectId);
  if (!error) return NextResponse.json({ error: "error case not found" }, { status: 404 });
  return NextResponse.json({ error });
}
