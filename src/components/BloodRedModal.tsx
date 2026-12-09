"use client";

import { useEffect } from "react";

interface BloodRedModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * 全员血红屏幕彩蛋：当前大区域内全部抽完时触发。
 * 采用静态血红背景与清晰文字（无频闪/闪烁动画），点击即可关闭。
 */
export function BloodRedModal({ open, onClose }: BloodRedModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="你吃不吃，吃不吃"
      onClick={onClose}
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center p-6 select-none cursor-pointer"
      style={{
        background:
          "radial-gradient(circle at center, #7f0000 0%, #3d0000 65%, #160000 100%)",
      }}
    >
      <div className="max-w-xl text-center space-y-6">
        <p
          className="text-4xl sm:text-6xl font-black tracking-[0.18em] leading-tight"
          style={{
            color: "#ff2a2a",
            textShadow:
              "0 0 24px rgba(255, 0, 0, 0.85), 0 4px 12px rgba(0, 0, 0, 0.9)",
            fontFamily:
              '"Noto Serif SC", "Songti SC", "STSong", "SimSun", serif',
          }}
        >
          你吃不吃，吃不吃
        </p>
        <p
          className="text-xs sm:text-sm tracking-widest uppercase"
          style={{ color: "rgba(255, 190, 190, 0.75)" }}
        >
          本区域候选已全部抽完 · 点击任意处重新开始
        </p>
      </div>
    </div>
  );
}
