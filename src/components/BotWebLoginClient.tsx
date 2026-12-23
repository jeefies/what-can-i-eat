"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2, UtensilsCrossed } from "lucide-react";
import type { WebLoginTicketStatus } from "@/lib/bot-web-login";

interface BotWebLoginClientProps {
  ticket: string;
  initialStatus: WebLoginTicketStatus;
}

const INITIAL_ERRORS: Record<Exclude<WebLoginTicketStatus, "valid">, string> = {
  invalid: "登录链接无效，请回到 QQ 私聊机器人重新发送 /web。",
  used: "该登录链接已被使用，请回到 QQ 私聊机器人重新发送 /web。",
  expired: "该登录链接已过期（2 分钟有效），请回到 QQ 私聊机器人重新发送 /web。",
};

export function BotWebLoginClient({
  ticket,
  initialStatus,
}: BotWebLoginClientProps) {
  const [status, setStatus] = useState<"loading" | "error">(
    initialStatus === "valid" ? "loading" : "error"
  );
  const [errorMessage, setErrorMessage] = useState<string>(
    initialStatus === "valid" ? "" : INITIAL_ERRORS[initialStatus]
  );
  const startedRef = useRef(false);

  const performLogin = useCallback(async () => {
    setStatus("loading");
    setErrorMessage("");
    try {
      const res = await fetch("/api/auth/bot-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticket }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatus("error");
        setErrorMessage(
          data.error || "自动登录失败，请回到 QQ 私聊机器人重新发送 /web。"
        );
        return;
      }
      window.location.replace(data.redirectTo || "/");
    } catch {
      setStatus("error");
      setErrorMessage("网络错误，请检查连接后重试。");
    }
  }, [ticket]);

  useEffect(() => {
    if (initialStatus !== "valid" || startedRef.current) return;
    startedRef.current = true;
    void performLogin();
  }, [initialStatus, performLogin]);

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center p-5">
      <div className="m3-card-elevated w-full max-w-sm p-6 sm:p-8 text-center space-y-4">
        <div
          className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center"
          style={{
            backgroundColor: "var(--md-primary-container)",
            color: "var(--md-on-primary-container)",
          }}
        >
          <UtensilsCrossed className="w-7 h-7" />
        </div>
        <h1 className="text-lg font-bold">今天吃什么 · 自动登录</h1>

        {status === "loading" ? (
          <div className="space-y-2 py-2">
            <Loader2
              className="w-6 h-6 mx-auto animate-spin"
              style={{ color: "var(--md-primary)" }}
            />
            <p
              className="text-xs"
              style={{ color: "var(--md-on-surface-variant)" }}
            >
              正在验证一次性登录票据，请稍候...
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div
              className="rounded-2xl px-3.5 py-3 text-xs font-medium flex items-start gap-2 text-left"
              style={{
                backgroundColor: "var(--md-error-container)",
                color: "var(--md-on-error-container)",
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
            <div className="flex items-center justify-center gap-2">
              <a
                href="/"
                className="m3-btn-filled px-4 py-2 text-xs inline-flex items-center"
              >
                前往手动登录
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
