import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { NoCandidatesError } from "@/lib/decision-engine/engine";
import { getRoomDetail } from "@/lib/queries";
import { executeRoomDraw } from "@/lib/room-draw";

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

  let body: {
    stage?: "group" | "place";
    excludePreviousResult?: boolean;
    redraw?: boolean;
  };
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const isRedraw = Boolean(body.redraw ?? body.excludePreviousResult);
  const stage: "group" | "place" =
    body.stage === "group" || body.stage === "place"
      ? body.stage
      : isRedraw
      ? "place"
      : "group";

  try {
    const updated = executeRoomDraw(room, stage, isRedraw);
    return NextResponse.json({ room: updated });
  } catch (err) {
    if (err instanceof NoCandidatesError) {
      return NextResponse.json(
        {
          error: "所选大区域内没有可用餐厅，请调整大区域或条件后再试。",
        },
        { status: 400 }
      );
    }
    throw err;
  }
}
