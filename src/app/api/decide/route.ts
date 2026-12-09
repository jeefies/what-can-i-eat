import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { draw, drawGroup, NoCandidatesError } from "@/lib/decision-engine/engine";
import { KFC_UNIT_ID } from "@/lib/groups";
import {
  getDefaultGroupIds,
  listRestaurants,
  loadParticipantsMeals,
  restaurantsToEngineUnits,
} from "@/lib/queries";

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error) return error;

  let body: {
    stage?: "group" | "place";
    groupIds?: string[];
    likes?: string[];
    dislikes?: string[];
    noExplore?: boolean;
    includePersonalBlacklist?: boolean;
    drawnIds?: string[];
    lockedGroupId?: string | null;
  };
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const all = listRestaurants();
  const groupIds =
    Array.isArray(body.groupIds) && body.groupIds.length > 0
      ? body.groupIds
      : getDefaultGroupIds();

  const dislikes = new Set(body.dislikes ?? []);
  if (body.includePersonalBlacklist !== false) {
    for (const r of all) {
      if (r.blacklists.some((b) => b.userId === user.id)) {
        dislikes.add(r.id);
      }
    }
  }

  const mealsMap = loadParticipantsMeals([user.id]);
  const prevDrawn = Array.isArray(body.drawnIds) ? body.drawnIds : [];

  try {
    const engineInput = {
      units: restaurantsToEngineUnits(all),
      participants: [
        {
          userId: user.id,
          likes: Array.isArray(body.likes) ? body.likes : [],
          dislikes: Array.from(dislikes),
          noExplore: Boolean(body.noExplore),
          meals: mealsMap.get(user.id) ?? {},
        },
      ],
      groupIds,
      drawnIds: prevDrawn,
      lockedGroupId: body.lockedGroupId ?? null,
      now: new Date(),
      kfcUnitId: KFC_UNIT_ID,
    };

    if (body.stage === "group") {
      const gOut = drawGroup(engineInput);
      if (gOut.egg) {
        const picked = all.find((r) => r.id === gOut.egg!.unitId);
        if (!picked) {
          return NextResponse.json({ error: "未找到选中餐厅" }, { status: 500 });
        }
        return NextResponse.json({
          result: {
            stage: "place",
            picked,
            reason: gOut.egg.reason,
            groupId: null,
            egg: gOut.egg.egg,
            exhausted: false,
            relaxLevel: 0,
            relaxNotes: [],
            likeCount: 0,
            nextDrawnIds: [picked.id],
            nextLockedGroupId: null,
          },
        });
      }
      return NextResponse.json({
        result: {
          stage: "group",
          groupId: gOut.groupId,
          candidateCount: gOut.candidateCount,
          relaxLevel: gOut.relaxLevel,
          relaxNotes: gOut.relaxNotes,
          nextDrawnIds: [],
          nextLockedGroupId: gOut.groupId,
        },
      });
    }

    const out = draw(engineInput);

    const picked = all.find((r) => r.id === out.unitId);
    if (!picked) {
      return NextResponse.json({ error: "未找到选中餐厅" }, { status: 500 });
    }

    const nextDrawnIds = out.exhausted
      ? [out.unitId]
      : Array.from(new Set([...prevDrawn, out.unitId]));

    return NextResponse.json({
      result: {
        picked,
        reason: out.reason,
        groupId: out.groupId,
        egg: out.egg,
        exhausted: out.exhausted,
        relaxLevel: out.relaxLevel,
        relaxNotes: out.relaxNotes,
        likeCount: out.likeCount,
        nextDrawnIds,
        nextLockedGroupId: out.groupId ?? body.lockedGroupId ?? null,
      },
    });
  } catch (err) {
    if (err instanceof NoCandidatesError) {
      return NextResponse.json(
        { error: "所选大区域内没有可用餐厅，请调整条件后再试。" },
        { status: 400 }
      );
    }
    throw err;
  }
}
