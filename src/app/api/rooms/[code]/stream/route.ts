import { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getRoomDetail } from "@/lib/queries";
import { subscribeRoomUpdate } from "@/lib/room-events";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { code } = await context.params;
  const normalized = code.trim().toUpperCase();
  const initialRoom = getRoomDetail(normalized);
  if (!initialRoom) {
    return new Response("Not Found", { status: 404 });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const send = (payload: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(payload)}\n\n`)
          );
        } catch {
          closed = true;
        }
      };

      // Send initial snapshot immediately
      send({ type: "room", room: initialRoom });

      const unsubscribe = subscribeRoomUpdate(normalized, () => {
        const latest = getRoomDetail(normalized);
        if (latest) {
          send({ type: "room", room: latest });
        }
      });

      const heartbeat = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(": ping\n\n"));
        } catch {
          closed = true;
        }
      }, 20000);

      req.signal.addEventListener("abort", () => {
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
