import { NextResponse } from "next/server";
import { getComponents } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ components: await getComponents() });
}
