import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { listStrategies, runDecision } from "@/lib/decision-engine";
import { filterCandidatesByExclusions, listRestaurants } from "@/lib/queries";

export async function GET() {
  const { error } = await requireUser();
  if (error) return error;

  return NextResponse.json({ strategies: listStrategies() });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error) return error;

  let body: {
    excludedZoneIds?: string[];
    excludedRestaurantIds?: string[];
    excludedTags?: string[];
    includePersonalBlacklist?: boolean;
    strategyId?: string;
  };
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const all = listRestaurants();
  const excludedRestaurantIds = new Set(body.excludedRestaurantIds ?? []);

  // By default, exclude user's personal blacklist automatically
  if (body.includePersonalBlacklist !== false) {
    for (const r of all) {
      if (r.blacklists.some((b) => b.userId === user.id)) {
        excludedRestaurantIds.add(r.id);
      }
    }
  }

  const candidates = filterCandidatesByExclusions(all, {
    excludedZoneIds: body.excludedZoneIds,
    excludedRestaurantIds: Array.from(excludedRestaurantIds),
    excludedTags: body.excludedTags,
  });

  if (candidates.length === 0) {
    return NextResponse.json(
      {
        error: "所有餐厅都被排除啦，放宽一点条件再抽吧！",
        remainingCount: 0,
        totalCount: all.length,
      },
      { status: 400 }
    );
  }

  const result = runDecision(
    {
      mode: "solo",
      participantUserIds: [user.id],
      candidates,
      now: new Date(),
    },
    body.strategyId
  );

  return NextResponse.json({
    result,
    remainingCount: candidates.length,
    totalCount: all.length,
  });
}
