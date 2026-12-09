import { EventEmitter } from "node:events";
import type { MealBroadcast } from "./types";

const globalForEvents = globalThis as unknown as {
  __eatRoomEmitter?: EventEmitter;
};

function getEmitter(): EventEmitter {
  if (!globalForEvents.__eatRoomEmitter) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(200);
    globalForEvents.__eatRoomEmitter = emitter;
  }
  return globalForEvents.__eatRoomEmitter;
}

export function emitRoomUpdate(roomCode: string) {
  getEmitter().emit(`room:${roomCode.toUpperCase()}`, Date.now());
}

export function subscribeRoomUpdate(
  roomCode: string,
  listener: () => void
): () => void {
  const channel = `room:${roomCode.toUpperCase()}`;
  const emitter = getEmitter();
  emitter.on(channel, listener);
  return () => {
    emitter.off(channel, listener);
  };
}

export function emitBroadcast(broadcast: MealBroadcast) {
  getEmitter().emit("broadcast:new", broadcast);
}

export function subscribeBroadcast(
  listener: (broadcast: MealBroadcast) => void
): () => void {
  const emitter = getEmitter();
  emitter.on("broadcast:new", listener);
  return () => {
    emitter.off("broadcast:new", listener);
  };
}
