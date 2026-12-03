import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function GET() {
  const { user, error } = await requireUser();
  if (error) return error;

  const db = getDb();
  const checkins = db
    .prepare(
      `SELECT c.id, c.restaurant_id, r.name as restaurant_name, z.name as zone_name, c.room_code, c.created_at
       FROM checkins c
       JOIN restaurants r ON r.id = c.restaurant_id
       JOIN zones z ON z.id = r.zone_id
       WHERE c.user_id = ?
       ORDER BY c.created_at DESC
       LIMIT 30`
    )
    .all(user.id) as Array<{
    id: string;
    restaurant_id: string;
    restaurant_name: string;
    zone_name: string;
    room_code: string | null;
    created_at: string;
  }>;

  return NextResponse.json({
    user,
    checkins: checkins.map((c) => ({
      id: c.id,
      restaurantId: c.restaurant_id,
      restaurantName: c.restaurant_name,
      zoneName: c.zone_name,
      roomCode: c.room_code,
      createdAt: c.created_at,
    })),
  });
}

export async function PATCH(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error) return error;

  let body: { region?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }

  const region = (body.region ?? "").trim().slice(0, 20);
  if (!region) {
    return NextResponse.json({ error: "地区不能为空" }, { status: 400 });
  }

  const db = getDb();
  db.prepare("UPDATE users SET region = ? WHERE id = ?").run(region, user.id);

  return NextResponse.json({
    user: { ...user, region },
  });
}
