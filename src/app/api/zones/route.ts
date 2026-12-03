import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { listZones } from "@/lib/queries";

export async function GET() {
  const { error } = await requireUser();
  if (error) return error;
  return NextResponse.json({ zones: listZones() });
}
