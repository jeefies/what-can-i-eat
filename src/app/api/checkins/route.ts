import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { listUserCheckins } from "@/lib/queries";

export async function GET() {
  const { user, error } = await requireUser();
  if (error) return error;

  return NextResponse.json({ checkins: listUserCheckins(user.id) });
}
