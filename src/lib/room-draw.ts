import { getDb } from "./db";
import { draw, drawGroup } from "./decision-engine/engine";
import { KFC_UNIT_ID } from "./groups";
import {
  getRoomDetail,
  listRestaurants,
  loadParticipantsMeals,
  restaurantsToEngineUnits,
} from "./queries";
import { emitRoomUpdate } from "./room-events";
import type { RoomDetail, RoomDrawState } from "./types";

/**
 * 执行一次房间抽取（Stage 1 抽大区，或 Stage 2 抽具体饭店）并持久化 + 广播。
 */
export function executeRoomDraw(
  room: RoomDetail,
  stage: "group" | "place",
  isRedraw = false
): RoomDetail | null {
  const all = listRestaurants();
  const mealsMap = loadParticipantsMeals(room.members.map((m) => m.userId));

  const participants = room.members.map((m) => {
    const dislikes = new Set([
      ...m.dislikes,
      ...m.personalBlacklistIds,
      ...m.excludedTags,
      ...m.excludedRestaurantIds,
    ]);
    for (const r of all) {
      if (m.excludedZoneIds.includes(r.zoneId)) {
        dislikes.add(r.id);
      }
    }
    return {
      userId: m.userId,
      likes: m.likes,
      dislikes: Array.from(dislikes),
      noExplore: m.noExplore,
      meals: mealsMap.get(m.userId) ?? {},
    };
  });

  const prevDrawn = isRedraw ? room.drawState.drawnIds : [];
  const lockedGroupId =
    stage === "place" ? room.drawState.lockedGroupId : null;

  const engineInput = {
    units: restaurantsToEngineUnits(all),
    participants,
    groupIds: room.groupIds,
    drawnIds: prevDrawn,
    lockedGroupId,
    now: new Date(),
    kfcUnitId: KFC_UNIT_ID,
  };

  const db = getDb();
  const now = new Date().toISOString();

  if (stage === "group") {
    const gOut = drawGroup(engineInput);
    if (gOut.egg) {
      const nextDrawState: RoomDrawState = {
        drawnIds: [gOut.egg.unitId],
        lockedGroupId: null,
        exhausted: false,
        egg: gOut.egg.egg,
        relaxLevel: 0,
        relaxNotes: [],
        likeCount: 0,
      };
      db.prepare(
        `UPDATE rooms
         SET status = 'drawn',
             result_restaurant_id = ?,
             result_reason = ?,
             draw_state = ?,
             draw_count = draw_count + 1,
             updated_at = ?
         WHERE code = ?`
      ).run(
        gOut.egg.unitId,
        gOut.egg.reason,
        JSON.stringify(nextDrawState),
        now,
        room.code
      );
    } else {
      const nextDrawState: RoomDrawState = {
        drawnIds: [],
        lockedGroupId: gOut.groupId,
        groupCandidateCount: gOut.candidateCount,
        exhausted: false,
        egg: null,
        relaxLevel: gOut.relaxLevel,
        relaxNotes: gOut.relaxNotes,
        likeCount: 0,
      };
      db.prepare(
        `UPDATE rooms
         SET status = 'open',
             result_restaurant_id = NULL,
             result_reason = NULL,
             draw_state = ?,
             updated_at = ?
         WHERE code = ?`
      ).run(JSON.stringify(nextDrawState), now, room.code);
    }
    emitRoomUpdate(room.code);
    return getRoomDetail(room.code);
  }

  const out = draw(engineInput);
  const nextDrawState: RoomDrawState = {
    drawnIds: out.exhausted
      ? [out.unitId]
      : Array.from(new Set([...prevDrawn, out.unitId])),
    lockedGroupId: out.groupId ?? lockedGroupId,
    exhausted: out.exhausted,
    egg: out.egg,
    relaxLevel: out.relaxLevel,
    relaxNotes: out.relaxNotes,
    likeCount: out.likeCount,
  };

  db.prepare(
    `UPDATE rooms
     SET status = 'drawn',
         result_restaurant_id = ?,
         result_reason = ?,
         draw_state = ?,
         draw_count = draw_count + 1,
         updated_at = ?
     WHERE code = ?`
  ).run(
    out.unitId,
    out.reason,
    JSON.stringify(nextDrawState),
    now,
    room.code
  );

  emitRoomUpdate(room.code);
  return getRoomDetail(room.code);
}
