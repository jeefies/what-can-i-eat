"use client";

import { useMemo, useState } from "react";
import {
  Ban,
  CheckCircle2,
  Dices,
  Heart,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Tag,
  MapPin,
} from "lucide-react";
import type { Restaurant, UserPublic, Zone } from "@/lib/types";

interface DecisionTabProps {
  user: UserPublic;
  zones: Zone[];
  restaurants: Restaurant[];
  onRefreshData: () => Promise<void>;
  onOpenRestaurant: (restaurantId: string) => void;
}

export function DecisionTab({
  user,
  zones,
  restaurants,
  onRefreshData,
  onOpenRestaurant,
}: DecisionTabProps) {
  const [excludePersonalBlacklist, setExcludePersonalBlacklist] = useState(true);
  const [excludedZoneIds, setExcludedZoneIds] = useState<string[]>([]);
  const [excludedTags, setExcludedTags] = useState<string[]>([]);
  const [roundExcludedIds, setRoundExcludedIds] = useState<string[]>([]);

  const [picked, setPicked] = useState<Restaurant | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [checkedIn, setCheckedIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const personalBlacklistIds = useMemo(
    () =>
      restaurants
        .filter((r) => r.blacklists.some((b) => b.userId === user.id))
        .map((r) => r.id),
    [restaurants, user.id]
  );

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of restaurants) {
      for (const t of r.tags) {
        counts.set(t, (counts.get(t) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([tag]) => tag);
  }, [restaurants]);

  const remainingCandidates = useMemo(() => {
    const zoneSet = new Set(excludedZoneIds);
    const tagSet = new Set(excludedTags);
    const restSet = new Set([
      ...roundExcludedIds,
      ...(excludePersonalBlacklist ? personalBlacklistIds : []),
    ]);
    return restaurants.filter((r) => {
      if (zoneSet.has(r.zoneId)) return false;
      if (restSet.has(r.id)) return false;
      if (tagSet.size > 0 && r.tags.some((t) => tagSet.has(t))) return false;
      return true;
    });
  }, [
    restaurants,
    excludedZoneIds,
    excludedTags,
    roundExcludedIds,
    excludePersonalBlacklist,
    personalBlacklistIds,
  ]);

  function toggleZone(id: string) {
    setExcludedZoneIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleTag(tag: string) {
    setExcludedTags((prev) =>
      prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag]
    );
  }

  async function handleDecide(extraExcludeId?: string) {
    const nextRoundExcluded = extraExcludeId
      ? Array.from(new Set([...roundExcludedIds, extraExcludeId]))
      : roundExcludedIds;

    if (extraExcludeId) {
      setRoundExcludedIds(nextRoundExcluded);
    }

    setDrawing(true);
    setError(null);
    setCheckedIn(false);

    try {
      const res = await fetch("/api/decide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          excludedZoneIds,
          excludedTags,
          excludedRestaurantIds: nextRoundExcluded,
          includePersonalBlacklist: excludePersonalBlacklist,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "决策失败");
        setPicked(null);
        setReason(null);
        return;
      }
      setPicked(data.result.picked);
      setReason(data.result.reason);
    } catch {
      setError("网络连接失败，请重试");
    } finally {
      setDrawing(false);
    }
  }

  async function handleCheckin() {
    if (!picked) return;
    try {
      const res = await fetch(`/api/restaurants/${picked.id}/checkins`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (res.ok) {
        setCheckedIn(true);
        await onRefreshData();
      }
    } catch {
      setError("打卡失败，请重试");
    }
  }

  function resetExclusions() {
    setExcludedZoneIds([]);
    setExcludedTags([]);
    setRoundExcludedIds([]);
    setError(null);
  }

  const hasCustomExclusions =
    excludedZoneIds.length > 0 ||
    excludedTags.length > 0 ||
    roundExcludedIds.length > 0;

  return (
    <div className="space-y-5">
      {/* Hero Decision Result Card */}
      <section className="m3-card-elevated p-6 sm:p-8">
        <div className="flex items-center justify-between gap-2 mb-4">
          <span
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full"
            style={{
              backgroundColor: "var(--md-primary-container)",
              color: "var(--md-on-primary-container)",
            }}
          >
            <Sparkles className="w-3.5 h-3.5" />
            排除法随机决策
          </span>
          <span
            className="text-xs font-medium"
            style={{ color: "var(--md-on-surface-variant)" }}
          >
            剩余候选{" "}
            <strong style={{ color: "var(--md-primary)" }}>
              {remainingCandidates.length}
            </strong>{" "}
            / {restaurants.length} 家
          </span>
        </div>

        {picked ? (
          <div key={picked.id} className="animate-pop-in space-y-4">
            <div>
              <div className="flex items-center gap-2 flex-wrap mb-1.5">
                <span
                  className="text-xs font-medium px-2.5 py-0.5 rounded-full inline-flex items-center gap-1"
                  style={{
                    backgroundColor: "var(--md-surface-container-high)",
                    color: "var(--md-on-surface-variant)",
                  }}
                >
                  <MapPin className="w-3 h-3" />
                  {picked.zoneName}
                </span>
                {picked.tags.map((tag) => (
                  <span
                    key={tag}
                    className="text-xs px-2.5 py-0.5 rounded-full"
                    style={{
                      backgroundColor: "var(--md-surface-container)",
                      color: "var(--md-on-surface-variant)",
                    }}
                  >
                    #{tag}
                  </span>
                ))}
              </div>
              <button
                type="button"
                onClick={() => onOpenRestaurant(picked.id)}
                className="text-left text-3xl sm:text-4xl font-bold tracking-tight hover:underline cursor-pointer"
              >
                {picked.name}
              </button>
              {picked.note && (
                <p
                  className="text-sm mt-2 leading-relaxed"
                  style={{ color: "var(--md-on-surface-variant)" }}
                >
                  {picked.note}
                </p>
              )}
            </div>

            {/* Public social hint */}
            {(picked.favorites.length > 0 || picked.recentCheckins.length > 0) && (
              <div
                className="flex flex-wrap gap-3 text-xs rounded-2xl px-3.5 py-2.5"
                style={{
                  backgroundColor: "var(--md-surface-container)",
                  color: "var(--md-on-surface-variant)",
                }}
              >
                {picked.favorites.length > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <Heart
                      className="w-3.5 h-3.5"
                      style={{ color: "var(--md-primary)" }}
                    />
                    {picked.favorites
                      .slice(0, 3)
                      .map((f) => `${f.username}(${f.region})`)
                      .join("、")}
                    {picked.favorites.length > 3 ? " 等" : ""} 收藏
                  </span>
                )}
                {picked.recentCheckins.length > 0 && (
                  <span>
                    最近打卡：{picked.recentCheckins[0].username}
                  </span>
                )}
              </div>
            )}

            {reason && (
              <p
                className="text-xs"
                style={{ color: "var(--md-outline)" }}
              >
                {reason}
              </p>
            )}

            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={handleCheckin}
                disabled={checkedIn}
                className="m3-btn-filled flex-1 min-w-[150px] py-3.5 px-5 text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                {checkedIn ? "已打卡！祝用餐愉快" : "就去这家！（打卡）"}
              </button>
              <button
                type="button"
                onClick={() => handleDecide(picked.id)}
                disabled={drawing}
                className="m3-btn-tonal py-3.5 px-5 text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <RefreshCw
                  className={`w-4 h-4 ${drawing ? "animate-spin" : ""}`}
                />
                换一个（排除这家）
              </button>
            </div>
          </div>
        ) : (
          <div className="py-5 text-center space-y-4">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
              先排除不想吃的，剩下的交给我们
            </h2>
            <p
              className="text-sm max-w-md mx-auto leading-relaxed"
              style={{ color: "var(--md-on-surface-variant)" }}
            >
              在下方划掉今天不想去的校园大区域或标签，点一下直接拍板，专治下课选择困难症。
            </p>
            <div className="pt-2">
              <button
                type="button"
                disabled={drawing || remainingCandidates.length === 0}
                onClick={() => handleDecide()}
                className="m3-btn-filled px-8 py-4 text-base inline-flex items-center gap-2.5 shadow-sm cursor-pointer"
              >
                <Dices className={`w-5 h-5 ${drawing ? "animate-spin" : ""}`} />
                {drawing ? "正在决定..." : "帮我决定吃什么"}
              </button>
            </div>
          </div>
        )}

        {error && (
          <div
            className="mt-4 rounded-2xl px-4 py-3 text-sm font-medium"
            style={{
              backgroundColor: "var(--md-error-container)",
              color: "var(--md-on-error-container)",
            }}
          >
            {error}
          </div>
        )}
      </section>

      {/* Exclusion Controls */}
      <section className="m3-card p-5 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold flex items-center gap-2">
            <Ban className="w-4 h-4" style={{ color: "var(--md-primary)" }} />
            设置排除范围
          </h3>
          {hasCustomExclusions && (
            <button
              type="button"
              onClick={resetExclusions}
              className="text-xs font-semibold inline-flex items-center gap-1 px-2.5 py-1 rounded-full cursor-pointer"
              style={{
                color: "var(--md-primary)",
                backgroundColor: "var(--md-primary-container)",
              }}
            >
              <RotateCcw className="w-3 h-3" />
              重置排除
            </button>
          )}
        </div>

        {/* Personal Blacklist Auto-Exclude Switch */}
        <label
          className="flex items-center justify-between gap-3 rounded-2xl px-4 py-3 cursor-pointer"
          style={{ backgroundColor: "var(--md-surface-container)" }}
        >
          <div>
            <div className="text-sm font-semibold">自动排除我的个人拉黑名单</div>
            <div
              className="text-xs mt-0.5"
              style={{ color: "var(--md-on-surface-variant)" }}
            >
              你当前拉黑了 {personalBlacklistIds.length} 家餐厅
            </div>
          </div>
          <input
            type="checkbox"
            checked={excludePersonalBlacklist}
            onChange={(e) => setExcludePersonalBlacklist(e.target.checked)}
            className="w-5 h-5 cursor-pointer"
            style={{ accentColor: "var(--md-primary)" }}
          />
        </label>

        {/* Exclude Zones */}
        <div className="space-y-2.5">
          <div
            className="text-xs font-semibold flex items-center gap-1.5"
            style={{ color: "var(--md-on-surface-variant)" }}
          >
            <MapPin className="w-3.5 h-3.5" />
            点击划掉不想去的校园大区域
          </div>
          <div className="flex flex-wrap gap-2">
            {zones.map((z) => {
              const excluded = excludedZoneIds.includes(z.id);
              return (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => toggleZone(z.id)}
                  className={`px-3.5 py-2 text-xs font-medium cursor-pointer ${
                    excluded ? "m3-chip-excluded" : "m3-chip"
                  }`}
                >
                  {excluded ? "✕ " : ""}
                  {z.name}
                  <span className="opacity-65 ml-1">({z.restaurantCount ?? 0})</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Exclude Tags */}
        {allTags.length > 0 && (
          <div className="space-y-2.5">
            <div
              className="text-xs font-semibold flex items-center gap-1.5"
              style={{ color: "var(--md-on-surface-variant)" }}
            >
              <Tag className="w-3.5 h-3.5" />
              点击划掉今天不想吃的标签
            </div>
            <div className="flex flex-wrap gap-2">
              {allTags.map((tag) => {
                const excluded = excludedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      excluded ? "m3-chip-excluded" : "m3-chip"
                    }`}
                  >
                    {excluded ? "✕ " : "#"}
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Round-Excluded Specific Restaurants */}
        {roundExcludedIds.length > 0 && (
          <div className="space-y-2">
            <div
              className="text-xs font-semibold"
              style={{ color: "var(--md-on-surface-variant)" }}
            >
              本轮已临时排除（点击可恢复）
            </div>
            <div className="flex flex-wrap gap-2">
              {roundExcludedIds.map((rid) => {
                const rest = restaurants.find((r) => r.id === rid);
                if (!rest) return null;
                return (
                  <button
                    key={rid}
                    type="button"
                    onClick={() =>
                      setRoundExcludedIds((prev) => prev.filter((x) => x !== rid))
                    }
                    className="m3-chip-excluded px-3 py-1.5 text-xs font-medium cursor-pointer"
                  >
                    ✕ {rest.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
