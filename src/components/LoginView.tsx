"use client";

import { useEffect, useState } from "react";
import { KeyRound, Lock, UtensilsCrossed } from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";

interface LoginViewProps {
  initialUsername?: string;
  initialToken?: string;
  redirectTo?: string;
}

export function LoginView({
  initialUsername = "",
  initialToken = "",
  redirectTo = "/",
}: LoginViewProps) {
  const [username, setUsername] = useState(initialUsername);
  const [token, setToken] = useState(initialToken);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function performLogin(u: string, t: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: u, token: t }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "登录失败，请检查用户名与 Token");
        setLoading(false);
        return;
      }
      window.location.href = redirectTo || "/";
    } catch {
      setError("网络连接失败，请稍后重试");
      setLoading(false);
    }
  }

  // Support one-click invite login links: /?u=alice&t=xxxx
  useEffect(() => {
    if (initialUsername && initialToken) {
      performLogin(initialUsername, initialToken);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!username.trim() || !token.trim()) {
      setError("请输入用户名和 Token");
      return;
    }
    performLogin(username, token);
  }

  return (
    <div className="min-h-dvh flex items-center justify-center p-5 relative">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <div className="m3-card-elevated w-full max-w-md p-7 sm:p-9 animate-pop-in">
        <div className="flex flex-col items-center text-center mb-7">
          <div
            className="w-16 h-16 rounded-[22px] flex items-center justify-center mb-4 shadow-sm"
            style={{
              backgroundColor: "var(--md-primary-container)",
              color: "var(--md-on-primary-container)",
            }}
          >
            <UtensilsCrossed className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">今天吃什么</h1>
          <p
            className="text-sm mt-1.5"
            style={{ color: "var(--md-on-surface-variant)" }}
          >
            What Can I Eat · 校园私有约饭决策工具
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              className="block text-xs font-semibold mb-1.5 px-1"
              style={{ color: "var(--md-on-surface-variant)" }}
            >
              用户名
            </label>
            <input
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="输入管理员分配的用户名"
              className="m3-input w-full px-4 py-3.5 text-sm"
            />
          </div>

          <div>
            <label
              className="block text-xs font-semibold mb-1.5 px-1"
              style={{ color: "var(--md-on-surface-variant)" }}
            >
              访问 Token
            </label>
            <div className="relative">
              <input
                type="password"
                autoComplete="current-password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="输入专属 Token（验证后永久记住本设备）"
                className="m3-input w-full pl-4 pr-11 py-3.5 text-sm"
              />
              <KeyRound
                className="w-4 h-4 absolute right-4 top-1/2 -translate-y-1/2"
                style={{ color: "var(--md-outline)" }}
              />
            </div>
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

          <button
            type="submit"
            disabled={loading}
            className="m3-btn-filled w-full py-3.5 text-sm mt-2 flex items-center justify-center gap-2 cursor-pointer"
          >
            <Lock className="w-4 h-4" />
            {loading ? "正在验证设备凭证..." : "登录并绑定此设备"}
          </button>
        </form>

        <div
          className="mt-6 pt-5 border-t text-xs text-center leading-relaxed"
          style={{
            borderColor: "var(--md-outline-variant)",
            color: "var(--md-on-surface-variant)",
          }}
        >
          本站不开放公开注册，账号与 Token 由管理员统一分配。
          <br />
          支持手机浏览器「添加到主屏幕」作为全屏 App 使用。
        </div>
      </div>
    </div>
  );
}
