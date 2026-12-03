"use client";

import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";

type ThemePref = "system" | "light" | "dark";
const STORAGE_KEY = "eat_theme_pref";

function applyTheme(pref: ThemePref) {
  const root = document.documentElement;
  if (pref === "system") {
    root.removeAttribute("data-theme");
  } else {
    root.setAttribute("data-theme", pref);
  }
}

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const [pref, setPref] = useState<ThemePref>("system");

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY) as ThemePref | null;
    if (saved === "light" || saved === "dark" || saved === "system") {
      setPref(saved);
      applyTheme(saved);
    }
  }, []);

  function cycleTheme() {
    const next: ThemePref =
      pref === "system" ? "dark" : pref === "dark" ? "light" : "system";
    setPref(next);
    localStorage.setItem(STORAGE_KEY, next);
    applyTheme(next);
  }

  const label =
    pref === "system"
      ? "自动"
      : pref === "dark"
      ? "Tender Dark"
      : "One Light";

  const Icon = pref === "system" ? Monitor : pref === "dark" ? Moon : Sun;

  return (
    <button
      type="button"
      onClick={cycleTheme}
      title="切换配色：跟随系统 / Tender Dark / One Light"
      className="m3-btn-outlined px-2.5 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer shrink-0"
    >
      <Icon className="w-3.5 h-3.5" style={{ color: "var(--md-primary)" }} />
      {!compact && <span>{label}</span>}
    </button>
  );
}
