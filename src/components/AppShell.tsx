"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Dices,
  Megaphone,
  Store,
  User as UserIcon,
  Users,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";
import { DecisionTab } from "./DecisionTab";
import { RoomsTab } from "./RoomsTab";
import { RestaurantsTab } from "./RestaurantsTab";
import { ProfileTab } from "./ProfileTab";
import type { MealBroadcast, Restaurant, UserPublic, Zone } from "@/lib/types";

type TabId = "decide" | "rooms" | "restaurants" | "profile";

interface AppShellProps {
  initialUser: UserPublic;
  initialZones: Zone[];
  initialRestaurants: Restaurant[];
  initialTab?: TabId;
  initialRoomCode?: string | null;
}

const NAV_ITEMS: Array<{
  id: TabId;
  label: string;
  shortLabel: string;
  icon: typeof Dices;
}> = [
  { id: "decide", label: "吃什么", shortLabel: "吃什么", icon: Dices },
  { id: "rooms", label: "组队", shortLabel: "组队", icon: Users },
  { id: "restaurants", label: "图鉴", shortLabel: "图鉴", icon: Store },
  { id: "profile", label: "我的", shortLabel: "我的", icon: UserIcon },
];

export function AppShell({
  initialUser,
  initialZones,
  initialRestaurants,
  initialTab = "decide",
  initialRoomCode = null,
}: AppShellProps) {
  const [user, setUser] = useState<UserPublic>(initialUser);
  const [zones, setZones] = useState<Zone[]>(initialZones);
  const [restaurants, setRestaurants] =
    useState<Restaurant[]>(initialRestaurants);
  const [activeTab, setActiveTab] = useState<TabId>(
    initialRoomCode ? "rooms" : initialTab
  );
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(
    initialRoomCode ? initialRoomCode.toUpperCase() : null
  );
  const [selectedRestaurantId, setSelectedRestaurantId] = useState<
    string | null
  >(null);

  // Global real-time "吃什么？" broadcast state
  const [broadcasts, setBroadcasts] = useState<MealBroadcast[]>([]);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);

  useEffect(() => {
    const es = new EventSource("/api/broadcast/stream");
    es.onmessage = (evt) => {
      try {
        const data = JSON.parse(evt.data);
        if (data.type === "init" && Array.isArray(data.broadcasts)) {
          setBroadcasts(data.broadcasts);
        } else if (data.type === "broadcast" && data.broadcast) {
          setBroadcasts((prev) => {
            const next = [
              data.broadcast as MealBroadcast,
              ...prev.filter((b) => b.id !== data.broadcast.id),
            ];
            return next.slice(0, 5);
          });
        }
      } catch {
        // ignore ping/parse error
      }
    };
    return () => es.close();
  }, []);

  const refreshData = useCallback(async () => {
    const [zRes, rRes] = await Promise.all([
      fetch("/api/zones"),
      fetch("/api/restaurants"),
    ]);
    if (zRes.ok) {
      const zd = await zRes.json();
      setZones(zd.zones ?? []);
    }
    if (rRes.ok) {
      const rd = await rRes.json();
      setRestaurants(rd.restaurants ?? []);
    }
  }, []);

  function openRestaurantFromAnywhere(id: string) {
    setActiveTab("restaurants");
    setSelectedRestaurantId(id);
  }

  function joinRoomFromAnywhere(code: string) {
    setActiveRoomCode(code.toUpperCase());
    setActiveTab("rooms");
  }

  // Show the newest non-dismissed broadcast in a top-right popup
  const visibleBroadcast =
    broadcasts.find((b) => !dismissedIds.includes(b.id)) ?? null;

  return (
    <div className="min-h-dvh flex flex-col md:flex-row">
      {/* Desktop Left M3 Navigation Rail */}
      <aside
        className="hidden md:flex md:flex-col md:w-60 lg:w-64 shrink-0 border-r p-4 sticky top-0 h-dvh justify-between"
        style={{
          backgroundColor: "var(--md-surface-container-low)",
          borderColor: "var(--md-outline-variant)",
        }}
      >
        <div className="space-y-6">
          <div className="flex items-center gap-3 px-2 pt-1">
            <div
              className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: "var(--md-primary-container)",
                color: "var(--md-on-primary-container)",
              }}
            >
              <UtensilsCrossed className="w-5 h-5" />
            </div>
            <div className="font-bold text-base">今天吃什么</div>
          </div>

          <nav className="space-y-1.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className="w-full flex items-center gap-3.5 px-4 py-3 rounded-full text-sm font-semibold transition-colors cursor-pointer"
                  style={
                    active
                      ? {
                          backgroundColor: "var(--md-primary-container)",
                          color: "var(--md-on-primary-container)",
                        }
                      : { color: "var(--md-on-surface-variant)" }
                  }
                >
                  <Icon className="w-5 h-5" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span
              className="text-[11px] font-medium"
              style={{ color: "var(--md-on-surface-variant)" }}
            >
              主题
            </span>
            <ThemeToggle />
          </div>
          <button
            type="button"
            onClick={() => setActiveTab("profile")}
            className="w-full rounded-2xl p-3 flex items-center gap-3 text-left transition hover:opacity-85 cursor-pointer"
            style={{ backgroundColor: "var(--md-surface-container)" }}
          >
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center font-bold text-sm shrink-0"
              style={{
                backgroundColor: "var(--md-primary)",
                color: "var(--md-on-primary)",
              }}
            >
              {user.username.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">{user.username}</div>
              <div
                className="text-[11px] truncate"
                style={{ color: "var(--md-on-surface-variant)" }}
              >
                {user.region}
              </div>
            </div>
          </button>
        </div>
      </aside>

      {/* Mobile Sticky Top App Bar */}
      <header
        className="md:hidden sticky top-0 z-30 px-4 py-2.5 flex items-center justify-between gap-2 border-b backdrop-blur-md"
        style={{
          backgroundColor: "color-mix(in srgb, var(--md-surface) 90%, transparent)",
          borderColor: "color-mix(in srgb, var(--md-outline-variant) 55%, transparent)",
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor: "var(--md-primary-container)",
              color: "var(--md-on-primary-container)",
            }}
          >
            <UtensilsCrossed className="w-4 h-4" />
          </div>
          <div className="font-bold text-sm truncate">今天吃什么</div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <ThemeToggle compact />
          <button
            type="button"
            onClick={() => setActiveTab("profile")}
            className="text-xs font-semibold px-2.5 py-1.5 rounded-full truncate max-w-[140px] cursor-pointer"
            style={{
              backgroundColor: "var(--md-surface-container)",
              color: "var(--md-on-surface)",
            }}
          >
            @{user.username}
          </button>
        </div>
      </header>

      {/* Global Top-Right Broadcast Popup */}
      {visibleBroadcast &&
        !(activeTab === "rooms" && activeRoomCode === visibleBroadcast.roomCode) && (
          <div
            key={visibleBroadcast.id}
            className="animate-pop-in fixed top-4 right-4 z-50 w-[min(22rem,calc(100vw-2rem))] rounded-2xl p-3.5 shadow-xl border flex items-center justify-between gap-2.5"
            style={{
              backgroundColor: "var(--md-primary-container)",
              color: "var(--md-on-primary-container)",
              borderColor:
                "color-mix(in srgb, var(--md-primary) 35%, transparent)",
            }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Megaphone className="w-4 h-4 shrink-0" />
              <div className="min-w-0">
                <div className="text-sm font-bold truncate">
                  @{visibleBroadcast.username}：{visibleBroadcast.message}
                </div>
                <div className="font-mono text-[11px] opacity-80">
                  房间 {visibleBroadcast.roomCode}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => joinRoomFromAnywhere(visibleBroadcast.roomCode)}
                className="m3-btn-filled px-3 py-1.5 text-xs cursor-pointer"
              >
                进房
              </button>
              <button
                type="button"
                onClick={() =>
                  setDismissedIds((prev) => [...prev, visibleBroadcast.id])
                }
                className="p-1.5 rounded-full opacity-75 hover:opacity-100 cursor-pointer"
                aria-label="关闭通知"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-10 py-4 pb-28 md:pb-10 max-w-4xl w-full mx-auto space-y-4">

        {activeTab === "decide" && (
          <DecisionTab
            user={user}
            zones={zones}
            restaurants={restaurants}
            onRefreshData={refreshData}
            onOpenRestaurant={openRestaurantFromAnywhere}
            onBroadcastRoomCreated={joinRoomFromAnywhere}
          />
        )}
        {activeTab === "rooms" && (
          <RoomsTab
            user={user}
            zones={zones}
            restaurants={restaurants}
            activeCode={activeRoomCode}
            onActiveCodeChange={setActiveRoomCode}
            onRefreshData={refreshData}
            onOpenRestaurant={openRestaurantFromAnywhere}
          />
        )}
        {activeTab === "restaurants" && (
          <RestaurantsTab
            user={user}
            zones={zones}
            restaurants={restaurants}
            selectedRestaurantId={selectedRestaurantId}
            onSelectRestaurant={setSelectedRestaurantId}
            onRefreshData={refreshData}
          />
        )}
        {activeTab === "profile" && (
          <ProfileTab
            user={user}
            zones={zones}
            restaurants={restaurants}
            onUserUpdated={setUser}
            onRefreshData={refreshData}
            onOpenRestaurant={openRestaurantFromAnywhere}
          />
        )}
      </main>

      {/* Mobile M3 Bottom Navigation Bar */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t px-2 pt-2 pb-safe"
        style={{
          backgroundColor: "var(--md-surface-container-low)",
          borderColor: "color-mix(in srgb, var(--md-outline-variant) 65%, transparent)",
        }}
      >
        <div className="grid grid-cols-4 gap-1 max-w-md mx-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className="flex flex-col items-center justify-center gap-1 py-1 cursor-pointer"
              >
                <span
                  className="w-14 h-8 rounded-full flex items-center justify-center transition-colors"
                  style={
                    active
                      ? {
                          backgroundColor: "var(--md-primary-container)",
                          color: "var(--md-on-primary-container)",
                        }
                      : { color: "var(--md-on-surface-variant)" }
                  }
                >
                  <Icon className="w-5 h-5" />
                </span>
                <span
                  className="text-[11px] font-semibold"
                  style={{
                    color: active
                      ? "var(--md-on-surface)"
                      : "var(--md-on-surface-variant)",
                  }}
                >
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
