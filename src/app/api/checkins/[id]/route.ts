import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { listUserCheckins } from "@/lib/queries";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser();
  if (error) return error;

  const { id } = await context.params;
  let body: {
    restaurantId?: string;
    windowId?: string | null;
    rating?: number | null;
    mealDate?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }

  const db = getDb();
  const row = db
    .prepare(
      "SELECT id, user_id, restaurant_id, window_id, rating, meal_date FROM checkins WHERE id = ?"
    )
    .get(id) as
    | {
        id: string;
        user_id: string;
        restaurant_id: string;
        window_id: string | null;
        rating: number | null;
        meal_date: string;
      }
    | undefined;

  if (!row || row.user_id !== user.id) {
    return NextResponse.json({ error: "记录不存在" }, { status: 404 });
  }

  const nextRestaurantId =
    typeof body.restaurantId === "string" && body.restaurantId.trim()
      ? body.restaurantId.trim()
      : row.restaurant_id;

  const restExists = db
    .prepare("SELECT id FROM restaurants WHERE id = ?")
    .get(nextRestaurantId);
  if (!restExists) {
    return NextResponse.json({ error: "餐厅不存在" }, { status: 400 });
  }

  let nextWindowId: string | null =
    body.windowId !== undefined
      ? body.windowId
      : nextRestaurantId === row.restaurant_id
      ? row.window_id
      : null;

  if (nextWindowId) {
    const win = db
      .prepare("SELECT id FROM windows WHERE id = ? AND restaurant_id = ?")
      .get(nextWindowId, nextRestaurantId);
    if (!win) nextWindowId = null;
  }

  let nextRating = row.rating;
  if (body.rating !== undefined) {
    if (body.rating === null) {
      nextRating = null;
    } else {
      const n = Number(body.rating);
      if (!Number.isInteger(n) || n < 1 || n > 10) {
        return NextResponse.json(
          { error: "评分需为 1–10 的整数" },
          { status: 400 }
        );
      }
      nextRating = n;
    }
  }

  const nextMealDate =
    typeof body.mealDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.mealDate)
      ? body.mealDate
      : row.meal_date;

  db.prepare(
    `UPDATE checkins
     SET restaurant_id = ?, window_id = ?, rating = ?, meal_date = ?
     WHERE id = ?`
  ).run(nextRestaurantId, nextWindowId, nextRating, nextMealDate, id);

  return NextResponse.json({ checkins: listUserCheckins(user.id) });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser();
  if (error) return error;

  const { id } = await context.params;
  const db = getDb();
  const res = db
    .prepare("DELETE FROM checkins WHERE id = ? AND user_id = ?")
    .run(id, user.id);

  if (res.changes === 0) {
    return NextResponse.json({ error: "记录不存在" }, { status: 404 });
  }

  return NextResponse.json({ checkins: listUserCheckins(user.id) });
}
