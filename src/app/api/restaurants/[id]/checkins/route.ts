import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { beijingDate } from "@/lib/decision-engine/engine";
import { getRestaurantDetail } from "@/lib/queries";

function parseRating(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 10) return NaN;
  return n;
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser();
  if (error) return error;

  const { id } = await context.params;
  let body: {
    roomCode?: string;
    windowId?: string | null;
    rating?: number | null;
    mealDate?: string;
  };
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const rating = parseRating(body.rating);
  if (Number.isNaN(rating)) {
    return NextResponse.json({ error: "评分需为 1–10 的整数" }, { status: 400 });
  }

  const db = getDb();
  const exists = db.prepare("SELECT id FROM restaurants WHERE id = ?").get(id);
  if (!exists) {
    return NextResponse.json({ error: "餐厅不存在" }, { status: 404 });
  }

  let windowId: string | null = null;
  if (typeof body.windowId === "string" && body.windowId.trim()) {
    const win = db
      .prepare("SELECT id FROM windows WHERE id = ? AND restaurant_id = ?")
      .get(body.windowId.trim(), id);
    if (!win) {
      return NextResponse.json({ error: "窗口不存在" }, { status: 400 });
    }
    windowId = body.windowId.trim();
  }

  const checkinId = crypto.randomUUID();
  const now = new Date();
  const mealDate =
    typeof body.mealDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.mealDate)
      ? body.mealDate
      : beijingDate(now);
  const roomCode = body.roomCode?.trim().toUpperCase() || null;

  db.prepare(
    `INSERT INTO checkins (id, user_id, restaurant_id, window_id, rating, meal_date, room_code, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    checkinId,
    user.id,
    id,
    windowId,
    rating,
    mealDate,
    roomCode,
    now.toISOString()
  );

  return NextResponse.json(
    {
      checkin: {
        id: checkinId,
        restaurantId: id,
        windowId,
        rating,
        mealDate,
        roomCode,
        createdAt: now.toISOString(),
      },
      restaurant: getRestaurantDetail(id),
    },
    { status: 201 }
  );
}
