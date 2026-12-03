"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Ban,
  CheckCircle2,
  GitBranch,
  Heart,
  MapPin,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { GitVersionTree } from "./GitVersionTree";
import type {
  Restaurant,
  RestaurantDetail,
  RestaurantRevision,
  UserPublic,
  Zone,
} from "@/lib/types";

interface RestaurantsTabProps {
  user: UserPublic;
  zones: Zone[];
  restaurants: Restaurant[];
  selectedRestaurantId: string | null;
  onSelectRestaurant: (id: string | null) => void;
  onRefreshData: () => Promise<void>;
}

export function RestaurantsTab({
  user,
  zones,
  restaurants,
  selectedRestaurantId,
  onSelectRestaurant,
  onRefreshData,
}: RestaurantsTabProps) {
  const [search, setSearch] = useState("");
  const [activeZoneFilter, setActiveZoneFilter] = useState<string>("all");
  const [creating, setCreating] = useState(false);

  // Create form state
  const [newZoneId, setNewZoneId] = useState(zones[0]?.id ?? "");
  const [newName, setNewName] = useState("");
  const [newTags, setNewTags] = useState("");
  const [newNote, setNewNote] = useState("");
  const [newMessage, setNewMessage] = useState("");
  const [savingNew, setSavingNew] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Detail sheet state
  const [detail, setDetail] = useState<RestaurantDetail | null>(null);
  const [revisions, setRevisions] = useState<RestaurantRevision[]>([]);
  const [detailTab, setDetailTab] = useState<"info" | "edit" | "git">("info");
  const [commentText, setCommentText] = useState("");
  const [submittingComment, setSubmittingComment] = useState(false);
  const [checkinToast, setCheckinToast] = useState(false);

  // Edit form state
  const [editZoneId, setEditZoneId] = useState("");
  const [editName, setEditName] = useState("");
  const [editTags, setEditTags] = useState("");
  const [editNote, setEditNote] = useState("");
  const [editMessage, setEditMessage] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    if (!newZoneId && zones[0]) {
      setNewZoneId(zones[0].id);
    }
  }, [zones, newZoneId]);

  const loadDetail = useCallback(async (id: string) => {
    const [detailRes, revRes] = await Promise.all([
      fetch(`/api/restaurants/${id}`),
      fetch(`/api/restaurants/${id}/revisions`),
    ]);
    if (detailRes.ok) {
      const d = await detailRes.json();
      setDetail(d.restaurant);
      setEditZoneId(d.restaurant.zoneId);
      setEditName(d.restaurant.name);
      setEditTags(d.restaurant.tags.join(" "));
      setEditNote(d.restaurant.note);
      setEditMessage("");
    }
    if (revRes.ok) {
      const rv = await revRes.json();
      setRevisions(rv.revisions ?? []);
    }
  }, []);

  useEffect(() => {
    if (selectedRestaurantId) {
      setDetailTab("info");
      setCheckinToast(false);
      loadDetail(selectedRestaurantId);
    } else {
      setDetail(null);
      setRevisions([]);
    }
  }, [selectedRestaurantId, loadDetail]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return restaurants.filter((r) => {
      if (activeZoneFilter !== "all" && r.zoneId !== activeZoneFilter) {
        return false;
      }
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.zoneName.toLowerCase().includes(q) ||
        r.note.toLowerCase().includes(q) ||
        r.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [restaurants, activeZoneFilter, search]);

  const groupedByZone = useMemo(() => {
    const map = new Map<string, { zone: Zone; items: Restaurant[] }>();
    for (const z of zones) {
      map.set(z.id, { zone: z, items: [] });
    }
    for (const r of filtered) {
      const entry = map.get(r.zoneId);
      if (entry) entry.items.push(r);
    }
    return Array.from(map.values()).filter((g) => g.items.length > 0);
  }, [zones, filtered]);

  function parseTagInput(raw: string): string[] {
    return raw
      .split(/[\s,，#]+/)
      .map((t) => t.trim())
      .filter(Boolean);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSavingNew(true);
    setCreateError(null);
    try {
      const res = await fetch("/api/restaurants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          zoneId: newZoneId,
          name: newName,
          tags: parseTagInput(newTags),
          note: newNote,
          message: newMessage || "init: 新增餐厅词条",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCreateError(data.error || "添加失败");
        return;
      }
      setNewName("");
      setNewTags("");
      setNewNote("");
      setNewMessage("");
      setCreating(false);
      await onRefreshData();
      onSelectRestaurant(data.restaurant.id);
    } catch {
      setCreateError("网络请求失败");
    } finally {
      setSavingNew(false);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    if (!detail) return;
    e.preventDefault();
    setSavingEdit(true);
    setEditError(null);
    try {
      const res = await fetch(`/api/restaurants/${detail.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          zoneId: editZoneId,
          name: editName,
          tags: parseTagInput(editTags),
          note: editNote,
          message: editMessage || "edit: 更新餐厅信息",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEditError(data.error || "保存失败");
        return;
      }
      await Promise.all([loadDetail(detail.id), onRefreshData()]);
      setDetailTab("git");
    } catch {
      setEditError("网络请求失败");
    } finally {
      setSavingEdit(false);
    }
  }

  async function togglePreference(type: "favorite" | "blacklist") {
    if (!detail) return;
    const isCurrentlyActive =
      type === "favorite"
        ? detail.favorites.some((f) => f.userId === user.id)
        : detail.blacklists.some((b) => b.userId === user.id);

    const res = await fetch(`/api/restaurants/${detail.id}/preference`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, active: !isCurrentlyActive }),
    });
    if (res.ok) {
      const data = await res.json();
      setDetail(data.restaurant);
      await onRefreshData();
    }
  }

  async function handleDetailCheckin() {
    if (!detail) return;
    const res = await fetch(`/api/restaurants/${detail.id}/checkins`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    if (res.ok) {
      const data = await res.json();
      setDetail(data.restaurant);
      setCheckinToast(true);
      await onRefreshData();
    }
  }

  async function handleAddComment(e: React.FormEvent) {
    e.preventDefault();
    if (!detail || !commentText.trim()) return;
    setSubmittingComment(true);
    try {
      const res = await fetch(`/api/restaurants/${detail.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: commentText }),
      });
      if (res.ok) {
        const data = await res.json();
        setDetail(data.restaurant);
        setCommentText("");
        await onRefreshData();
      }
    } finally {
      setSubmittingComment(false);
    }
  }

  async function handleDeleteComment(commentId: string) {
    if (!detail) return;
    const res = await fetch(
      `/api/restaurants/${detail.id}/comments?commentId=${encodeURIComponent(
        commentId
      )}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      const data = await res.json();
      setDetail(data.restaurant);
      await onRefreshData();
    }
  }

  return (
    <div className="space-y-5">
      {/* Search + Add Bar */}
      <section className="m3-card p-4 space-y-3">
        <div className="flex gap-2.5">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
              style={{ color: "var(--md-outline)" }}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索餐厅名、大区域、标签或备注..."
              className="m3-input w-full pl-10 pr-4 py-2.5 text-sm"
            />
          </div>
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="m3-btn-filled px-4 py-2.5 text-sm inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            添新店
          </button>
        </div>

        {/* Zone Filter Chips */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveZoneFilter("all")}
            className={`px-3 py-1.5 text-xs font-medium cursor-pointer ${
              activeZoneFilter === "all" ? "m3-chip-active" : "m3-chip"
            }`}
          >
            全部区域 ({restaurants.length})
          </button>
          {zones.map((z) => (
            <button
              key={z.id}
              type="button"
              onClick={() => setActiveZoneFilter(z.id)}
              className={`px-3 py-1.5 text-xs font-medium cursor-pointer ${
                activeZoneFilter === z.id ? "m3-chip-active" : "m3-chip"
              }`}
            >
              {z.name} ({z.restaurantCount ?? 0})
            </button>
          ))}
        </div>
      </section>

      {/* Grouped Restaurant Cards */}
      {groupedByZone.length === 0 ? (
        <div
          className="m3-card p-10 text-center text-sm"
          style={{ color: "var(--md-on-surface-variant)" }}
        >
          没有找到匹配的餐厅，点右上角「添新店」补充一个吧！
        </div>
      ) : (
        <div className="space-y-6">
          {groupedByZone.map(({ zone, items }) => (
            <div key={zone.id} className="space-y-2.5">
              <div className="flex items-baseline justify-between px-1">
                <h3 className="text-base font-bold flex items-center gap-1.5">
                  <MapPin
                    className="w-4 h-4"
                    style={{ color: "var(--md-primary)" }}
                  />
                  {zone.name}
                </h3>
                {zone.description && (
                  <span
                    className="text-xs"
                    style={{ color: "var(--md-on-surface-variant)" }}
                  >
                    {zone.description}
                  </span>
                )}
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                {items.map((r) => {
                  const isFav = r.favorites.some((f) => f.userId === user.id);
                  const isBlk = r.blacklists.some((b) => b.userId === user.id);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => onSelectRestaurant(r.id)}
                      className="m3-card p-4 text-left hover:brightness-98 transition space-y-2.5 cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-base leading-snug">
                          {r.name}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {isFav && (
                            <span
                              className="text-[11px] px-2 py-0.5 rounded-full font-semibold"
                              style={{
                                backgroundColor: "var(--md-primary-container)",
                                color: "var(--md-on-primary-container)",
                              }}
                            >
                              已收藏
                            </span>
                          )}
                          {isBlk && (
                            <span
                              className="text-[11px] px-2 py-0.5 rounded-full font-semibold"
                              style={{
                                backgroundColor: "var(--md-error-container)",
                                color: "var(--md-on-error-container)",
                              }}
                            >
                              已拉黑
                            </span>
                          )}
                        </div>
                      </div>

                      {r.note && (
                        <p
                          className="text-xs line-clamp-2 leading-relaxed"
                          style={{ color: "var(--md-on-surface-variant)" }}
                        >
                          {r.note}
                        </p>
                      )}

                      {r.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {r.tags.map((t) => (
                            <span
                              key={t}
                              className="text-[11px] px-2 py-0.5 rounded-lg"
                              style={{
                                backgroundColor: "var(--md-surface-container)",
                                color: "var(--md-on-surface-variant)",
                              }}
                            >
                              #{t}
                            </span>
                          ))}
                        </div>
                      )}

                      <div
                        className="flex items-center gap-3 text-[11px] pt-1"
                        style={{ color: "var(--md-on-surface-variant)" }}
                      >
                        <span className="inline-flex items-center gap-1">
                          <Heart className="w-3 h-3" /> {r.favorites.length}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Ban className="w-3 h-3" /> {r.blacklists.length}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MessageSquare className="w-3 h-3" /> {r.commentCount}
                        </span>
                        <span className="inline-flex items-center gap-1 ml-auto">
                          <GitBranch className="w-3 h-3" /> {r.revisionCount} 版本
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ==================== CREATE MODAL ==================== */}
      {creating && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="m3-card-elevated w-full sm:max-w-lg rounded-b-none sm:rounded-b-[28px] p-6 space-y-4 max-h-[90dvh] overflow-y-auto animate-pop-in">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">新增校园餐厅 / 食堂</h3>
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="p-2 rounded-full hover:bg-black/5 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  所属大区域（固定列表）
                </label>
                <select
                  value={newZoneId}
                  onChange={(e) => setNewZoneId(e.target.value)}
                  className="m3-input w-full px-3.5 py-2.5 text-sm"
                >
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  餐厅 / 食堂名称 *
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="例如：第三食堂、南门螺蛳粉、KFC"
                  className="m3-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  自定义标签（空格或逗号分隔）
                </label>
                <input
                  type="text"
                  value={newTags}
                  onChange={(e) => setNewTags(e.target.value)}
                  placeholder="例如：辣 热汤 实惠 快餐"
                  className="m3-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">备注</label>
                <textarea
                  rows={2}
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder="位置提示、排队情况、营业特点等"
                  className="m3-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  提交说明（Git Commit Message，可选）
                </label>
                <input
                  type="text"
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  placeholder="默认：init: 新增餐厅词条"
                  className="m3-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>

              {createError && (
                <div
                  className="rounded-xl px-3 py-2 text-xs"
                  style={{
                    backgroundColor: "var(--md-error-container)",
                    color: "var(--md-on-error-container)",
                  }}
                >
                  {createError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreating(false)}
                  className="m3-btn-outlined px-4 py-2.5 text-sm cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={savingNew}
                  className="m3-btn-filled px-5 py-2.5 text-sm cursor-pointer"
                >
                  {savingNew ? "提交中..." : "创建并提交初始版本"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== DETAIL SHEET MODAL ==================== */}
      {detail && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="m3-card-elevated w-full sm:max-w-2xl rounded-b-none sm:rounded-b-[28px] max-h-[92dvh] flex flex-col overflow-hidden animate-pop-in">
            {/* Sheet Header */}
            <div
              className="px-6 pt-5 pb-3 border-b shrink-0 space-y-3"
              style={{ borderColor: "var(--md-outline-variant)" }}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className="text-xs font-medium px-2.5 py-0.5 rounded-full"
                      style={{
                        backgroundColor: "var(--md-primary-container)",
                        color: "var(--md-on-primary-container)",
                      }}
                    >
                      {detail.zoneName}
                    </span>
                    {detail.tags.map((t) => (
                      <span
                        key={t}
                        className="text-xs px-2 py-0.5 rounded-full"
                        style={{
                          backgroundColor: "var(--md-surface-container)",
                          color: "var(--md-on-surface-variant)",
                        }}
                      >
                        #{t}
                      </span>
                    ))}
                  </div>
                  <h3 className="text-2xl font-bold mt-1.5">{detail.name}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectRestaurant(null)}
                  className="p-2 rounded-full hover:bg-black/5 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Inner Sub-Tabs */}
              <div className="flex gap-2">
                {(
                  [
                    { id: "info", label: "偏好与评论", icon: MessageSquare },
                    { id: "edit", label: "Wiki 编辑", icon: Pencil },
                    {
                      id: "git",
                      label: `Git 版本树 (${revisions.length})`,
                      icon: GitBranch,
                    },
                  ] as const
                ).map((t) => {
                  const Icon = t.icon;
                  const active = detailTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setDetailTab(t.id)}
                      className={`px-3.5 py-1.5 text-xs font-semibold rounded-full inline-flex items-center gap-1.5 cursor-pointer ${
                        active ? "m3-btn-tonal" : "m3-btn-outlined"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sheet Scrollable Body */}
            <div className="p-6 overflow-y-auto space-y-5 flex-1">
              {detailTab === "info" && (
                <>
                  {detail.note && (
                    <div
                      className="rounded-2xl px-4 py-3 text-sm leading-relaxed"
                      style={{
                        backgroundColor: "var(--md-surface-container)",
                        color: "var(--md-on-surface)",
                      }}
                    >
                      {detail.note}
                    </div>
                  )}

                  {/* Quick Actions: Favorite / Blacklist / Checkin */}
                  <div className="flex flex-wrap gap-2.5">
                    {(() => {
                      const isFav = detail.favorites.some(
                        (f) => f.userId === user.id
                      );
                      const isBlk = detail.blacklists.some(
                        (b) => b.userId === user.id
                      );
                      return (
                        <>
                          <button
                            type="button"
                            onClick={() => togglePreference("favorite")}
                            className={`${
                              isFav ? "m3-btn-filled" : "m3-btn-outlined"
                            } px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer`}
                          >
                            <Heart className="w-3.5 h-3.5" />
                            {isFav ? "已收藏" : "收藏"}
                          </button>
                          <button
                            type="button"
                            onClick={() => togglePreference("blacklist")}
                            className="px-4 py-2 text-xs rounded-full font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                            style={
                              isBlk
                                ? {
                                    backgroundColor: "var(--md-error)",
                                    color: "var(--md-on-error)",
                                  }
                                : {
                                    border: "1px solid var(--md-outline-variant)",
                                    color: "var(--md-on-surface)",
                                  }
                            }
                          >
                            <Ban className="w-3.5 h-3.5" />
                            {isBlk ? "已拉黑（决策自动排除）" : "拉黑避雷"}
                          </button>
                          <button
                            type="button"
                            onClick={handleDetailCheckin}
                            className="m3-btn-tonal px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {checkinToast ? "已打卡！" : "今天吃了这家"}
                          </button>
                        </>
                      );
                    })()}
                  </div>

                  {/* Public Preferences Section */}
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div className="m3-card p-3.5 space-y-2">
                      <div className="text-xs font-bold flex items-center gap-1.5">
                        <Heart
                          className="w-3.5 h-3.5"
                          style={{ color: "var(--md-primary)" }}
                        />
                        谁收藏了（{detail.favorites.length}）
                      </div>
                      {detail.favorites.length === 0 ? (
                        <p
                          className="text-xs"
                          style={{ color: "var(--md-outline)" }}
                        >
                          暂时还没有人收藏
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {detail.favorites.map((f) => (
                            <span
                              key={f.userId}
                              className="text-xs px-2.5 py-1 rounded-full"
                              style={{
                                backgroundColor: "var(--md-surface-container)",
                              }}
                            >
                              {f.username}
                              <span
                                className="ml-1 text-[10px]"
                                style={{ color: "var(--md-primary)" }}
                              >
                                [{f.region}]
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="m3-card p-3.5 space-y-2">
                      <div className="text-xs font-bold flex items-center gap-1.5">
                        <Ban
                          className="w-3.5 h-3.5"
                          style={{ color: "var(--md-error)" }}
                        />
                        谁拉黑了（{detail.blacklists.length}）
                      </div>
                      {detail.blacklists.length === 0 ? (
                        <p
                          className="text-xs"
                          style={{ color: "var(--md-outline)" }}
                        >
                          目前零避雷
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {detail.blacklists.map((b) => (
                            <span
                              key={b.userId}
                              className="text-xs px-2.5 py-1 rounded-full"
                              style={{
                                backgroundColor: "var(--md-error-container)",
                                color: "var(--md-on-error-container)",
                              }}
                            >
                              {b.username}
                              <span className="ml-1 text-[10px] opacity-80">
                                [{b.region}]
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Public Recent Checkins */}
                  {detail.recentCheckins.length > 0 && (
                    <div className="m3-card p-3.5 space-y-1.5">
                      <div className="text-xs font-bold">最近吃过打卡</div>
                      <div className="flex flex-wrap gap-1.5">
                        {detail.recentCheckins.slice(0, 8).map((c, idx) => (
                          <span
                            key={`${c.userId}-${c.createdAt}-${idx}`}
                            className="text-xs px-2.5 py-1 rounded-full"
                            style={{
                              backgroundColor: "var(--md-surface-container)",
                              color: "var(--md-on-surface-variant)",
                            }}
                          >
                            {c.username}[{c.region}] ·{" "}
                            {new Date(c.createdAt).toLocaleDateString("zh-CN", {
                              month: "2-digit",
                              day: "2-digit",
                            })}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Free Comments (NO stars, WITH author region palate badge!) */}
                  <div className="space-y-3 pt-1">
                    <h4 className="text-sm font-bold flex items-center gap-1.5">
                      <MessageSquare
                        className="w-4 h-4"
                        style={{ color: "var(--md-primary)" }}
                      />
                      自由评论（{detail.comments.length}）
                      <span
                        className="text-xs font-normal"
                        style={{ color: "var(--md-on-surface-variant)" }}
                      >
                        · 附带评论者地区口味标签
                      </span>
                    </h4>

                    <form onSubmit={handleAddComment} className="flex gap-2">
                      <input
                        type="text"
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        placeholder={`以 [${user.region}] 口味视角留一句真实评价...`}
                        className="m3-input flex-1 px-4 py-2.5 text-sm"
                      />
                      <button
                        type="submit"
                        disabled={submittingComment || !commentText.trim()}
                        className="m3-btn-filled px-4 py-2.5 text-sm inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <Send className="w-4 h-4" />
                        发送
                      </button>
                    </form>

                    {detail.comments.length === 0 ? (
                      <p
                        className="text-xs text-center py-4"
                        style={{ color: "var(--md-outline)" }}
                      >
                        还没有评论，来写第一条真实反馈吧！
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {detail.comments.map((c) => (
                          <div
                            key={c.id}
                            className="m3-card p-3.5 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold">
                                  {c.username}
                                </span>
                                <span
                                  className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                                  style={{
                                    backgroundColor:
                                      "var(--md-tertiary-container)",
                                    color: "var(--md-on-tertiary-container)",
                                  }}
                                >
                                  {c.userRegion}口味
                                </span>
                                <span
                                  className="text-[11px]"
                                  style={{ color: "var(--md-outline)" }}
                                >
                                  {new Date(c.createdAt).toLocaleString(
                                    "zh-CN",
                                    {
                                      month: "2-digit",
                                      day: "2-digit",
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    }
                                  )}
                                </span>
                              </div>
                              {(c.userId === user.id ||
                                user.role === "admin") && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteComment(c.id)}
                                  className="p-1 rounded-full opacity-60 hover:opacity-100 cursor-pointer"
                                  title="删除评论"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                            <p className="text-sm leading-relaxed break-words">
                              {c.content}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}

              {detailTab === "edit" && (
                <form onSubmit={handleSaveEdit} className="space-y-3.5">
                  <p
                    className="text-xs rounded-2xl px-3.5 py-2.5"
                    style={{
                      backgroundColor: "var(--md-surface-container)",
                      color: "var(--md-on-surface-variant)",
                    }}
                  >
                    类似 Wikipedia + Git 协作模式：所有同学均可直接编辑，每次提交都会在版本树上生成一个新节点，随时可对比或回滚。
                  </p>

                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      所属大区域
                    </label>
                    <select
                      value={editZoneId}
                      onChange={(e) => setEditZoneId(e.target.value)}
                      className="m3-input w-full px-3.5 py-2.5 text-sm"
                    >
                      {zones.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      餐厅名称
                    </label>
                    <input
                      type="text"
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="m3-input w-full px-3.5 py-2.5 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      标签（空格或逗号分隔）
                    </label>
                    <input
                      type="text"
                      value={editTags}
                      onChange={(e) => setEditTags(e.target.value)}
                      className="m3-input w-full px-3.5 py-2.5 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      备注
                    </label>
                    <textarea
                      rows={3}
                      value={editNote}
                      onChange={(e) => setEditNote(e.target.value)}
                      className="m3-input w-full px-3.5 py-2.5 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      本次修改说明（Commit Message）
                    </label>
                    <input
                      type="text"
                      value={editMessage}
                      onChange={(e) => setEditMessage(e.target.value)}
                      placeholder="例如：补充二楼新开麻辣烫标签 / 更新营业备注"
                      className="m3-input w-full px-3.5 py-2.5 text-sm"
                    />
                  </div>

                  {editError && (
                    <div
                      className="rounded-xl px-3 py-2 text-xs"
                      style={{
                        backgroundColor: "var(--md-error-container)",
                        color: "var(--md-on-error-container)",
                      }}
                    >
                      {editError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="m3-btn-filled px-5 py-2.5 text-sm cursor-pointer"
                  >
                    {savingEdit ? "正在提交新版本..." : "提交编辑（生成新版本节点）"}
                  </button>
                </form>
              )}

              {detailTab === "git" && (
                <GitVersionTree
                  restaurantId={detail.id}
                  revisions={revisions}
                  onReverted={async () => {
                    await Promise.all([loadDetail(detail.id), onRefreshData()]);
                  }}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
