"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Check,
  Copy,
  KeyRound,
  Link as LinkIcon,
  MapPin,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  Users,
} from "lucide-react";
import type { UserPublic, UserWithToken, Zone } from "@/lib/types";

interface AdminPanelProps {
  currentUser: UserPublic;
  zones: Zone[];
  onRefreshGlobal: () => Promise<void>;
}

export function AdminPanel({
  currentUser,
  zones,
  onRefreshGlobal,
}: AdminPanelProps) {
  const [users, setUsers] = useState<UserWithToken[]>([]);
  const [newUsername, setNewUsername] = useState("");
  const [newToken, setNewToken] = useState("");
  const [newRole, setNewRole] = useState<"user" | "admin">("user");
  const [newRegion, setNewRegion] = useState("");
  const [userError, setUserError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [zoneName, setZoneName] = useState("");
  const [zoneDesc, setZoneDesc] = useState("");
  const [zoneError, setZoneError] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    const res = await fetch("/api/admin/users");
    if (res.ok) {
      const data = await res.json();
      setUsers(data.users ?? []);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setUserError(null);
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: newUsername,
        token: newToken || undefined,
        role: newRole,
        region: newRegion || undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setUserError(data.error || "创建用户失败");
      return;
    }
    setNewUsername("");
    setNewToken("");
    setNewRegion("");
    setNewRole("user");
    await loadUsers();
  }

  async function handleRegenerateToken(userId: string) {
    const res = await fetch(`/api/admin/users/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ regenerateToken: true }),
    });
    if (res.ok) {
      await loadUsers();
    }
  }

  async function handleDeleteUser(userId: string, username: string) {
    if (!confirm(`确定要删除账号 @${username} 吗？其登录设备将立即失效。`)) {
      return;
    }
    const res = await fetch(`/api/admin/users/${userId}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      setUserError(data.error || "删除失败");
      return;
    }
    await loadUsers();
  }

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  }

  async function handleCreateZone(e: React.FormEvent) {
    e.preventDefault();
    setZoneError(null);
    const res = await fetch("/api/admin/zones", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: zoneName,
        description: zoneDesc,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setZoneError(data.error || "添加大区域失败");
      return;
    }
    setZoneName("");
    setZoneDesc("");
    await onRefreshGlobal();
  }

  async function handleDeleteZone(zoneId: string, name: string) {
    setZoneError(null);
    if (!confirm(`确定删除校园大区域「${name}」吗？`)) return;
    const res = await fetch(`/api/admin/zones/${zoneId}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      setZoneError(data.error || "删除大区域失败");
      return;
    }
    await onRefreshGlobal();
  }

  return (
    <div className="space-y-5">
      {/* User & Token Management */}
      <section className="m3-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Shield className="w-5 h-5" style={{ color: "var(--md-primary)" }} />
          <h3 className="text-base font-bold">管理员 · 账号与 Token 管理</h3>
        </div>

        <form
          onSubmit={handleCreateUser}
          className="grid sm:grid-cols-2 gap-2.5 p-3.5 rounded-2xl"
          style={{ backgroundColor: "var(--md-surface-container)" }}
        >
          <input
            type="text"
            required
            value={newUsername}
            onChange={(e) => setNewUsername(e.target.value)}
            placeholder="新用户名（必填）"
            className="m3-input px-3.5 py-2.5 text-sm"
          />
          <input
            type="text"
            value={newToken}
            onChange={(e) => setNewToken(e.target.value)}
            placeholder="自定义 Token（留空自动随机生成）"
            className="m3-input px-3.5 py-2.5 text-sm"
          />
          <input
            type="text"
            value={newRegion}
            onChange={(e) => setNewRegion(e.target.value)}
            placeholder="初始地区口味（可选，如川渝/广东）"
            className="m3-input px-3.5 py-2.5 text-sm"
          />
          <div className="flex gap-2">
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as "user" | "admin")}
              className="m3-input px-3 py-2.5 text-sm"
            >
              <option value="user">普通同学</option>
              <option value="admin">管理员</option>
            </select>
            <button
              type="submit"
              className="m3-btn-filled flex-1 px-4 py-2.5 text-sm inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              创建账号
            </button>
          </div>
        </form>

        {userError && (
          <div
            className="rounded-xl px-3.5 py-2 text-xs font-medium"
            style={{
              backgroundColor: "var(--md-error-container)",
              color: "var(--md-on-error-container)",
            }}
          >
            {userError}
          </div>
        )}

        <div className="space-y-2.5">
          <div
            className="text-xs font-semibold flex items-center gap-1.5"
            style={{ color: "var(--md-on-surface-variant)" }}
          >
            <Users className="w-3.5 h-3.5" />
            全部账号（{users.length}）· 点击「一键登录链接」可直接发给同学永久绑定设备
          </div>

          {users.map((u) => {
            const loginLink =
              typeof window !== "undefined"
                ? `${window.location.origin}/?u=${encodeURIComponent(
                    u.username
                  )}&t=${encodeURIComponent(u.token)}`
                : "";
            return (
              <div
                key={u.id}
                className="rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                style={{ backgroundColor: "var(--md-surface-container)" }}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm">{u.username}</span>
                    <span
                      className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                      style={{
                        backgroundColor:
                          u.role === "admin"
                            ? "var(--md-primary)"
                            : "var(--md-surface-container-lowest)",
                        color:
                          u.role === "admin"
                            ? "var(--md-on-primary)"
                            : "var(--md-on-surface-variant)",
                      }}
                    >
                      {u.role === "admin" ? "ADMIN" : "USER"}
                    </span>
                    <span
                      className="text-[11px] px-2 py-0.5 rounded-full"
                      style={{
                        backgroundColor: "var(--md-tertiary-container)",
                        color: "var(--md-on-tertiary-container)",
                      }}
                    >
                      {u.region}
                    </span>
                  </div>
                  <div
                    className="text-xs font-mono flex items-center gap-1.5 break-all"
                    style={{ color: "var(--md-on-surface-variant)" }}
                  >
                    <KeyRound className="w-3 h-3 shrink-0" />
                    {u.token}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => copyText(`link-${u.id}`, loginLink)}
                    className="m3-btn-tonal px-3 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedKey === `link-${u.id}` ? (
                      <>
                        <Check className="w-3 h-3" />
                        已复制链接
                      </>
                    ) : (
                      <>
                        <LinkIcon className="w-3 h-3" />
                        一键登录链接
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => copyText(`tok-${u.id}`, u.token)}
                    className="m3-btn-outlined px-2.5 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer"
                    title="复制 Token"
                  >
                    {copiedKey === `tok-${u.id}` ? (
                      <Check className="w-3 h-3" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRegenerateToken(u.id)}
                    className="m3-btn-outlined px-2.5 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer"
                    title="重置 Token（使旧设备下线）"
                  >
                    <RefreshCw className="w-3 h-3" />
                  </button>
                  {u.id !== currentUser.id && (
                    <button
                      type="button"
                      onClick={() => handleDeleteUser(u.id, u.username)}
                      className="m3-btn-outlined px-2.5 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer"
                      style={{ color: "var(--md-error)" }}
                      title="删除账号"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Campus Zones Management */}
      <section className="m3-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <MapPin className="w-5 h-5" style={{ color: "var(--md-primary)" }} />
          <h3 className="text-base font-bold">管理员 · 校园大区域管理（固定）</h3>
        </div>

        <form onSubmit={handleCreateZone} className="grid sm:grid-cols-3 gap-2.5">
          <input
            type="text"
            required
            value={zoneName}
            onChange={(e) => setZoneName(e.target.value)}
            placeholder="大区域名称（如：北门商圈）"
            className="m3-input px-3.5 py-2.5 text-sm"
          />
          <input
            type="text"
            value={zoneDesc}
            onChange={(e) => setZoneDesc(e.target.value)}
            placeholder="简短描述（可选）"
            className="m3-input px-3.5 py-2.5 text-sm"
          />
          <button
            type="submit"
            className="m3-btn-filled px-4 py-2.5 text-sm inline-flex items-center justify-center gap-1 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            添加大区域
          </button>
        </form>

        {zoneError && (
          <div
            className="rounded-xl px-3.5 py-2 text-xs font-medium"
            style={{
              backgroundColor: "var(--md-error-container)",
              color: "var(--md-on-error-container)",
            }}
          >
            {zoneError}
          </div>
        )}

        <div className="space-y-2">
          {zones.map((z) => (
            <div
              key={z.id}
              className="rounded-2xl px-4 py-3 flex items-center justify-between gap-3"
              style={{ backgroundColor: "var(--md-surface-container)" }}
            >
              <div>
                <div className="text-sm font-bold">
                  {z.name}{" "}
                  <span
                    className="text-xs font-normal"
                    style={{ color: "var(--md-on-surface-variant)" }}
                  >
                    ({z.restaurantCount ?? 0} 家餐厅)
                  </span>
                </div>
                {z.description && (
                  <div
                    className="text-xs mt-0.5"
                    style={{ color: "var(--md-on-surface-variant)" }}
                  >
                    {z.description}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => handleDeleteZone(z.id, z.name)}
                className="m3-btn-outlined px-2.5 py-1.5 text-xs cursor-pointer"
                style={{ color: "var(--md-error)" }}
                title="删除大区域（需先清空其下餐厅）"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
