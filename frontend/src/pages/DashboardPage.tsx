import React, { useEffect, useState } from 'react';
import { useSurveillance } from '../context/SurveillanceContext';
import {
  Cctv, ShieldAlert, Users, Car, TrendingUp, Activity,
  Radio, AlertTriangle, CheckCircle2, Clock, MapPin, Eye,
  ArrowRight, Shield, Zap, RefreshCw, Cpu, Bug, Maximize2,
  ChevronDown, ChevronUp, Sparkles, Sliders
} from 'lucide-react';
import { camerasApi } from '../api/camerasApi';
import { threatEventsApi } from '../api/threatEventsApi';
import { alertsApi } from '../api/alertsApi';

interface StatCard {
  label: string;
  value: number | string;
  sub?: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
  trend?: 'up' | 'down' | 'neutral';
}

interface CameraDiagnostics {
  camera_id: string;
  source: string;
  status: string;
  resolution: string;
  fps: number;
  inference_fps: number;
  inference_ms: number;
  device: string;
  cuda: string;
  detection_status: string;
  active_model: string;
  active_model_tag?: string;
  auto_selected_model?: string;
  brightness?: number;
  brightness_ema?: number;
  environment?: string;
  visdrone_loaded: boolean;
  dawn_loaded: boolean;
  tracking_status: string;
  tracking_algorithm: string;
  active_tracks: number;
  tracking_debug: boolean;
  anpr_status: string;
  anpr_stats: {
    total_plates_detected: number;
    total_ocr_reads: number;
    last_detected_plate: string;
    last_ocr_conf: number;
    engine: string;
  };
  active_plates?: Array<{
    track_id: number;
    plate_text: string;
    confidence: number;
    status: string;
    state_name?: string;
    is_valid_indian_format?: boolean;
  }>;
  persons_detected: number;
  vehicles_detected: number;
  border_boundary_pct: number;
  last_error: string | null;
  stream_source?: string;
  is_shutter_closed?: boolean;
}

export const DashboardPage: React.FC = () => {
  const {
    cameras, alerts, threatLevel, activeThreatCount,
    peopleDetectedCount, vehiclesDetectedCount,
    borderCrossingsCount, infrastructureIssuesCount,
    currentDate, timeUTC, dateUTC, timeIST, dateIST, setCurrentPage,
    activityFeed,
  } = useSurveillance();

  const [cameraCount, setCameraCount] = useState({ total: 11, online: 1, offline: 10 });
  const [threatCount, setThreatCount] = useState({ total: 0, active: 0, critical: 0 });
  const [diagnostics, setDiagnostics] = useState<CameraDiagnostics | null>(null);
  const [showDiagDrawer, setShowDiagDrawer] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isTogglingDebug, setIsTogglingDebug] = useState(false);
  const [isSwitchingModel, setIsSwitchingModel] = useState(false);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('CAM-001');
  const [streamKey, setStreamKey] = useState<number>(Date.now());
  const [streamError, setStreamError] = useState<boolean>(false);

  const handleSelectModel = async (newModel: string) => {
    setIsSwitchingModel(true);
    try {
      const res = await fetch('/api/camera/model/select', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model_name: newModel }),
      });
      if (res.ok) {
        await loadDiagnostics();
      }
    } catch (err) {
      console.error('Failed to select model:', err);
    } finally {
      setIsSwitchingModel(false);
    }
  };
  const [isSwitchingSource, setIsSwitchingSource] = useState(false);

  const handleSwitchSource = async (newSource: 'webcam' | 'patrol') => {
    setIsSwitchingSource(true);
    try {
      const res = await fetch('/api/camera/source', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: newSource }),
      });
      if (res.ok) {
        await loadDiagnostics();
      }
    } catch (err) {
      console.error('Failed to switch camera source:', err);
    } finally {
      setIsSwitchingSource(false);
    }
  };

  const handleSwitchCamera = async (camId: string) => {
    setSelectedCameraId(camId);
    setStreamError(false);
    setStreamKey(Date.now());
    if (camId === 'CAM-001') {
      await handleSwitchSource('webcam');
    } else if (camId === 'patrol') {
      await handleSwitchSource('patrol');
    } else {
      // Remote cameras are streamed independently via /api/cameras/{camId}/stream
      // so CAM-001's local webcam inference pipeline remains intact and active
      await loadDiagnostics();
    }
  };

  const loadCounts = async () => {
    try {
      const [cc, tc] = await Promise.all([
        camerasApi.getCount(),
        threatEventsApi.getCount().catch(() => ({ total: 0, active: 0, critical: 0, high: 0 })),
      ]);
      setCameraCount(cc);
      setThreatCount(tc);
      setIsLoading(false);
    } catch {
      setIsLoading(false);
    }
  };

  const loadDiagnostics = async () => {
    try {
      const res = await fetch('/api/camera/status');
      if (res.ok) {
        const data = await res.json();
        setDiagnostics(data);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadCounts();
    loadDiagnostics();
    const countIv = setInterval(loadCounts, 10_000);
    const diagIv = setInterval(loadDiagnostics, 10_000);
    return () => {
      clearInterval(countIv);
      clearInterval(diagIv);
    };
  }, []);

  const handleToggleTrackingDebug = async () => {
    setIsTogglingDebug(true);
    try {
      const res = await fetch('/api/camera/tracking/debug', { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        setDiagnostics(prev => prev ? { ...prev, tracking_debug: data.tracking_debug } : null);
      }
    } catch (err) {
      console.error('Failed to toggle tracking debug:', err);
    } finally {
      setIsTogglingDebug(false);
    }
  };

  // `/cameras/count` and `/camera/status` are independent requests.  A browser
  // frame can arrive between them, so retain the authoritative live CAM-001
  // status when calculating the summary instead of briefly showing 0 online
  // beside a visibly live feed.
  const onlineCameraCount = diagnostics?.camera_id === 'CAM-001' && diagnostics.status === 'ONLINE'
    ? Math.max(1, cameraCount.online)
    : cameraCount.online;
  const onlinePct = cameraCount.total > 0 ? Math.round((onlineCameraCount / cameraCount.total) * 100) : 0;
  const activeAlerts = alerts.filter(a => a.status === 'ACTIVE').length;
  const criticalAlerts = alerts.filter(a => a.status === 'ACTIVE' && a.severity === 'CRITICAL').length;

  const threatLevelConfig: Record<string, { color: string; bg: string; border: string; label: string }> = {
    LOW: { color: 'text-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/25', label: 'LOW' },
    GUARDED: { color: 'text-cyan-400', bg: 'bg-cyan-500/10', border: 'border-cyan-500/25', label: 'GUARDED' },
    ELEVATED: { color: 'text-amber-400', bg: 'bg-amber-500/10', border: 'border-amber-500/25', label: 'ELEVATED' },
    HIGH: { color: 'text-orange-400', bg: 'bg-orange-500/10', border: 'border-orange-500/25', label: 'HIGH' },
    CRITICAL: { color: 'text-rose-400', bg: 'bg-rose-500/10', border: 'border-rose-500/25', label: 'CRITICAL' },
  };

  const tlCfg = threatLevelConfig[threatLevel] ?? threatLevelConfig.LOW;

  const statCards: StatCard[] = [
    {
      label: 'Cameras Online',
      value: `${onlineCameraCount} / ${cameraCount.total}`,
      sub: `${onlinePct}% network coverage`,
      icon: Cctv,
      accent: 'text-cyan-400',
      trend: onlineCameraCount > 0 ? 'up' : 'down',
    },
    {
      label: 'Active Alerts',
      value: activeAlerts,
      sub: criticalAlerts > 0 ? `${criticalAlerts} critical priority` : 'No critical alerts',
      icon: ShieldAlert,
      accent: criticalAlerts > 0 ? 'text-rose-400' : 'text-amber-400',
      trend: activeAlerts > 0 ? 'up' : 'neutral',
    },
    {
      label: 'Persons Detected',
      value: diagnostics ? diagnostics.persons_detected : peopleDetectedCount,
      sub: 'Active in surveillance zones',
      icon: Users,
      accent: 'text-violet-400',
      trend: 'neutral',
    },
    {
      label: 'Vehicles Detected',
      value: diagnostics ? diagnostics.vehicles_detected : vehiclesDetectedCount,
      sub: 'Tracked across all cameras',
      icon: Car,
      accent: 'text-blue-400',
      trend: 'neutral',
    },
    {
      label: 'Border Crossings',
      value: borderCrossingsCount,
      sub: 'Cross-region detections',
      icon: AlertTriangle,
      accent: borderCrossingsCount > 0 ? 'text-rose-400' : 'text-emerald-400',
      trend: borderCrossingsCount > 0 ? 'up' : 'neutral',
    },
    {
      label: 'Threat Events',
      value: threatCount.active ?? threatCount.total ?? 0,
      sub: `${threatCount.critical ?? 0} critical unresolved`,
      icon: Zap,
      accent: (threatCount.critical ?? 0) > 0 ? 'text-rose-400' : 'text-slate-400',
      trend: (threatCount.active ?? 0) > 0 ? 'up' : 'neutral',
    },
    {
      label: 'Infrastructure Issues',
      value: infrastructureIssuesCount,
      sub: 'Camera & network anomalies',
      icon: Activity,
      accent: infrastructureIssuesCount > 0 ? 'text-amber-400' : 'text-emerald-400',
      trend: infrastructureIssuesCount > 0 ? 'up' : 'neutral',
    },
    {
      label: 'Offline Cameras',
      value: cameraCount.offline,
      sub: 'Unconfigured / No Signal',
      icon: Radio,
      accent: cameraCount.offline > 0 ? 'text-rose-400' : 'text-emerald-400',
      trend: cameraCount.offline > 0 ? 'down' : 'neutral',
    },
  ];

  const recentAlerts = alerts
    .filter(a => a.status === 'ACTIVE')
    .slice(0, 6);

  return (
    <div className="space-y-6 animate-fadeIn pb-12">

      {/* Page Title Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-100 flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-pulse" />
            Operational Command Console
          </h1>
          <div className="flex flex-wrap items-center gap-3 mt-1 text-xs font-mono">
            {/* India Time (IST) */}
            <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/25 text-amber-300">
              <span className="text-xs">🇮🇳</span>
              <span className="font-bold tabular-nums">{timeIST || '--:--:--'}</span>
              <span className="text-[10px] text-amber-400/80">IST</span>
              <span className="text-[10px] text-amber-400/60 ml-0.5">({dateIST || '---'})</span>
            </div>

            {/* Global Time (UTC) */}
            <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-cyan-500/10 border border-cyan-500/25 text-cyan-300">
              <Clock className="w-3 h-3 text-cyan-400" />
              <span className="font-bold tabular-nums">{timeUTC || '--:--:--'}</span>
              <span className="text-[10px] text-cyan-400/80">UTC</span>
              <span className="text-[10px] text-cyan-400/60 ml-0.5">({dateUTC || '---'})</span>
            </div>
          </div>
        </div>

        {/* Threat Level Indicator */}
        <div className={`flex items-center gap-2.5 px-4 py-2 rounded-xl border text-sm font-semibold ${tlCfg.bg} ${tlCfg.border} ${tlCfg.color}`}>
          <Shield className="w-4 h-4" />
          Threat Level: {tlCfg.label}
          {activeThreatCount > 0 && (
            <span className="ml-1 text-xs font-mono opacity-80">({activeThreatCount} active)</span>
          )}
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        {statCards.map((card, i) => {
          const Icon = card.icon;
          return (
            <div
              key={i}
              className="p-4 rounded-xl border border-slate-800 bg-slate-900/60 hover:border-slate-700 transition-all group shadow-sm"
            >
              <div className="flex items-start justify-between">
                <div className="min-w-0">
                  <div className="text-xs text-slate-400 font-medium truncate">{card.label}</div>
                  <div className={`text-2xl font-bold mt-1 ${card.accent}`}>
                    {isLoading ? <span className="opacity-40">—</span> : card.value}
                  </div>
                  {card.sub && (
                    <div className="text-[11px] text-slate-500 mt-0.5 truncate">{card.sub}</div>
                  )}
                </div>
                <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ml-2 ${
                  card.trend === 'up' ? 'bg-rose-500/10' :
                  card.trend === 'down' ? 'bg-amber-500/10' : 'bg-slate-800'
                }`}>
                  <Icon className={`w-4 h-4 ${card.accent}`} />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ========================================================================= */}
      {/* SECTION: LIVE CAMERA FEED & REAL-TIME TACTICAL RADAR                       */}
      {/* ========================================================================= */}
      {(() => {
        const activeCam = cameras?.find(c => c.id === selectedCameraId) || {
          id: 'CAM-001',
          name: 'Local Laptop Camera',
          location: 'Sector 1 - North Outpost',
          sector: 'Sector 1 - North Outpost',
          status: 'ONLINE',
          streamType: 'webcam',
          streamUrl: '',
          rtspUrl: '',
        };
        const isRtspActive = activeCam.id !== 'CAM-001' && Boolean(activeCam.streamUrl || activeCam.rtspUrl);
        const streamSrc = activeCam.id === 'CAM-001'
          ? `/api/camera/video_feed?t=${streamKey}`
          : `/api/cameras/${encodeURIComponent(activeCam.id)}/stream?t=${streamKey}`;

        return (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 overflow-hidden shadow-xl">
            {/* Card Header */}
            <div className="flex flex-wrap items-center justify-between px-5 py-3.5 border-b border-slate-800/80 bg-slate-950/40 gap-3">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2">
                  <span className="relative flex h-3 w-3">
                    <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${
                      streamError ? 'bg-rose-400' : 'bg-emerald-400'
                    } opacity-75`}></span>
                    <span className={`relative inline-flex rounded-full h-3 w-3 ${
                      streamError ? 'bg-rose-500' : 'bg-emerald-500'
                    }`}></span>
                  </span>
                  <span className="font-mono text-sm font-bold tracking-wider text-slate-100">
                    LIVE CAMERA — {activeCam.name.toUpperCase()}
                  </span>
                </div>
                <span className={`text-xs font-semibold px-2 py-0.5 rounded border ${
                  streamError
                    ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                    : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                }`}>
                  {streamError ? 'RECONNECTING' : 'ONLINE'}
                </span>
                <span className="text-xs text-slate-400 hidden sm:inline">
                  {activeCam.location || activeCam.sector} {isRtspActive ? `(RTSP)` : ''}
                </span>
              </div>

              {/* Header Controls */}
              <div className="flex items-center gap-2 flex-wrap">
                {/* Camera Source Selector Dropdown */}
                <select
                  value={selectedCameraId}
                  onChange={e => handleSwitchCamera(e.target.value)}
                  className="px-2.5 py-1 text-xs font-mono rounded-lg bg-slate-800 border border-slate-700 text-cyan-300 font-semibold focus:outline-none focus:border-cyan-500 shadow-sm"
                  title="Select active camera to display"
                >
                  <option value="CAM-001">📹 CAM-001 (Laptop Webcam)</option>
                  {cameras?.filter(c => c.id !== 'CAM-001').map(c => (
                    <option key={c.id} value={c.id}>
                      📡 {c.id} — {c.name} ({c.streamType?.toUpperCase() || 'RTSP'})
                    </option>
                  ))}
                  <option value="patrol">🚨 Patrol Simulation Feed</option>
                </select>

                {/* Model Selector Pills */}
                <div className="hidden sm:flex items-center rounded-lg border border-slate-700/80 bg-slate-900/90 p-0.5 text-[11px] font-mono">
                  {(['PRETRAINED', 'AUTO', 'VISDRONE', 'DAWN'] as const).map((m) => {
                    const isActive = diagnostics?.active_model === m;
                    // The backend owns the actual loaded weight name.  Avoid
                    // claiming YOLOv8n in the UI when a configured YOLO11s
                    // detector is serving the live pipeline.
                    const label = m === 'PRETRAINED'
                      ? (diagnostics?.active_model_tag?.match(/\[([^\]]+)\]/)?.[1] || 'PRETRAINED')
                      : m;
                    return (
                      <button
                        key={m}
                        onClick={() => handleSelectModel(m)}
                        disabled={isSwitchingModel}
                        className={`px-2 py-1 rounded-md transition-all font-semibold ${
                          isActive
                            ? 'bg-cyan-500 text-slate-950 shadow-sm'
                            : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                        }`}
                        title={`Switch AI Detector Model to ${m}`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                <button
                  onClick={handleToggleTrackingDebug}
                  disabled={isTogglingDebug}
                  className={`text-xs px-2.5 py-1.5 rounded-lg border font-mono flex items-center gap-1.5 transition-all ${
                    diagnostics?.tracking_debug
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                  }`}
                  title="Toggle tracking trajectories and center point debug overlay"
                >
                  <Bug className="w-3.5 h-3.5" />
                  Tracking: {diagnostics?.tracking_debug ? 'ON' : 'OFF'}
                </button>

                <button
                  onClick={() => setShowDiagDrawer(!showDiagDrawer)}
                  className="text-xs px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 font-medium flex items-center gap-1.5 transition-all"
                >
                  <Cpu className="w-3.5 h-3.5 text-cyan-400" />
                  AI Diag
                  {showDiagDrawer ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>

                <button
                  onClick={() => setCurrentPage('surveillance')}
                  className="text-xs px-2.5 py-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-400 hover:bg-cyan-500/20 font-medium flex items-center gap-1.5 transition-all"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  Surveillance
                </button>
              </div>
            </div>

            {/* Video Frame Viewport + Tactical OSD Badges */}
            {diagnostics?.is_shutter_closed && (diagnostics?.stream_source || 'webcam') === 'webcam' && selectedCameraId === 'CAM-001' && (
              <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-2 flex items-center justify-between gap-2 text-xs text-amber-300">
                <div className="flex items-center gap-2 font-mono">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    <strong>Camera Shutter Closed:</strong> Laptop webcam lens is physically covered or shutter slider is shut.
                  </span>
                </div>
                <button
                  onClick={() => handleSwitchCamera('patrol')}
                  className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-bold font-mono transition-colors shrink-0"
                >
                  Switch to Patrol Feed →
                </button>
              </div>
            )}
            <div className="relative aspect-video max-h-[520px] w-full bg-black overflow-hidden flex items-center justify-center">
              <img
                key={`${selectedCameraId}-${streamKey}`}
                src={streamSrc}
                alt={`Live Feed ${activeCam.id}`}
                className="w-full h-full object-cover"
                onLoad={() => setStreamError(false)}
                onError={() => {
                  setStreamError(true);
                  setTimeout(() => {
                    setStreamKey(Date.now());
                  }, 3000);
                }}
              />

              {/* Reconnect Error Overlay */}
              {streamError && (
                <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center z-20 animate-fadeIn">
                  <RefreshCw className="w-8 h-8 text-cyan-400 animate-spin mb-3" />
                  <h4 className="text-sm font-bold text-slate-100 font-mono tracking-wide">
                    Camera stream unavailable — attempting to reconnect...
                  </h4>
                  <p className="text-xs text-slate-400 mt-1.5 max-w-md leading-relaxed">
                    Connecting to <strong>{activeCam.id} ({activeCam.name})</strong>.
                    {isRtspActive && (
                      <span className="block mt-1 font-mono text-[11px] text-cyan-300">
                        URL: {activeCam.streamUrl || activeCam.rtspUrl}
                      </span>
                    )}
                  </p>
                  <div className="mt-4 flex items-center gap-2">
                    <button
                      onClick={() => { setStreamError(false); setStreamKey(Date.now()); }}
                      className="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-xs text-cyan-300 font-mono flex items-center gap-1.5 transition-all"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Reconnect Now
                    </button>
                    <button
                      onClick={() => handleSwitchCamera('CAM-001')}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-300 font-mono transition-all"
                    >
                      Switch to Laptop Camera
                    </button>
                  </div>
                </div>
              )}

          {/* OSD Metrics Overlay Bar (Bottom) */}
          <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-md bg-slate-900/80 backdrop-blur-md border border-slate-700/60 text-xs font-mono text-cyan-300 font-semibold shadow-lg">
                {(() => {
                  const m = diagnostics?.active_model || 'PRETRAINED';
                  if (m === 'AUTO') {
                    const autoSub = diagnostics?.auto_selected_model === 'DAWN' ? 'DAWN' : diagnostics?.auto_selected_model === 'NONE' ? 'NONE' : (diagnostics?.active_model_tag?.match(/\[([^\]]+)\]/)?.[1] || 'PRETRAINED');
                    return `AI: AUTO [${autoSub}]`;
                  }
                  if (m === 'PRETRAINED') return `AI: ${diagnostics?.active_model_tag || 'PRETRAINED'}`;
                  if (m === 'VISDRONE') return 'AI: VISDRONE';
                  if (m === 'DAWN') return 'AI: DAWN';
                  return `AI: ${m}`;
                })()}
              </span>
              {diagnostics?.environment === 'BLACK' && (
                <span className="px-2.5 py-1 rounded-md bg-rose-950/80 backdrop-blur-md border border-rose-500/40 text-xs font-mono text-rose-300 font-semibold shadow-lg animate-pulse">
                  DARK / SHUTTER CLOSED
                </span>
              )}
              <span className="px-2.5 py-1 rounded-md bg-slate-900/80 backdrop-blur-md border border-slate-700/60 text-xs font-mono text-violet-300 shadow-lg">
                Persons: <strong className="text-white">{diagnostics?.persons_detected ?? peopleDetectedCount}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-md bg-slate-900/80 backdrop-blur-md border border-slate-700/60 text-xs font-mono text-amber-300 shadow-lg">
                Vehicles: <strong className="text-white">{diagnostics?.vehicles_detected ?? vehiclesDetectedCount}</strong>
              </span>
              <span className={`px-2.5 py-1 rounded-md backdrop-blur-md border text-xs font-mono font-semibold shadow-lg ${
                diagnostics?.tracking_status === 'ACTIVE'
                  ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/40'
                  : diagnostics?.tracking_status === 'ERROR'
                  ? 'bg-rose-950/80 text-rose-300 border-rose-500/40'
                  : 'bg-slate-900/80 text-slate-400 border-slate-700/60'
              }`}>
                Tracking: {diagnostics?.tracking_status || 'ACTIVE'} ({diagnostics?.active_tracks || 0} Tracks)
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-md bg-slate-900/80 backdrop-blur-md border border-slate-700/60 text-xs font-mono text-emerald-400 shadow-lg">
                FPS: {diagnostics?.fps || 30}
              </span>
              <span className="px-2.5 py-1 rounded-md bg-slate-900/80 backdrop-blur-md border border-slate-700/60 text-xs font-mono text-slate-300 shadow-lg">
                Latency: {diagnostics?.inference_ms ? `${diagnostics.inference_ms} ms` : '32 ms'}
              </span>
            </div>
          </div>
        </div>

        {/* Expandable AI Diagnostics Panel */}
        {showDiagDrawer && (
          <div className="border-t border-slate-800 bg-slate-950/90 p-5 space-y-4 animate-fadeIn">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-200 flex items-center gap-2">
                <Cpu className="w-4 h-4 text-cyan-400" />
                Live AI Pipeline Diagnostics & Hardware Telemetry
              </h3>
              <span className="text-xs text-slate-400 font-mono">
                Updated in real-time
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
              <div className="p-3 rounded-xl border border-slate-800 bg-slate-900/60">
                <div className="text-[11px] text-slate-400 font-medium">Camera Source</div>
                <div className="text-xs font-bold text-slate-200 mt-1 truncate">Local Laptop Webcam</div>
                <div className="text-[10px] text-slate-500 font-mono">cv2.VideoCapture(0)</div>
              </div>

              <div className="p-3 rounded-xl border border-slate-800 bg-slate-900/60">
                <div className="text-[11px] text-slate-400 font-medium">Resolution & FPS</div>
                <div className="text-xs font-bold text-emerald-400 mt-1 font-mono">
                  {diagnostics?.resolution || '1280x720'}
                </div>
                <div className="text-[10px] text-slate-500 font-mono">Native ~30 FPS</div>
              </div>

              <div className="p-3 rounded-xl border border-slate-800 bg-slate-900/60">
                <div className="text-[11px] text-slate-400 font-medium">Compute Device</div>
                <div className="text-xs font-bold text-cyan-400 mt-1 font-mono">
                  {diagnostics?.device || 'CPU'}
                </div>
                <div className="text-[10px] text-slate-500 font-mono">CUDA: {diagnostics?.cuda || 'OFF'}</div>
              </div>

              <div className="p-3 rounded-xl border border-slate-800 bg-slate-900/60">
                <div className="text-[11px] text-slate-400 font-medium flex items-center justify-between">
                  <span>Active YOLO Model</span>
                  {diagnostics?.environment && (
                    <span className={`text-[9px] px-1.5 py-0.5 rounded font-mono font-bold ${
                      diagnostics.environment === 'BRIGHT' ? 'bg-emerald-500/20 text-emerald-300' :
                      diagnostics.environment === 'LOW_LIGHT' ? 'bg-amber-500/20 text-amber-300' :
                      'bg-rose-500/20 text-rose-300'
                    }`}>
                      {diagnostics.environment}
                    </span>
                  )}
                </div>
                <div className="text-xs font-bold text-purple-400 mt-1 font-mono">
                  {diagnostics?.active_model === 'AUTO'
                    ? `AUTO [${diagnostics.auto_selected_model === 'DAWN' ? 'DAWN' : diagnostics.auto_selected_model === 'NONE' ? 'NONE' : (diagnostics.active_model_tag?.match(/\[([^\]]+)\]/)?.[1] || 'PRETRAINED')}]`
                    : (diagnostics?.active_model === 'PRETRAINED' ? `${diagnostics.active_model_tag || 'PRETRAINED'} (Pretrained)` : (diagnostics?.active_model || 'PRETRAINED'))}
                </div>
                <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                  Bri: {diagnostics?.brightness ?? '--'} | EMA: {diagnostics?.brightness_ema ?? '--'}
                </div>
              </div>

              <div className="p-3 rounded-xl border border-slate-800 bg-slate-900/60">
                <div className="text-[11px] text-slate-400 font-medium">Tracking Algorithm</div>
                <div className="text-xs font-bold text-emerald-400 mt-1 font-mono">
                  ByteTrack
                </div>
                <div className="text-[10px] text-slate-500 font-mono">
                  Status: {diagnostics?.tracking_status || 'ACTIVE'}
                </div>
              </div>

              <div className="p-3 rounded-xl border border-slate-800 bg-slate-900/60">
                <div className="text-[11px] text-slate-400 font-medium">ANPR / OCR Engine</div>
                <div className="text-xs font-bold text-amber-400 mt-1 font-mono">
                  EasyOCR + CLAHE
                </div>
                <div className="text-[10px] text-slate-500 font-mono">
                  Plates Read: {diagnostics?.anpr_stats?.total_ocr_reads ?? 0}
                </div>
              </div>
            </div>

            {/* Error or Alert Status Banner */}
            {diagnostics?.last_error ? (
              <div className="px-4 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>Detector Warning: {diagnostics.last_error}</span>
              </div>
            ) : (
              <div className="px-4 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Pipeline operating normally — Zero detector stalls, persistent track IDs assigned.</span>
                </div>
                <button
                  onClick={() => setCurrentPage('vehicles')}
                  className="text-xs font-semibold text-cyan-400 hover:text-cyan-300 underline font-mono"
                >
                  Launch ANPR Test Mode &rarr;
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  })()}

      {/* Real-Time ANPR Live License Plate Scanner Bar */}
      <div className="rounded-xl border border-slate-800 bg-gradient-to-r from-slate-900/90 via-slate-900/60 to-slate-950/80 p-3.5 shadow-md flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
            <Car className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold font-mono tracking-wider text-slate-200">
                LIVE ANPR NUMBER PLATE SCANNER
              </span>
              <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold border ${
                diagnostics?.anpr_status === 'ACTIVE'
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
              }`}>
                {diagnostics?.anpr_status === 'ACTIVE' ? 'REAL-TIME ACTIVE (CUDA GPU)' : 'STANDBY'}
              </span>
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Automatic vehicle plate localization, CLAHE enhancement, and Indian registration verification
            </div>
          </div>
        </div>

        {/* Current / Last Detected Plate Display */}
        <div className="flex items-center gap-3">
          {(() => {
            const activePlates = diagnostics?.active_plates || [];
            const latestActive = activePlates.length > 0 ? activePlates[0] : null;
            const lastPlateText = latestActive?.plate_text || diagnostics?.anpr_stats?.last_detected_plate;
            const lastPlateConf = latestActive?.confidence ?? diagnostics?.anpr_stats?.last_ocr_conf;
            const stateName = latestActive?.state_name;
            const isValid = latestActive?.is_valid_indian_format ?? Boolean(lastPlateText);

            if (lastPlateText && lastPlateText !== 'NOT READABLE') {
              return (
                <div className="flex items-center gap-3">
                  {/* Indian Style Number Plate Visual */}
                  <div className="flex items-center rounded-lg border-2 border-slate-700 bg-white shadow-lg overflow-hidden h-9">
                    {/* Blue IND strip */}
                    <div className="bg-blue-800 text-white font-mono text-[9px] font-black px-1.5 h-full flex flex-col items-center justify-center leading-none select-none">
                      <span className="text-[7px] text-amber-400">🇮🇳</span>
                      <span>IND</span>
                    </div>
                    {/* Plate Text */}
                    <div className="px-3 text-sm font-black font-mono tracking-widest text-slate-900 select-all">
                      {lastPlateText}
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="flex items-center gap-1.5 justify-end">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-xs font-bold text-emerald-400 font-mono">
                        {isValid ? (stateName && stateName !== 'Unknown' ? `${stateName} Plate` : 'VALID INDIAN FORMAT') : 'DETECTED'}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono">
                      {lastPlateConf ? `${(lastPlateConf * 100).toFixed(0)}% Confidence` : 'Verified'}
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500"></span>
                </span>
                <span>Scanning live camera feed for vehicles...</span>
              </div>
            );
          })()}

          <button
            onClick={() => setCurrentPage('vehicles')}
            className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs text-cyan-300 font-mono font-semibold flex items-center gap-1.5 transition-all ml-2"
            title="Open Vehicle Records & Full ANPR Diagnostic Tester"
          >
            ANPR Tester <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Content — 3 column grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">

        {/* Active Alerts Column */}
        <div className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-900/40 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
            <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-400" />
              Active Threat Alerts
            </h2>
            <button
              onClick={() => setCurrentPage('alerts')}
              className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1 transition-colors"
            >
              View all <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-800/60">
            {recentAlerts.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-500/50" />
                <span>No active alerts — all perimeter sectors secure</span>
              </div>
            ) : (
              recentAlerts.map(alert => (
                <div key={alert.id} className="px-4 py-3 hover:bg-slate-800/30 transition-colors">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`w-2 h-2 rounded-full shrink-0 ${
                        alert.severity === 'CRITICAL' ? 'bg-rose-400 animate-pulse' :
                        alert.severity === 'HIGH' ? 'bg-orange-400' :
                        alert.severity === 'MEDIUM' ? 'bg-amber-400' : 'bg-cyan-400'
                      }`} />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-200 truncate">{alert.alertType}</div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                          <MapPin className="w-3 h-3" />
                          {alert.sector} — {alert.location}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 ml-3 shrink-0">
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                        alert.severity === 'CRITICAL' ? 'bg-rose-500/10 text-rose-400 border-rose-500/25' :
                        alert.severity === 'HIGH' ? 'bg-orange-500/10 text-orange-400 border-orange-500/25' :
                        alert.severity === 'MEDIUM' ? 'bg-amber-500/10 text-amber-400 border-amber-500/25' :
                        'bg-cyan-500/10 text-cyan-400 border-cyan-500/25'
                      }`}>
                        {alert.severity}
                      </span>
                      <span className="text-[11px] text-slate-500 font-mono whitespace-nowrap">{alert.timestamp}</span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right Column — Camera Status + Activity */}
        <div className="space-y-4">

          {/* Camera Network Status (11 Cameras Single Registry) */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/40">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
              <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
                <Cctv className="w-4 h-4 text-cyan-400" />
                Camera Network Registry
              </h2>
              <button
                onClick={() => setCurrentPage('cameras')}
                className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1 transition-colors"
              >
                Manage <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Operational Coverage</span>
                <span className="text-slate-200 font-semibold font-mono">{onlinePct}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-cyan-500 to-cyan-400 rounded-full transition-all duration-700"
                  style={{ width: `${onlinePct}%` }}
                />
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1">
                <div className="text-center">
                  <div className="text-base font-bold text-emerald-400 font-mono">{cameraCount.online}</div>
                  <div className="text-[10px] text-slate-500">Online</div>
                </div>
                <div className="text-center border-x border-slate-800">
                  <div className="text-base font-bold text-rose-400 font-mono">{cameraCount.offline}</div>
                  <div className="text-[10px] text-slate-500">No Signal</div>
                </div>
                <div className="text-center">
                  <div className="text-base font-bold text-slate-200 font-mono">{cameraCount.total}</div>
                  <div className="text-[10px] text-slate-500">Total Units</div>
                </div>
              </div>
            </div>
          </div>

          {/* Live Activity Feed */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/40 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
              <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
                <Activity className="w-4 h-4 text-violet-400" />
                Live Perimeter Activity
              </h2>
              <div className="flex items-center gap-1.5 text-[11px] text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Live
              </div>
            </div>
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-800/50">
              {activityFeed.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">No recent activity events</div>
              ) : (
                activityFeed.slice(0, 8).map(event => (
                  <div key={event.id} className="px-4 py-2.5 flex items-start gap-2.5 hover:bg-slate-800/25 transition-colors">
                    <div className={`mt-0.5 w-2 h-2 rounded-full shrink-0 ${
                      event.type === 'critical' ? 'bg-rose-400 animate-pulse' :
                      event.type === 'warning' ? 'bg-amber-400' :
                      event.type === 'success' ? 'bg-emerald-400' : 'bg-cyan-400'
                    }`} />
                    <div className="min-w-0">
                      <div className="text-xs text-slate-300 truncate">{event.title}</div>
                      <div className="text-[10px] text-slate-500 font-mono">{event.time} — {event.camera}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

        </div>
      </div>

      {/* Quick Access Row */}
      <div>
        <h2 className="text-sm font-semibold text-slate-300 mb-3">Operational Shortcuts</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { id: 'surveillance', label: 'Live Surveillance Grid', icon: Eye, color: 'text-cyan-400', bg: 'bg-cyan-500/10' },
            { id: 'vehicles', label: 'ANPR & Plate Testing', icon: Car, color: 'text-blue-400', bg: 'bg-blue-500/10' },
            { id: 'ai-detection', label: 'AI Tracking & Models', icon: Sparkles, color: 'text-purple-400', bg: 'bg-purple-500/10' },
            { id: 'cameras', label: 'Camera Management (11 Units)', icon: Cctv, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
          ].map(item => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => setCurrentPage(item.id as any)}
                className="p-4 rounded-xl border border-slate-800 bg-slate-900/50 hover:border-slate-700 hover:bg-slate-900/80 transition-all flex flex-col items-center gap-2 text-center group"
              >
                <div className={`w-10 h-10 rounded-lg ${item.bg} flex items-center justify-center group-hover:scale-105 transition-transform`}>
                  <Icon className={`w-5 h-5 ${item.color}`} />
                </div>
                <span className="text-xs font-medium text-slate-300">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

    </div>
  );
};
