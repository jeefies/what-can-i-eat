"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Ban,
  Check,
  Clock,
  Heart,
  LogOut,
  MapPin,
  Smartphone,
  User as UserIcon,
} from "lucide-react";
import { AdminPanel } from "./AdminPanel";
import type { Restaurant, UserPublic, Zone } from "@/lib/types";

interface ProfileTabProps {
  user: UserPublic;
  zones: Zone[];
  restaurants: Restaurant[];
  onUserUpdated: (user: UserPublic) => void;
  onRefreshData: () => Promise<void>;
  onOpenRestaurant: (id: string) => void;
}

const PRESET_REGIONS = [
  "川渝",
  "广东",
  "湖南",
  "江浙",
  "东北",
  "北京",
  "福建",
  "山东",
  "河南",
  "西北",
  "云贵",
  "清淡党",
  "重辣星人",
];

interface CheckinRecord {
  id: string;
  restaurantId: string;
  restaurantName: string;
  zoneName: string;
  roomCode: string | null;
  createdAt: string;
}

export function ProfileTab({
  user,
  zones,
  restaurants,
  onUserUpdated,
  onRefreshData,
  onOpenRestaurant,
}: ProfileTabProps) {
  const [regionInput, setRegionInput] = useState(user.region);
  const [savingRegion, setSavingRegion] = useState(false);
  const [savedRegionToast, setSavedRegionToast] = useState(false);
  const [checkins, setCheckins] = useState<CheckinRecord[]>([]);

  useEffect(() => {
    setRegionInput(user.region);
  }, [user.region]);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.checkins) setCheckins(data.checkins);
      })
      .catch(() => {});
  }, [restaurants]);

  const myFavorites = useMemo(
    () =>
      restaurants.filter((r) =>
        r.favorites.some((f) => f.userId === user.id)
      ),
    [restaurants, user.id]
  );

  const myBlacklists = useMemo(
    () =>
      restaurants.filter((r) =>
        r.blacklists.some((b) => b.userId === user.id)
      ),
    [restaurants, user.id]
  );

  async function saveRegion(nextRegion: string) {
    const trimmed = nextRegion.trim();
    if (!trimmed) return;
    setSavingRegion(true);
    setSavedRegionToast(false);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ region: trimmed }),
      });
      if (res.ok) {
        const data = await res.json();
        onUserUpdated(data.user);
        setRegionInput(data.user.region);
        setSavedRegionToast(true);
        setTimeout(() => setSavedRegionToast(false), 1800);
        await onRefreshData();
      }
    } finally {
      setSavingRegion(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/";
  }

  return (
    <div className="space-y-5">
      {/* Account Profile & Region Palate Setting */}
      <section className="m3-card-elevated p-6 space-y-5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3.5">
            <div
              className="w-14 h-14 rounded-2xl flex items-center justify-center text-xl font-bold"
              style={{
                backgroundColor: "var(--md-primary-container)",
                color: "var(--md-on-primary-container)",
              }}
            >
              {user.username.slice(0, 1).toUpperCase()}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold">{user.username}</h2>
                <span
                  className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                  style={{
                    backgroundColor: "var(--md-surface-container-high)",
                    color: "var(--md-on-surface-variant)",
                  }}
                >
                  {user.role === "admin" ? "管理员" : "已认证同学"}
                </span>
              </div>
              <div
                className="text-xs mt-1 flex items-center gap-1.5"
                style={{ color: "var(--md-on-surface-variant)" }}
              >
                <UserIcon className="w-3.5 h-3.5" />
                当前口味地区标签：
                <strong style={{ color: "var(--md-primary)" }}>
                  {user.region}
                </strong>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="m3-btn-outlined px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            退出此设备
          </button>
        </div>

        {/* Region Palate Editor */}
        <div
          className="rounded-2xl p-4 space-y-3"
          style={{ backgroundColor: "var(--md-surface-container)" }}
        >
          <div>
            <div className="text-sm font-bold flex items-center gap-1.5">
              <MapPin
                className="w-4 h-4"
                style={{ color: "var(--md-primary)" }}
              />
              设置我的地区口味标签
            </div>
            <p
              className="text-xs mt-0.5"
              style={{ color: "var(--md-on-surface-variant)" }}
            >
              将显示在你的每一条评论和收藏/拉黑旁，帮助大家判断你的口味参考基准（比如“微辣”到底有多辣）。
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {PRESET_REGIONS.map((reg) => (
              <button
                key={reg}
                type="button"
                onClick={() => saveRegion(reg)}
                className={`px-3 py-1 text-xs font-medium cursor-pointer ${
                  user.region === reg ? "m3-chip-active" : "m3-chip"
                }`}
              >
                {reg}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveRegion(regionInput);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              maxLength={20}
              value={regionInput}
              onChange={(e) => setRegionInput(e.target.value)}
              placeholder="也可以输入自定义地区或口味描述..."
              className="m3-input flex-1 px-3.5 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={savingRegion}
              className="m3-btn-filled px-4 py-2 text-xs inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              {savedRegionToast ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  已保存
                </>
              ) : (
                "保存地区"
              )}
            </button>
          </form>
        </div>
      </section>

      {/* My Public Preferences Summary */}
      <section className="grid sm:grid-cols-2 gap-4">
        <div className="m3-card p-5 space-y-2.5">
          <h3 className="text-sm font-bold flex items-center gap-1.5">
            <Heart className="w-4 h-4" style={{ color: "var(--md-primary)" }} />
            我的收藏（{myFavorites.length}）
          </h3>
          {myFavorites.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--md-outline)" }}>
              还没有收藏的餐厅，去「餐厅图鉴」逛逛吧
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {myFavorites.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onOpenRestaurant(r.id)}
                  className="m3-chip-active px-3 py-1.5 text-xs font-medium cursor-pointer"
                >
                  {r.name}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="m3-card p-5 space-y-2.5">
          <h3 className="text-sm font-bold flex items-center gap-1.5">
            <Ban className="w-4 h-4" style={{ color: "var(--md-error)" }} />
            我的拉黑名单（{myBlacklists.length}）
          </h3>
          {myBlacklists.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--md-outline)" }}>
              暂无拉黑餐厅
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {myBlacklists.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onOpenRestaurant(r.id)}
                  className="m3-chip-excluded px-3 py-1.5 text-xs font-medium cursor-pointer"
                >
                  {r.name}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Recent Checkins */}
      <section className="m3-card p-5 space-y-3">
        <h3 className="text-sm font-bold flex items-center gap-1.5">
          <Clock className="w-4 h-4" style={{ color: "var(--md-primary)" }} />
          最近吃过打卡（公开可见）
        </h3>
        {checkins.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--md-outline)" }}>
            还没有打卡记录，决定好后记得点「就去这家！」
          </p>
        ) : (
          <div className="space-y-2">
            {checkins.slice(0, 10).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onOpenRestaurant(c.restaurantId)}
                className="w-full rounded-2xl px-3.5 py-2.5 flex items-center justify-between text-left hover:brightness-98 transition cursor-pointer"
                style={{ backgroundColor: "var(--md-surface-container)" }}
              >
                <div>
                  <span className="text-sm font-semibold">
                    {c.restaurantName}
                  </span>
                  <span
                    className="text-xs ml-2"
                    style={{ color: "var(--md-on-surface-variant)" }}
                  >
                    {c.zoneName}
                    {c.roomCode ? ` · 房间 ${c.roomCode}` : ""}
                  </span>
                </div>
                <span
                  className="text-xs shrink-0"
                  style={{ color: "var(--md-outline)" }}
                >
                  {new Date(c.createdAt).toLocaleString("zh-CN", {
                    month: "2-digit",
                    day: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* PWA Install Tips */}
      <section className="m3-card p-5 space-y-2">
        <h3 className="text-sm font-bold flex items-center gap-1.5">
          <Smartphone
            className="w-4 h-4"
            style={{ color: "var(--md-primary)" }}
          />
          安装到手机桌面（PWA 全屏 App 体验）
        </h3>
        <ul
          className="text-xs space-y-1 leading-relaxed list-disc pl-4"
          style={{ color: "var(--md-on-surface-variant)" }}
        >
          <li>
            <strong>iOS（Safari）</strong>：点底部中间「分享」按钮 → 选择「添加到主屏幕」，即可全屏无地址栏使用。
          </li>
          <li>
            <strong>Android（Chrome / Edge）</strong>：点右上角菜单 → 选择「安装应用 / 添加到主屏幕」。
          </li>
        </ul>
      </section>

      {/* Admin Console (visible ONLY to admin) */}
      {user.role === "admin" && (
        <AdminPanel
          currentUser={user}
          zones={zones}
          onRefreshGlobal={onRefreshData}
        />
      )}
    </div>
  );
}
