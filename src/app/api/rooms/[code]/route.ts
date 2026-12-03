import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getRoomDetail } from "@/lib/queries";
import { emitRoomUpdate } from "@/lib/room-events";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { error } = await requireUser();
  if (error) return error;

  const { code } = await context.params;
  const room = getRoomDetail(code);
  if (!room) {
    return NextResponse.json({ error: "房间不存在" }, { status: 404 });
  }
  return NextResponse.json({ room });
}

/** Join room */
export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { user, error } = await requireUser();
  if (error) return error;

  const { code } = await context.params;
  const normalized = code.trim().toUpperCase();
  const db = getDb();
  const room = db
    .prepare("SELECT code, status FROM rooms WHERE code = ?")
    .get(normalized) as { code: string; status: string } | undefined;

  if (!room) {
    return NextResponse.json({ error: "房间不存在" }, { status: 404 });
  }
  if (room.status === "closed") {
    return NextResponse.json({ error: "该房间已关闭" }, { status: 400 });
  }

  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO room_members
      (room_code, user_id, excluded_zone_ids, excluded_restaurant_ids, excluded_tags, ready, joined_at)
     VALUES (?, ?, '[]', '[]', '[]', 0, ?)`
  ).run(normalized, user.id, now);
  db.prepare("UPDATE rooms SET updated_at = ? WHERE code = ?").run(
    now,
    normalized
  );

  emitRoomUpdate(normalized);
  return NextResponse.json({ room: getRoomDetail(normalized) });
}

/** Update current member's round exclusions & ready state */
export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { user, error } = await requireUser();
  if (error) return error;

  const { code } = await context.params;
  const normalized = code.trim().toUpperCase();
  let body: {
    excludedZoneIds?: string[];
    excludedRestaurantIds?: string[];
    excludedTags?: string[];
    ready?: boolean;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }

  const db = getDb();
  const room = db
    .prepare("SELECT code, status FROM rooms WHERE code = ?")
    .get(normalized) as { code: string; status: string } | undefined;
  if (!room) {
    return NextResponse.json({ error: "房间不存在" }, { status: 404 });
  }
  if (room.status === "closed") {
    return NextResponse.json({ error: "房间已关闭" }, { status: 400 });
  }

  const now = new Date().toISOString();
  // Ensure user is a member
  db.prepare(
    `INSERT OR IGNORE INTO room_members
      (room_code, user_id, excluded_zone_ids, excluded_restaurant_ids, excluded_tags, ready, joined_at)
     VALUES (?, ?, '[]', '[]', '[]', 0, ?)`
  ).run(normalized, user.id, now);

  const member = db
    .prepare(
      `SELECT excluded_zone_ids, excluded_restaurant_ids, excluded_tags, ready
       FROM room_members WHERE room_code = ? AND user_id = ?`
    )
    .get(normalized, user.id) as {
    excluded_zone_ids: string;
    excluded_restaurant_ids: string;
    excluded_tags: string;
    ready: number;
  };

  const nextZones = Array.isArray(body.excludedZoneIds)
    ? JSON.stringify(body.excludedZoneIds)
    : member.excluded_zone_ids;
  const nextRests = Array.isArray(body.excludedRestaurantIds)
    ? JSON.stringify(body.excludedRestaurantIds)
    : member.excluded_restaurant_ids;
  const nextTags = Array.isArray(body.excludedTags)
    ? JSON.stringify(body.excludedTags)
    : member.excluded_tags;
  const nextReady =
    typeof body.ready === "boolean" ? (body.ready ? 1 : 0) : member.ready;

  db.prepare(
    `UPDATE room_members
     SET excluded_zone_ids = ?, excluded_restaurant_ids = ?, excluded_tags = ?, ready = ?
     WHERE room_code = ? AND user_id = ?`
  ).run(nextZones, nextRests, nextTags, nextReady, normalized, user.id);

  db.prepare("UPDATE rooms SET updated_at = ? WHERE code = ?").run(
    now,
    normalized
  );

  emitRoomUpdate(normalized);
  return NextResponse.json({ room: getRoomDetail(normalized) });
}

/** Close room (host or admin) */
export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { user, error } = await requireUser();
  if (error) return error;

  const { code } = await context.params;
  const normalized = code.trim().toUpperCase();
  const db = getDb();
  const room = db
    .prepare("SELECT code, host_user_id FROM rooms WHERE code = ?")
    .get(normalized) as { code: string; host_user_id: string } | undefined;

  if (!room) {
    return NextResponse.json({ error: "房间不存在" }, { status: 404 });
  }
  if (room.host_user_id !== user.id && user.role !== "admin") {
    return NextResponse.json(
      { error: "仅房主或管理员可关闭房间" },
      { status: 403 }
    );
  }

  db.prepare(
    "UPDATE rooms SET status = 'closed', updated_at = ? WHERE code = ?"
  ).run(new Date().toISOString(), normalized);

  emitRoomUpdate(normalized);
  return NextResponse.json({ ok: true });
}
