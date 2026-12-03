import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { listRestaurantRevisions } from "@/lib/queries";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { error } = await requireUser();
  if (error) return error;

  const { id } = await context.params;
  const revisions = listRestaurantRevisions(id);
  return NextResponse.json({ revisions });
}
