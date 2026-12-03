"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Dices,
  DoorOpen,
  Plus,
  RefreshCw,
  Trash2,
  Users,
  Wifi,
} from "lucide-react";
import type {
  Restaurant,
  RoomDetail,
  RoomSummary,
  UserPublic,
  Zone,
} from "@/lib/types";

interface RoomsTabProps {
  user: UserPublic;
  zones: Zone[];
  restaurants: Restaurant[];
  initialRoomCode?: string | null;
  onRefreshData: () => Promise<void>;
  onOpenRestaurant: (restaurantId: string) => void;
}

export function RoomsTab({
  user,
  zones,
  restaurants,
  initialRoomCode = null,
  onRefreshData,
  onOpenRestaurant,
}: RoomsTabProps) {
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [activeCode, setActiveCode] = useState<string | null>(
    initialRoomCode ? initialRoomCode.toUpperCase() : null
  );
  const [room, setRoom] = useState<RoomDetail | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [checkedIn, setCheckedIn] = useState(false);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadLobby = useCallback(async () => {
    try {
      const res = await fetch("/api/rooms");
      if (res.ok) {
        const data = await res.json();
        setRooms(data.rooms ?? []);
      }
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    if (!activeCode) {
      loadLobby();
    }
  }, [activeCode, loadLobby]);

  // Join and subscribe via SSE whenever activeCode changes
  useEffect(() => {
    if (!activeCode) {
      setRoom(null);
      setConnected(false);
      return;
    }

    let cancelled = false;
    let es: EventSource | null = null;

    async function joinAndSubscribe() {
      setError(null);
      setCheckedIn(false);
      try {
        const joinRes = await fetch(`/api/rooms/${activeCode}`, {
          method: "POST",
        });
        const joinData = await joinRes.json();
        if (cancelled) return;
        if (!joinRes.ok) {
          setError(joinData.error || "无法加入该房间");
          setActiveCode(null);
          return;
        }
        setRoom(joinData.room);

        es = new EventSource(`/api/rooms/${activeCode}/stream`);
        es.onopen = () => {
          if (!cancelled) setConnected(true);
        };
        es.onmessage = (evt) => {
          try {
            const payload = JSON.parse(evt.data);
            if (payload.type === "room" && payload.room) {
              setRoom(payload.room);
            }
          } catch {
            // ignore ping or parse error
          }
        };
        es.onerror = () => {
          if (!cancelled) setConnected(false);
        };
      } catch {
        if (!cancelled) {
          setError("加入房间失败");
        }
      }
    }

    joinAndSubscribe();

    return () => {
      cancelled = true;
      if (es) es.close();
    };
  }, [activeCode]);

  const myMember = useMemo(
    () => room?.members.find((m) => m.userId === user.id) ?? null,
    [room, user.id]
  );

  const allTags = useMemo(() => {
    const s = new Set<string>();
    for (const r of restaurants) {
      for (const t of r.tags) s.add(t);
    }
    return Array.from(s);
  }, [restaurants]);

  async function handleCreateRoom() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/rooms", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "创建房间失败");
        return;
      }
      setRoom(data.room);
      setActiveCode(data.room.code);
    } catch {
      setError("网络请求失败");
    } finally {
      setLoading(false);
    }
  }

  async function handleJoinByCode(e: React.FormEvent) {
    e.preventDefault();
    const code = joinCodeInput.trim().toUpperCase();
    if (code.length !== 4) {
      setError("请输入 4 位房间码");
      return;
    }
    setJoinCodeInput("");
    setActiveCode(code);
  }

  async function patchMyMember(patch: {
    excludedZoneIds?: string[];
    excludedRestaurantIds?: string[];
    excludedTags?: string[];
    ready?: boolean;
  }) {
    if (!room) return;
    setError(null);
    try {
      const res = await fetch(`/api/rooms/${room.code}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (res.ok && data.room) {
        setRoom(data.room);
      } else {
        setError(data.error || "更新状态失败");
      }
    } catch {
      setError("网络同步失败");
    }
  }

  function toggleMyZone(zoneId: string) {
    if (!myMember) return;
    const next = myMember.excludedZoneIds.includes(zoneId)
      ? myMember.excludedZoneIds.filter((x) => x !== zoneId)
      : [...myMember.excludedZoneIds, zoneId];
    patchMyMember({ excludedZoneIds: next });
  }

  function toggleMyTag(tag: string) {
    if (!myMember) return;
    const next = myMember.excludedTags.includes(tag)
      ? myMember.excludedTags.filter((x) => x !== tag)
      : [...myMember.excludedTags, tag];
    patchMyMember({ excludedTags: next });
  }

  function toggleMyRestaurant(restId: string) {
    if (!myMember) return;
    const next = myMember.excludedRestaurantIds.includes(restId)
      ? myMember.excludedRestaurantIds.filter((x) => x !== restId)
      : [...myMember.excludedRestaurantIds, restId];
    patchMyMember({ excludedRestaurantIds: next });
  }

  async function handleDraw(excludePreviousResult = false) {
    if (!room) return;
    setDrawing(true);
    setError(null);
    setCheckedIn(false);
    try {
      const res = await fetch(`/api/rooms/${room.code}/draw`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ excludePreviousResult }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "开奖失败");
        return;
      }
      setRoom(data.room);
    } catch {
      setError("开奖请求失败");
    } finally {
      setDrawing(false);
    }
  }

  async function handleCloseRoom() {
    if (!room) return;
    await fetch(`/api/rooms/${room.code}`, { method: "DELETE" });
    setActiveCode(null);
  }

  async function handleRoomCheckin() {
    if (!room?.resultRestaurant) return;
    const res = await fetch(
      `/api/restaurants/${room.resultRestaurant.id}/checkins`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roomCode: room.code }),
      }
    );
    if (res.ok) {
      setCheckedIn(true);
      await onRefreshData();
    }
  }

  async function copyRoomInvite() {
    if (!room) return;
    const url = `${window.location.origin}/room/${room.code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback ignored
    }
  }

  // ==================== LOBBY VIEW ====================
  if (!activeCode || !room) {
    return (
      <div className="space-y-5">
        <section className="m3-card-elevated p-6 sm:p-7 space-y-5">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">下课组队约饭</h2>
            <p
              className="text-sm mt-1"
              style={{ color: "var(--md-on-surface-variant)" }}
            >
              建房发链接到同学群，自动合并所有人的个人拉黑名单，各自再排除不想吃的，房主一键全员同步开奖！
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={loading}
              onClick={handleCreateRoom}
              className="m3-btn-filled py-3.5 px-5 text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {loading ? "正在创建..." : "一键创建约饭房间"}
            </button>

            <form onSubmit={handleJoinByCode} className="flex gap-2">
              <input
                type="text"
                maxLength={4}
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="输入 4 位房间码"
                className="m3-input flex-1 px-4 py-3 text-sm font-mono uppercase tracking-widest"
              />
              <button
                type="submit"
                className="m3-btn-tonal px-5 py-3 text-sm shrink-0 cursor-pointer"
              >
                加入
              </button>
            </form>
          </div>

          {error && (
            <div
              className="rounded-2xl px-4 py-3 text-sm font-medium"
              style={{
                backgroundColor: "var(--md-error-container)",
                color: "var(--md-on-error-container)",
              }}
            >
              {error}
            </div>
          )}
        </section>

        <section className="m3-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold flex items-center gap-1.5">
              <Users className="w-4 h-4" style={{ color: "var(--md-primary)" }} />
              进行中的房间
            </h3>
            <button
              type="button"
              onClick={loadLobby}
              className="text-xs px-2.5 py-1 rounded-full m3-btn-outlined cursor-pointer"
            >
              刷新
            </button>
          </div>

          {rooms.length === 0 ? (
            <div
              className="text-center py-8 text-sm"
              style={{ color: "var(--md-on-surface-variant)" }}
            >
              暂时没有活跃房间，点上方创建一个拉同学进来吧！
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-3">
              {rooms.map((rm) => (
                <button
                  key={rm.code}
                  type="button"
                  onClick={() => setActiveCode(rm.code)}
                  className="m3-card-tonal p-4 text-left hover:brightness-95 transition cursor-pointer flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-base tracking-wider">
                        {rm.code}
                      </span>
                      <span
                        className="text-[11px] px-2 py-0.5 rounded-full font-medium"
                        style={{
                          backgroundColor:
                            rm.status === "drawn"
                              ? "var(--md-primary-container)"
                              : "var(--md-surface-container-lowest)",
                          color:
                            rm.status === "drawn"
                              ? "var(--md-on-primary-container)"
                              : "var(--md-on-surface-variant)",
                        }}
                      >
                        {rm.status === "drawn"
                          ? `已开奖：${rm.resultRestaurantName ?? ""}`
                          : "正在筛选"}
                      </span>
                    </div>
                    <div
                      className="text-xs mt-1"
                      style={{ color: "var(--md-on-surface-variant)" }}
                    >
                      房主 @{rm.hostUsername} · {rm.memberCount} 人在房
                    </div>
                  </div>
                  <DoorOpen
                    className="w-5 h-5 shrink-0"
                    style={{ color: "var(--md-primary)" }}
                  />
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  // ==================== LIVE ROOM VIEW ====================
  const isHost = room.hostUserId === user.id || user.role === "admin";
  const readyCount = room.members.filter((m) => m.ready).length;

  return (
    <div className="space-y-5">
      {/* Room Top Header */}
      <section className="m3-card-elevated p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveCode(null)}
              className="w-9 h-9 rounded-full flex items-center justify-center m3-btn-outlined cursor-pointer"
              title="返回大厅"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-2xl font-bold tracking-widest">
                  {room.code}
                </span>
                <span
                  className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full font-medium"
                  style={{
                    backgroundColor: connected
                      ? "var(--md-primary-container)"
                      : "var(--md-surface-container-high)",
                    color: connected
                      ? "var(--md-on-primary-container)"
                      : "var(--md-on-surface-variant)",
                  }}
                >
                  <Wifi className="w-3 h-3" />
                  {connected ? "实时同步中" : "连接中"}
                </span>
              </div>
              <div
                className="text-xs mt-0.5"
                style={{ color: "var(--md-on-surface-variant)" }}
              >
                全员合并排除后剩余{" "}
                <strong style={{ color: "var(--md-primary)" }}>
                  {room.remainingCount}
                </strong>{" "}
                / {room.totalCount} 家候选
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={copyRoomInvite}
              className="m3-btn-tonal px-3.5 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  已复制邀请链接
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  复制邀请链接
                </>
              )}
            </button>
            {isHost && (
              <button
                type="button"
                onClick={handleCloseRoom}
                className="m3-btn-outlined px-3 py-2 text-xs inline-flex items-center gap-1 cursor-pointer"
                title="关闭房间"
              >
                <Trash2 className="w-3.5 h-3.5" />
                关闭
              </button>
            )}
          </div>
        </div>

        {/* Synced Result Card */}
        {room.resultRestaurant && (
          <div
            key={`${room.resultRestaurant.id}-${room.drawCount}`}
            className="animate-pop-in rounded-3xl p-5 space-y-3"
            style={{
              backgroundColor: "var(--md-primary-container)",
              color: "var(--md-on-primary-container)",
            }}
          >
            <div className="text-xs font-bold uppercase tracking-wider opacity-80">
              第 {room.drawCount} 次全员同步开奖结果
            </div>
            <div className="flex items-baseline justify-between gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => onOpenRestaurant(room.resultRestaurant!.id)}
                className="text-3xl font-bold hover:underline cursor-pointer"
              >
                {room.resultRestaurant.name}
              </button>
              <span className="text-xs font-semibold opacity-85">
                {room.resultRestaurant.zoneName}
              </span>
            </div>
            {room.resultRestaurant.note && (
              <p className="text-sm opacity-90">{room.resultRestaurant.note}</p>
            )}
            {room.resultReason && (
              <p className="text-xs opacity-75">{room.resultReason}</p>
            )}
            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                disabled={checkedIn}
                onClick={handleRoomCheckin}
                className="m3-btn-filled px-5 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                {checkedIn ? "已记录我的本次打卡" : "我也去吃！（打卡）"}
              </button>
              {isHost && (
                <button
                  type="button"
                  disabled={drawing}
                  onClick={() => handleDraw(true)}
                  className="px-4 py-2.5 text-xs rounded-full font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: "var(--md-surface-container-lowest)",
                    color: "var(--md-on-surface)",
                  }}
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${drawing ? "animate-spin" : ""}`}
                  />
                  不满意？排除这家重抽
                </button>
              )}
            </div>
          </div>
        )}

        {error && (
          <div
            className="rounded-2xl px-4 py-3 text-sm font-medium"
            style={{
              backgroundColor: "var(--md-error-container)",
              color: "var(--md-on-error-container)",
            }}
          >
            {error}
          </div>
        )}

        {/* Primary Action Bar */}
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => patchMyMember({ ready: !myMember?.ready })}
            className={`${
              myMember?.ready ? "m3-btn-outlined" : "m3-btn-tonal"
            } flex-1 min-w-[140px] py-3 px-4 text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer`}
          >
            <CheckCircle2 className="w-4 h-4" />
            {myMember?.ready ? "已就绪（点此取消）" : "我排好了，就绪！"}
          </button>

          {isHost && (
            <button
              type="button"
              disabled={drawing || room.remainingCount === 0}
              onClick={() => handleDraw(false)}
              className="m3-btn-filled flex-1 min-w-[160px] py-3 px-5 text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Dices className={`w-4 h-4 ${drawing ? "animate-spin" : ""}`} />
              {drawing
                ? "正在同步开奖..."
                : `同步开奖 (${readyCount}/${room.members.length} 就绪)`}
            </button>
          )}
        </div>
      </section>

      {/* Members List */}
      <section className="m3-card p-5 space-y-3">
        <h3 className="text-sm font-bold flex items-center gap-1.5">
          <Users className="w-4 h-4" style={{ color: "var(--md-primary)" }} />
          房间成员（{room.members.length} 人）· 已自动合并大家的个人拉黑
        </h3>
        <div className="grid sm:grid-cols-2 gap-2.5">
          {room.members.map((m) => (
            <div
              key={m.userId}
              className="rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2"
              style={{ backgroundColor: "var(--md-surface-container)" }}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-semibold truncate">
                    {m.username}
                  </span>
                  {m.isHost && (
                    <Crown
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: "var(--md-primary)" }}
                    />
                  )}
                  <span
                    className="text-[11px] px-2 py-0.5 rounded-full shrink-0"
                    style={{
                      backgroundColor: "var(--md-surface-container-lowest)",
                      color: "var(--md-on-surface-variant)",
                    }}
                  >
                    {m.region}
                  </span>
                </div>
                <div
                  className="text-[11px] mt-0.5"
                  style={{ color: "var(--md-on-surface-variant)" }}
                >
                  个人拉黑 {m.personalBlacklistIds.length} · 本轮排除{" "}
                  {m.excludedZoneIds.length} 区 / {m.excludedTags.length} 标签 /{" "}
                  {m.excludedRestaurantIds.length} 店
                </div>
              </div>
              <span
                className="text-xs font-semibold px-2.5 py-1 rounded-full shrink-0"
                style={{
                  backgroundColor: m.ready
                    ? "var(--md-primary-container)"
                    : "var(--md-surface-container-highest)",
                  color: m.ready
                    ? "var(--md-on-primary-container)"
                    : "var(--md-on-surface-variant)",
                }}
              >
                {m.ready ? "已就绪" : "筛选中"}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* My Round Exclusions */}
      {myMember && (
        <section className="m3-card p-5 space-y-4">
          <h3 className="text-sm font-bold">追加我的本轮排除（实时同步给所有人）</h3>

          <div className="space-y-2">
            <div
              className="text-xs font-semibold"
              style={{ color: "var(--md-on-surface-variant)" }}
            >
              排除大区域
            </div>
            <div className="flex flex-wrap gap-2">
              {zones.map((z) => {
                const mine = myMember.excludedZoneIds.includes(z.id);
                const merged = room.mergedExcludedZoneIds.includes(z.id);
                return (
                  <button
                    key={z.id}
                    type="button"
                    onClick={() => toggleMyZone(z.id)}
                    className={`px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      mine
                        ? "m3-chip-excluded"
                        : merged
                        ? "m3-chip opacity-50 line-through"
                        : "m3-chip"
                    }`}
                  >
                    {mine ? "✕ " : merged ? "他排 " : ""}
                    {z.name}
                  </button>
                );
              })}
            </div>
          </div>

          {allTags.length > 0 && (
            <div className="space-y-2">
              <div
                className="text-xs font-semibold"
                style={{ color: "var(--md-on-surface-variant)" }}
              >
                排除标签
              </div>
              <div className="flex flex-wrap gap-2">
                {allTags.map((tag) => {
                  const mine = myMember.excludedTags.includes(tag);
                  const merged = room.mergedExcludedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleMyTag(tag)}
                      className={`px-3 py-1.5 text-xs font-medium cursor-pointer ${
                        mine
                          ? "m3-chip-excluded"
                          : merged
                          ? "m3-chip opacity-50 line-through"
                          : "m3-chip"
                      }`}
                    >
                      {mine ? "✕ " : "#"}
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div
              className="text-xs font-semibold"
              style={{ color: "var(--md-on-surface-variant)" }}
            >
              单独排除某家餐厅
            </div>
            <div className="flex flex-wrap gap-2">
              {restaurants.map((r) => {
                const mine = myMember.excludedRestaurantIds.includes(r.id);
                const merged = room.mergedExcludedRestaurantIds.includes(r.id);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => toggleMyRestaurant(r.id)}
                    className={`px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      mine
                        ? "m3-chip-excluded"
                        : merged
                        ? "m3-chip opacity-50 line-through"
                        : "m3-chip"
                    }`}
                  >
                    {mine ? "✕ " : ""}
                    {r.name}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
