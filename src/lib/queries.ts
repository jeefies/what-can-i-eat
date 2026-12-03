import { getDb, safeParseStringArray } from "./db";
import type {
  PublicUserBadge,
  Restaurant,
  RestaurantComment,
  RestaurantDetail,
  RestaurantRevision,
  RoomDetail,
  RoomMemberState,
  RoomSummary,
  Zone,
} from "./types";

export function listZones(): Zone[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT z.id, z.name, z.description, z.sort_order, z.created_at,
              COUNT(r.id) as restaurant_count
       FROM zones z
       LEFT JOIN restaurants r ON r.zone_id = z.id
       GROUP BY z.id
       ORDER BY z.sort_order ASC, z.created_at ASC`
    )
    .all() as Array<{
    id: string;
    name: string;
    description: string;
    sort_order: number;
    created_at: string;
    restaurant_count: number;
  }>;

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    sortOrder: r.sort_order,
    createdAt: r.created_at,
    restaurantCount: Number(r.restaurant_count),
  }));
}

export function listRestaurants(): Restaurant[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT r.id, r.zone_id, z.name as zone_name, r.name, r.tags, r.note,
              r.head_revision_id, r.created_at, r.updated_at,
              (SELECT COUNT(*) FROM comments c WHERE c.restaurant_id = r.id) as comment_count,
              (SELECT COUNT(*) FROM restaurant_revisions rv WHERE rv.restaurant_id = r.id) as revision_count
       FROM restaurants r
       JOIN zones z ON z.id = r.zone_id
       ORDER BY z.sort_order ASC, r.updated_at DESC`
    )
    .all() as Array<{
    id: string;
    zone_id: string;
    zone_name: string;
    name: string;
    tags: string;
    note: string;
    head_revision_id: string | null;
    created_at: string;
    updated_at: string;
    comment_count: number;
    revision_count: number;
  }>;

  const prefRows = db
    .prepare(
      `SELECT p.restaurant_id, p.type, p.created_at, u.id as user_id, u.username, u.region
       FROM preferences p
       JOIN users u ON u.id = p.user_id
       ORDER BY p.created_at DESC`
    )
    .all() as Array<{
    restaurant_id: string;
    type: "favorite" | "blacklist";
    created_at: string;
    user_id: string;
    username: string;
    region: string;
  }>;

  const checkinRows = db
    .prepare(
      `SELECT c.restaurant_id, c.created_at, u.id as user_id, u.username, u.region
       FROM checkins c
       JOIN users u ON u.id = c.user_id
       ORDER BY c.created_at DESC
       LIMIT 300`
    )
    .all() as Array<{
    restaurant_id: string;
    created_at: string;
    user_id: string;
    username: string;
    region: string;
  }>;

  const favMap = new Map<string, PublicUserBadge[]>();
  const blkMap = new Map<string, PublicUserBadge[]>();
  for (const p of prefRows) {
    const badge: PublicUserBadge = {
      userId: p.user_id,
      username: p.username,
      region: p.region,
      createdAt: p.created_at,
    };
    const target = p.type === "favorite" ? favMap : blkMap;
    const list = target.get(p.restaurant_id) ?? [];
    list.push(badge);
    target.set(p.restaurant_id, list);
  }

  const checkinMap = new Map<string, PublicUserBadge[]>();
  for (const c of checkinRows) {
    const list = checkinMap.get(c.restaurant_id) ?? [];
    if (list.length < 15) {
      list.push({
        userId: c.user_id,
        username: c.username,
        region: c.region,
        createdAt: c.created_at,
      });
      checkinMap.set(c.restaurant_id, list);
    }
  }

  return rows.map((r) => ({
    id: r.id,
    zoneId: r.zone_id,
    zoneName: r.zone_name,
    name: r.name,
    tags: safeParseStringArray(r.tags),
    note: r.note,
    headRevisionId: r.head_revision_id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    favorites: favMap.get(r.id) ?? [],
    blacklists: blkMap.get(r.id) ?? [],
    recentCheckins: checkinMap.get(r.id) ?? [],
    commentCount: Number(r.comment_count),
    revisionCount: Number(r.revision_count),
  }));
}

export function getRestaurantDetail(id: string): RestaurantDetail | null {
  const all = listRestaurants();
  const found = all.find((r) => r.id === id);
  if (!found) return null;

  const db = getDb();
  const commentRows = db
    .prepare(
      `SELECT c.id, c.restaurant_id, c.user_id, u.username, u.region as user_region, c.content, c.created_at
       FROM comments c
       JOIN users u ON u.id = c.user_id
       WHERE c.restaurant_id = ?
       ORDER BY c.created_at DESC`
    )
    .all(id) as Array<{
    id: string;
    restaurant_id: string;
    user_id: string;
    username: string;
    user_region: string;
    content: string;
    created_at: string;
  }>;

  const comments: RestaurantComment[] = commentRows.map((c) => ({
    id: c.id,
    restaurantId: c.restaurant_id,
    userId: c.user_id,
    username: c.username,
    userRegion: c.user_region,
    content: c.content,
    createdAt: c.created_at,
  }));

  return {
    ...found,
    comments,
  };
}

export function listRestaurantRevisions(
  restaurantId: string
): RestaurantRevision[] {
  const db = getDb();
  const headRow = db
    .prepare("SELECT head_revision_id FROM restaurants WHERE id = ?")
    .get(restaurantId) as { head_revision_id: string | null } | undefined;
  const headId = headRow?.head_revision_id ?? null;

  const zoneMap = new Map<string, string>();
  const zoneRows = db.prepare("SELECT id, name FROM zones").all() as Array<{
    id: string;
    name: string;
  }>;
  for (const z of zoneRows) zoneMap.set(z.id, z.name);

  const rows = db
    .prepare(
      `SELECT id, restaurant_id, parent_id, reverted_from_id, zone_id, name, tags, note,
              message, author_id, author_username, created_at
       FROM restaurant_revisions
       WHERE restaurant_id = ?
       ORDER BY created_at ASC`
    )
    .all(restaurantId) as Array<{
    id: string;
    restaurant_id: string;
    parent_id: string | null;
    reverted_from_id: string | null;
    zone_id: string;
    name: string;
    tags: string;
    note: string;
    message: string;
    author_id: string | null;
    author_username: string;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    restaurantId: r.restaurant_id,
    parentId: r.parent_id,
    revertedFromId: r.reverted_from_id,
    zoneId: r.zone_id,
    zoneName: zoneMap.get(r.zone_id) ?? "已删除区域",
    name: r.name,
    tags: safeParseStringArray(r.tags),
    note: r.note,
    message: r.message,
    authorId: r.author_id,
    authorUsername: r.author_username,
    createdAt: r.created_at,
    isHead: r.id === headId,
  }));
}

export function filterCandidatesByExclusions(
  restaurants: Restaurant[],
  exclusions: {
    excludedZoneIds?: string[];
    excludedRestaurantIds?: string[];
    excludedTags?: string[];
  }
): Restaurant[] {
  const zoneSet = new Set(exclusions.excludedZoneIds ?? []);
  const restSet = new Set(exclusions.excludedRestaurantIds ?? []);
  const tagSet = new Set(exclusions.excludedTags ?? []);

  return restaurants.filter((r) => {
    if (zoneSet.has(r.zoneId)) return false;
    if (restSet.has(r.id)) return false;
    if (tagSet.size > 0 && r.tags.some((t) => tagSet.has(t))) return false;
    return true;
  });
}

export function listActiveRooms(): RoomSummary[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT rm.code, u.username as host_username, rm.status, rm.updated_at,
              r.name as result_restaurant_name,
              (SELECT COUNT(*) FROM room_members m WHERE m.room_code = rm.code) as member_count
       FROM rooms rm
       JOIN users u ON u.id = rm.host_user_id
       LEFT JOIN restaurants r ON r.id = rm.result_restaurant_id
       WHERE rm.status != 'closed'
       ORDER BY rm.updated_at DESC
       LIMIT 30`
    )
    .all() as Array<{
    code: string;
    host_username: string;
    status: "open" | "drawn" | "closed";
    updated_at: string;
    result_restaurant_name: string | null;
    member_count: number;
  }>;

  return rows.map((row) => ({
    code: row.code,
    hostUsername: row.host_username,
    status: row.status,
    memberCount: Number(row.member_count),
    resultRestaurantName: row.result_restaurant_name,
    updatedAt: row.updated_at,
  }));
}

export function getRoomDetail(code: string): RoomDetail | null {
  const db = getDb();
  const normalizedCode = code.trim().toUpperCase();
  const room = db
    .prepare(
      `SELECT rm.code, rm.host_user_id, u.username as host_username, rm.status,
              rm.result_restaurant_id, rm.result_reason, rm.draw_count,
              rm.created_at, rm.updated_at
       FROM rooms rm
       JOIN users u ON u.id = rm.host_user_id
       WHERE rm.code = ?`
    )
    .get(normalizedCode) as
    | {
        code: string;
        host_user_id: string;
        host_username: string;
        status: "open" | "drawn" | "closed";
        result_restaurant_id: string | null;
        result_reason: string | null;
        draw_count: number;
        created_at: string;
        updated_at: string;
      }
    | undefined;

  if (!room) return null;

  const memberRows = db
    .prepare(
      `SELECT m.user_id, u.username, u.region, m.excluded_zone_ids,
              m.excluded_restaurant_ids, m.excluded_tags, m.ready, m.joined_at
       FROM room_members m
       JOIN users u ON u.id = m.user_id
       WHERE m.room_code = ?
       ORDER BY m.joined_at ASC`
    )
    .all(normalizedCode) as Array<{
    user_id: string;
    username: string;
    region: string;
    excluded_zone_ids: string;
    excluded_restaurant_ids: string;
    excluded_tags: string;
    ready: number;
    joined_at: string;
  }>;

  const allRestaurants = listRestaurants();

  const personalBlacklistByUser = new Map<string, string[]>();
  for (const r of allRestaurants) {
    for (const blk of r.blacklists) {
      const list = personalBlacklistByUser.get(blk.userId) ?? [];
      list.push(r.id);
      personalBlacklistByUser.set(blk.userId, list);
    }
  }

  const mergedZones = new Set<string>();
  const mergedRestaurants = new Set<string>();
  const mergedTags = new Set<string>();

  const members: RoomMemberState[] = memberRows.map((m) => {
    const personalBlacklistIds = personalBlacklistByUser.get(m.user_id) ?? [];
    const excludedZoneIds = safeParseStringArray(m.excluded_zone_ids);
    const excludedRestaurantIds = safeParseStringArray(m.excluded_restaurant_ids);
    const excludedTags = safeParseStringArray(m.excluded_tags);

    for (const id of personalBlacklistIds) mergedRestaurants.add(id);
    for (const id of excludedZoneIds) mergedZones.add(id);
    for (const id of excludedRestaurantIds) mergedRestaurants.add(id);
    for (const tag of excludedTags) mergedTags.add(tag);

    return {
      userId: m.user_id,
      username: m.username,
      region: m.region,
      isHost: m.user_id === room.host_user_id,
      ready: Boolean(m.ready),
      personalBlacklistIds,
      excludedZoneIds,
      excludedRestaurantIds,
      excludedTags,
      joinedAt: m.joined_at,
    };
  });

  const mergedExcludedZoneIds = Array.from(mergedZones);
  const mergedExcludedRestaurantIds = Array.from(mergedRestaurants);
  const mergedExcludedTags = Array.from(mergedTags);

  const candidates = filterCandidatesByExclusions(allRestaurants, {
    excludedZoneIds: mergedExcludedZoneIds,
    excludedRestaurantIds: mergedExcludedRestaurantIds,
    excludedTags: mergedExcludedTags,
  });

  const resultRestaurant = room.result_restaurant_id
    ? allRestaurants.find((r) => r.id === room.result_restaurant_id) ?? null
    : null;

  return {
    code: room.code,
    hostUserId: room.host_user_id,
    hostUsername: room.host_username,
    status: room.status,
    drawCount: Number(room.draw_count),
    resultRestaurant,
    resultReason: room.result_reason,
    members,
    mergedExcludedZoneIds,
    mergedExcludedRestaurantIds,
    mergedExcludedTags,
    remainingCount: candidates.length,
    totalCount: allRestaurants.length,
    createdAt: room.created_at,
    updatedAt: room.updated_at,
  };
}
