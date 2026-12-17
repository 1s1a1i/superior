import { NextResponse } from "next/server";
import { seedDatabase } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Seed the project brain.
 * - First run (empty database): allowed without a secret — `POST /api/seed`.
 * - Force reset (wipes state): requires `SEED_SECRET` to be configured AND sent as `x-seed-secret`
 *   (or `?secret=`), so a public deployment cannot be wiped by visitors.
 */
export async function POST(req: Request) {
  const url = new URL(req.url);
  const force = url.searchParams.get("force") === "1" || url.searchParams.get("force") === "true";
  const configured = process.env.SEED_SECRET || "";
  if (force) {
    const provided = req.headers.get("x-seed-secret") || url.searchParams.get("secret") || "";
    if (!configured || provided !== configured) {
      return NextResponse.json({ error: "force reset is disabled (set SEED_SECRET and pass x-seed-secret)" }, { status: 403 });
    }
  }
  const result = await seedDatabase(force);
  return NextResponse.json(result);
}
