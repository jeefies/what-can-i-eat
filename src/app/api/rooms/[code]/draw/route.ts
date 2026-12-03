import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { runDecision } from "@/lib/decision-engine";
import {
  filterCandidatesByExclusions,
  getRoomDetail,
  listRestaurants,
} from "@/lib/queries";
import { emitRoomUpdate } from "@/lib/room-events";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { user, error } = await requireUser();
  if (error) return error;

  const { code } = await context.params;
  const normalized = code.trim().toUpperCase();
  const room = getRoomDetail(normalized);

  if (!room) {
    return NextResponse.json({ error: "房间不存在" }, { status: 404 });
  }
  if (room.status === "closed") {
    return NextResponse.json({ error: "房间已关闭" }, { status: 400 });
  }
  if (room.hostUserId !== user.id && user.role !== "admin") {
    return NextResponse.json(
      { error: "仅房主可以触发同步开奖" },
      { status: 403 }
    );
  }

  let body: { excludePreviousResult?: boolean; strategyId?: string };
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const all = listRestaurants();
  const excludedRestaurants = new Set(room.mergedExcludedRestaurantIds);
  if (body.excludePreviousResult && room.resultRestaurant) {
    excludedRestaurants.add(room.resultRestaurant.id);
  }

  const candidates = filterCandidatesByExclusions(all, {
    excludedZoneIds: room.mergedExcludedZoneIds,
    excludedRestaurantIds: Array.from(excludedRestaurants),
    excludedTags: room.mergedExcludedTags,
  });

  if (candidates.length === 0) {
    return NextResponse.json(
      {
        error:
          "大家把候选餐厅全都排除光啦！请至少有一位同学放宽一下排除条件再抽。",
      },
      { status: 400 }
    );
  }

  const decision = runDecision(
    {
      mode: "room",
      participantUserIds: room.members.map((m) => m.userId),
      candidates,
      now: new Date(),
    },
    body.strategyId
  );

  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE rooms
     SET status = 'drawn',
         result_restaurant_id = ?,
         result_reason = ?,
         draw_count = draw_count + 1,
         updated_at = ?
     WHERE code = ?`
  ).run(decision.picked.id, decision.reason, now, normalized);

  emitRoomUpdate(normalized);
  return NextResponse.json({ room: getRoomDetail(normalized) });
}
