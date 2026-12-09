"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Star, X } from "lucide-react";
import type { Restaurant } from "@/lib/types";

interface CheckinModalProps {
  restaurant: Restaurant | null;
  roomCode?: string;
  onClose: () => void;
  onSubmitted: () => Promise<void> | void;
}

export function CheckinModal({
  restaurant,
  roomCode,
  onClose,
  onSubmitted,
}: CheckinModalProps) {
  const [windowId, setWindowId] = useState<string>("");
  const [rating, setRating] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const windowsByFloor = useMemo(() => {
    if (!restaurant || restaurant.kind !== "canteen") return [];
    const map = new Map<string, typeof restaurant.windows>();
    for (const w of restaurant.windows) {
      const label = w.floorLabel || w.floorId || "窗口";
      const list = map.get(label) ?? [];
      list.push(w);
      map.set(label, list);
    }
    return Array.from(map.entries());
  }, [restaurant]);

  if (!restaurant) return null;

  async function handleSubmit() {
    if (!restaurant) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/restaurants/${restaurant.id}/checkins`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomCode,
          windowId: windowId || null,
          rating,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "打卡失败");
        return;
      }
      await onSubmitted();
      onClose();
    } catch {
      setError("网络错误");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ backgroundColor: "rgba(0, 0, 0, 0.45)" }}
      onClick={onClose}
    >
      <div
        className="m3-card-elevated w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-5 space-y-4 max-h-[85dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold">{restaurant.name}</h3>
            <p
              className="text-xs"
              style={{ color: "var(--md-on-surface-variant)" }}
            >
              记录本次用餐（可只打卡不评分）
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full m3-btn-outlined cursor-pointer"
            aria-label="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Canteen Window Selector */}
        {restaurant.kind === "canteen" && windowsByFloor.length > 0 && (
          <div className="space-y-2">
            <div
              className="text-xs font-semibold"
              style={{ color: "var(--md-on-surface-variant)" }}
            >
              实际窗口（可选）
            </div>
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {windowsByFloor.map(([floorLabel, wins]) => (
                <div key={floorLabel} className="space-y-1">
                  <div
                    className="text-[11px] font-medium"
                    style={{ color: "var(--md-outline)" }}
                  >
                    {floorLabel}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {wins.map((w) => {
                      const active = windowId === w.id;
                      return (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() =>
                            setWindowId((prev) => (prev === w.id ? "" : w.id))
                          }
                          className={`px-2.5 py-1 text-xs font-medium cursor-pointer ${
                            active ? "m3-chip-active" : "m3-chip"
                          }`}
                        >
                          {w.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Rating 1-10 */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span
              className="text-xs font-semibold flex items-center gap-1"
              style={{ color: "var(--md-on-surface-variant)" }}
            >
              <Star className="w-3.5 h-3.5" style={{ color: "var(--md-primary)" }} />
              本次评分（1–10，可选）
            </span>
            {rating !== null && (
              <button
                type="button"
                onClick={() => setRating(null)}
                className="text-xs underline cursor-pointer"
                style={{ color: "var(--md-outline)" }}
              >
                清除评分
              </button>
            )}
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setRating((prev) => (prev === n ? null : n))}
                className={`py-2 text-xs font-bold rounded-xl cursor-pointer ${
                  rating === n ? "m3-chip-active" : "m3-chip"
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div
            className="rounded-2xl px-3.5 py-2 text-xs font-medium"
            style={{
              backgroundColor: "var(--md-error-container)",
              color: "var(--md-on-error-container)",
            }}
          >
            {error}
          </div>
        )}

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="m3-btn-outlined px-4 py-2.5 text-sm cursor-pointer"
          >
            取消
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="m3-btn-filled flex-1 py-2.5 px-4 text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            {submitting ? "保存中..." : "确认打卡"}
          </button>
        </div>
      </div>
    </div>
  );
}
