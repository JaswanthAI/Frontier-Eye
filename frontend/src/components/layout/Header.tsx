/**
 * Header — Frontier Eye v2
 * Professional enterprise security platform top bar.
 * Includes: Logo, system status, search, notifications, theme toggle, user profile.
 */
import React, { useState } from "react";
import {
  Shield,
  Search,
  Bell,
  Sun,
  Moon,
  Monitor,
  LogOut,
  ChevronDown,
  Menu,
  Activity,
  Database,
  Cpu,
  Volume2,
  VolumeX,
  Globe,
  Clock,
} from "lucide-react";
import { useSurveillance } from "../../context/SurveillanceContext";
import { useAuth } from "../../context/AuthContext";
import { useTheme, ThemeMode } from "../../context/ThemeContext";

const THEME_ICONS: Record<ThemeMode, React.ReactNode> = {
  dark:   <Moon className="w-4 h-4" />,
  light:  <Sun className="w-4 h-4" />,
  system: <Monitor className="w-4 h-4" />,
};

const THEME_CYCLE: ThemeMode[] = ["dark", "light", "system"];

export const Header: React.FC = () => {
  const { alerts, cameras, soundEnabled, setSoundEnabled, triggerSoundPing, setSearchOpen, timeIST, dateIST, timeUTC, dateUTC, setCurrentPage } = useSurveillance();
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const [showUserMenu, setShowUserMenu] = useState(false);

  const unreadAlerts = alerts.filter((a) => a.status === "ACTIVE").length;
  const onlineCams   = cameras.filter((c) => c.status === "ONLINE").length;
  const criticalAlerts = alerts.filter((a) => a.severity === "CRITICAL" && a.status === "ACTIVE").length;

  // Cycle theme: dark → light → system → dark
  const cycleTheme = () => {
    const currentIdx = THEME_CYCLE.indexOf(theme);
    const next = THEME_CYCLE[(currentIdx + 1) % THEME_CYCLE.length];
    setTheme(next);
  };

  const themeLabel = { dark: "Dark", light: "Light", system: "System" }[theme];

  return (
    <header
      className="h-14 border-b shrink-0 flex items-center gap-3 px-4 z-30 relative"
      style={{
        background: "var(--glass-bg)",
        backdropFilter: "blur(var(--glass-blur))",
        WebkitBackdropFilter: "blur(var(--glass-blur))",
        borderColor: "var(--glass-border)",
        boxShadow: "var(--shadow-sm)",
      }}
    >
      {/* ── Logo ─────────────────────────────────────── */}
      <div className="flex items-center gap-2.5 mr-2 shrink-0">
        <div
          className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 overflow-hidden border border-cyan-500/20 bg-slate-900/60 shadow-[0_0_15px_rgba(6,182,212,0.15)]"
        >
          <img src="/logo.png" alt="Frontier Eye Logo" className="w-full h-full object-cover" />
        </div>
        <div className="hidden md:block">
          <div className="font-semibold text-sm leading-tight text-slate-100 flex items-center gap-1.5">
            Frontier Eye
            <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">V3</span>
          </div>
          <div className="text-[10px] leading-tight font-mono uppercase tracking-wider" style={{ color: "var(--text-faint)" }}>
            Border Security Platform
          </div>
        </div>
      </div>

      {/* ── System Status Chips ────────────────────────── */}
      <div className="hidden lg:flex items-center gap-2 ml-2">
        {/* Camera status */}
        <div
          className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border"
          style={{
            background: onlineCams > 0 ? "var(--success-muted)" : "var(--danger-muted)",
            borderColor: onlineCams > 0 ? "rgba(16,185,129,0.25)" : "rgba(239,68,68,0.25)",
            color: onlineCams > 0 ? "var(--success)" : "var(--danger)",
          }}
        >
          <Cpu className="w-3 h-3" />
          <span className="font-medium font-mono">{onlineCams}</span>
          <span className="text-[10px] opacity-70">Online</span>
        </div>

        {/* Active alerts */}
        {criticalAlerts > 0 && (
          <div
            className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border animate-pulse"
            style={{
              background: "var(--danger-muted)",
              borderColor: "rgba(239,68,68,0.30)",
              color: "var(--danger)",
            }}
          >
            <Activity className="w-3 h-3" />
            <span className="font-medium font-mono">{criticalAlerts}</span>
            <span className="text-[10px] opacity-70">Critical</span>
          </div>
        )}

        {/* Backend connection status */}
        <div
          className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border"
          style={{
            background: "var(--info-muted)",
            borderColor: "rgba(6,182,212,0.20)",
            color: "var(--info)",
          }}
        >
          <Database className="w-3 h-3" />
          <span className="font-medium text-[10px] opacity-80">Live</span>
        </div>
      </div>

      {/* ── Dual Clock HUD: India (IST) & Global (UTC) ── */}
      <div
        className="hidden sm:flex items-center gap-2.5 px-3 py-1 rounded-lg border shadow-xs transition-colors ml-1"
        style={{
          background: "var(--glass-inset-bg)",
          borderColor: "var(--glass-border)",
        }}
      >
        {/* India Standard Time (IST) */}
        <div className="flex items-center gap-1.5">
          <span className="text-xs select-none" title="India Standard Time (UTC+05:30)">🇮🇳</span>
          <div className="flex flex-col leading-none">
            <div className="flex items-center gap-1">
              <span className="font-mono font-bold text-xs tabular-nums text-amber-400">
                {timeIST || "--:--:--"}
              </span>
              <span className="text-[9px] font-semibold px-1 py-0.2 rounded font-mono bg-amber-500/15 text-amber-300 border border-amber-500/20">
                IST
              </span>
            </div>
            <span className="text-[9px] mt-0.5 font-mono" style={{ color: "var(--text-faint)" }}>
              {dateIST || "---"}
            </span>
          </div>
        </div>

        <div className="h-5 w-px bg-white/10 shrink-0 mx-0.5" />

        {/* Global Time (UTC / Zulu) */}
        <div className="flex items-center gap-1.5">
          <Globe className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <div className="flex flex-col leading-none">
            <div className="flex items-center gap-1">
              <span className="font-mono font-bold text-xs tabular-nums text-cyan-300">
                {timeUTC || "--:--:--"}
              </span>
              <span className="text-[9px] font-semibold px-1 py-0.2 rounded font-mono bg-cyan-500/15 text-cyan-300 border border-cyan-500/20">
                UTC
              </span>
            </div>
            <span className="text-[9px] mt-0.5 font-mono" style={{ color: "var(--text-faint)" }}>
              {dateUTC || "---"}
            </span>
          </div>
        </div>
      </div>

      {/* ── Spacer ────────────────────────────────────── */}
      <div className="flex-1" />

      {/* ── Global Search ─────────────────────────────── */}
      <button
        onClick={() => setSearchOpen(true)}
        className="btn btn-ghost text-xs hidden sm:flex items-center gap-2"
        style={{ color: "var(--text-faint)" }}
      >
        <Search className="w-3.5 h-3.5" />
        <span>Search…</span>
        <kbd
          className="ml-1 text-[10px] px-1.5 py-0.5 rounded"
          style={{ background: "var(--glass-inset-bg)", border: "1px solid var(--glass-border)", color: "var(--text-faint)", fontFamily: "JetBrains Mono, monospace" }}
        >
          ⌘K
        </kbd>
      </button>

      {/* ── Sound Toggle ──────────────────────────────── */}
      <button
        onClick={() => {
          setSoundEnabled(!soundEnabled);
          if (!soundEnabled) triggerSoundPing();
        }}
        className="btn btn-ghost p-2"
        title={soundEnabled ? "Mute Alerts" : "Unmute Alerts"}
        style={{ color: "var(--text-muted)" }}
      >
        {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
      </button>

      {/* ── Theme Toggle ──────────────────────────────── */}
      <button
        onClick={cycleTheme}
        className="btn btn-ghost p-2 flex items-center gap-1.5 text-xs"
        title={`Current: ${themeLabel} — Click to switch`}
        style={{ color: "var(--text-muted)" }}
      >
        {THEME_ICONS[theme]}
        <span className="hidden md:block text-[11px]">{themeLabel}</span>
      </button>

      {/* ── Alert Bell ────────────────────────────────── */}
      <button
        onClick={() => setCurrentPage('alerts')}
        className="relative btn btn-ghost p-2"
        style={{ color: "var(--text-muted)" }}
        title="View Alerts & Incident Triage"
      >
        <Bell className="w-4 h-4" />
        {unreadAlerts > 0 && (
          <span
            className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full text-[9px] font-bold flex items-center justify-center"
            style={{ background: "var(--danger)", color: "white" }}
          >
            {unreadAlerts > 9 ? "9+" : unreadAlerts}
          </span>
        )}
      </button>

      {/* ── User Profile ──────────────────────────────── */}
      <div className="relative">
        <button
          onClick={() => setShowUserMenu(!showUserMenu)}
          className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 border transition-colors"
          style={{
            background: showUserMenu ? "var(--glass-bg)" : "transparent",
            borderColor: showUserMenu ? "var(--glass-border-mid)" : "transparent",
            color: "var(--text)",
          }}
        >
          <div
            className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
            style={{ background: "var(--accent)" }}
          >
            {(user?.callsign?.[0] ?? user?.username?.[0] ?? "U").toUpperCase()}
          </div>
          <span className="hidden md:block text-sm font-medium max-w-[100px] truncate">
            {user?.callsign ?? user?.username ?? "Operator"}
          </span>
          <ChevronDown className="w-3 h-3 opacity-60 hidden md:block" />
        </button>

        {showUserMenu && (
          <div
            className="absolute right-0 top-full mt-2 w-56 rounded-xl shadow-2xl z-50 overflow-hidden"
            style={{
              background: "var(--glass-bg)",
              backdropFilter: "blur(var(--glass-blur-heavy))",
              WebkitBackdropFilter: "blur(var(--glass-blur-heavy))",
              border: "1px solid var(--glass-border-mid)",
              boxShadow: "var(--shadow-overlay)",
            }}
          >
            {/* Profile info */}
            <div className="px-4 py-3 border-b" style={{ borderColor: "var(--divider)" }}>
              <div className="font-semibold text-sm" style={{ color: "var(--text)" }}>
                {user?.callsign ?? user?.username}
              </div>
              <div className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
                {user?.role ?? "Operator"}
              </div>
              {user?.clearance && (
                <div className="text-[10px] mt-1 font-mono" style={{ color: "var(--text-faint)" }}>
                  {user.clearance}
                </div>
              )}
            </div>

            {/* Theme selection */}
            <div className="px-2 py-2 border-b" style={{ borderColor: "var(--divider)" }}>
              <div className="text-[10px] font-semibold uppercase tracking-wider px-2 pb-1" style={{ color: "var(--text-faint)" }}>
                Appearance
              </div>
              {(["dark", "light", "system"] as ThemeMode[]).map((mode) => (
                <button
                  key={mode}
                  onClick={() => { setTheme(mode); setShowUserMenu(false); }}
                  className="w-full text-left flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs transition-colors"
                  style={{
                    background: theme === mode ? "var(--accent-muted)" : "transparent",
                    color: theme === mode ? "var(--accent)" : "var(--text-muted)",
                  }}
                >
                  {THEME_ICONS[mode]}
                  <span className="capitalize">{mode} mode</span>
                </button>
              ))}
            </div>

            {/* Logout */}
            <div className="px-2 py-2">
              <button
                onClick={() => { logout(); setShowUserMenu(false); }}
                className="w-full text-left flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs transition-colors"
                style={{ color: "var(--danger)" }}
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            </div>
          </div>
        )}
      </div>
    </header>
  );
};
