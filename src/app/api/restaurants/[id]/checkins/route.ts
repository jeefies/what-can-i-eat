import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getRestaurantDetail } from "@/lib/queries";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser();
  if (error) return error;

  const { id } = await context.params;
  let body: { roomCode?: string };
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const db = getDb();
  const exists = db.prepare("SELECT id FROM restaurants WHERE id = ?").get(id);
  if (!exists) {
    return NextResponse.json({ error: "餐厅不存在" }, { status: 404 });
  }

  const checkinId = crypto.randomUUID();
  const now = new Date().toISOString();
  const roomCode = body.roomCode?.trim().toUpperCase() || null;

  db.prepare(
    `INSERT INTO checkins (id, user_id, restaurant_id, room_code, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(checkinId, user.id, id, roomCode, now);

  return NextResponse.json(
    {
      checkin: { id: checkinId, restaurantId: id, roomCode, createdAt: now },
      restaurant: getRestaurantDetail(id),
    },
    { status: 201 }
  );
}
