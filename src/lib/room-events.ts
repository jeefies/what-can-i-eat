import { EventEmitter } from "node:events";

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
