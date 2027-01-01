import { api } from '../../api/apiClient';
import React, { useState } from 'react';
import { Camera, BoundingBox } from '../../types/camera';
import { PTZControls } from './PTZControls';
import {
  Power,
  RefreshCw,
  Maximize2,
  Camera as CameraIcon,
  Volume2,
  VolumeX,
  Sliders,
  Eye,
  EyeOff,
  Pin,
  AlertTriangle,
  Move,
  Users,
  Car,
  Crosshair,
  ShieldAlert,
  ArrowUpRight,
  ArrowDown,
  ArrowRight,
  FlipHorizontal
} from 'lucide-react';

interface CameraFeedCardProps {
  camera: Camera;
  onFullscreen?: (camera: Camera) => void;
  onSelect?: (camera: Camera) => void;
  onTogglePin?: (id: string) => void;
  isCompact?: boolean;
}

export const CameraFeedCard: React.FC<CameraFeedCardProps> = ({
  camera,
  onFullscreen,
  onSelect,
  onTogglePin,
  isCompact = false,
}) => {
  const [showAIOverlays, setShowAIOverlays] = useState(true);
  const [showPTZ, setShowPTZ] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(1.0);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [isMuted, setIsMuted] = useState(true);
  const [isSnapshotting, setIsSnapshotting] = useState(false);
  const [snapshotMessage, setSnapshotMessage] = useState<string | null>(null);
  const [isFlipped, setIsFlipped] = useState(true);
  const [streamKey, setStreamKey] = useState(Date.now());
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isPausedByUser, setIsPausedByUser] = useState(false);

  const handleRefreshStream = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsRefreshing(true);
    try {
      await fetch(`/api/cameras/${encodeURIComponent(camera.id)}/reconnect`, { method: 'POST' });
    } catch {
      // ignore
    }
    setStreamKey(Date.now());
    setTimeout(() => setIsRefreshing(false), 800);
  };

  const handleToggleConnect = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isPausedByUser || camera.status !== 'ONLINE') {
      try {
        await fetch(`/api/cameras/${encodeURIComponent(camera.id)}/reconnect`, { method: 'POST' });
        setIsPausedByUser(false);
      } catch {
        // ignore
      }
      setStreamKey(Date.now());
    } else {
      try {
        await fetch(`/api/cameras/${encodeURIComponent(camera.id)}/disconnect`, { method: 'POST' });
        setIsPausedByUser(true);
      } catch {
        // ignore
      }
      setStreamKey(Date.now());
    }
  };

  const handleToggleFlip = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const res = await fetch('/api/camera/flip', { method: 'POST' });
      const d = await res.json();
      setIsFlipped(d.flip_horizontal);
    } catch {
      setIsFlipped(prev => !prev);
    }
  };

  const handleSnapshot = async (e: React.MouseEvent) => {
    e.stopPropagation(); setIsSnapshotting(true);
    try {
      const result = await api.post<{ snapshot_url: string }>(`/cameras/${encodeURIComponent(camera.id)}/snapshot`, {});
      setSnapshotMessage(`Snapshot saved: ${result.snapshot_url}`);
    } catch (err) { setSnapshotMessage(err instanceof Error ? err.message : 'Snapshot failed'); }
    finally { setIsSnapshotting(false); }
  };

  const handlePanTilt = (direction: string) => {
    setPanOffset(prev => {
      switch (direction) {
        case 'UP':    return { ...prev, y: Math.max(-20, prev.y - 5) };
        case 'DOWN':  return { ...prev, y: Math.min(20, prev.y + 5) };
        case 'LEFT':  return { ...prev, x: Math.max(-20, prev.x - 5) };
        case 'RIGHT': return { ...prev, x: Math.min(20, prev.x + 5) };
        default:      return prev;
      }
    });
  };

  const handleZoom = (delta: number) => {
    setZoomLevel(prev => Math.min(4.0, Math.max(1.0, +(prev + delta).toFixed(1))));
  };

  const hasStreamUrl = Boolean(camera.streamUrl || camera.rtspUrl);
  const isOffline   = (camera.status === 'OFFLINE' || camera.status === 'DISCONNECTED') && !hasStreamUrl && camera.id !== 'CAM-001';
  const isCritical  = camera.threatLevel === 'CRITICAL';
  const isDegraded  = camera.status === 'DEGRADED' || camera.status === 'SUSPECTED DAMAGE';

  const cardBorderStyle = isCritical
    ? { border: '1px solid rgba(239,68,68,0.45)' }
    : camera.isPinned
    ? { border: '1px solid rgba(6,182,212,0.30)' }
    : { border: '1px solid var(--glass-border)' };

  return (
    <div
      className={`group relative rounded-xl overflow-hidden flex flex-col transition-all duration-200 ${
        isCritical ? 'threat-ring' : ''
      }`}
      style={{
        background: 'var(--glass-l2-bg)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        boxShadow: 'var(--shadow-card)',
        ...cardBorderStyle,
      }}
      onMouseEnter={e => {
        if (!isCritical && !camera.isPinned) {
          (e.currentTarget as HTMLElement).style.borderColor = 'var(--glass-border-mid)';
        }
      }}
      onMouseLeave={e => {
        if (!isCritical && !camera.isPinned) {
          (e.currentTarget as HTMLElement).style.borderColor = 'var(--glass-border)';
        }
      }}
    >
      {/* Card Header */}
      <div
        className="px-3 py-2 flex items-center justify-between border-b shrink-0"
        style={{ background: 'rgba(0,0,0,0.22)', borderColor: 'var(--glass-border)' }}
      >
        <div className="flex items-center gap-2">
          {/* Camera ID */}
          <span className="text-xs font-mono font-bold text-slate-200">{camera.id}</span>

          {/* Pin toggle */}
          {onTogglePin && (
            <button
              onClick={e => { e.stopPropagation(); onTogglePin(camera.id); }}
              className="p-0.5 rounded transition-colors"
              style={{ color: camera.isPinned ? '#67e8f9' : '#475569' }}
              title={camera.isPinned ? 'Unpin Camera' : 'Pin Camera'}
            >
              <Pin className="w-3 h-3" />
            </button>
          )}

          {/* Flip toggle for CAM-001 */}
          {camera.id === 'CAM-001' && (
            <button
              onClick={handleToggleFlip}
              className="p-0.5 rounded transition-colors"
              style={{ color: isFlipped ? '#67e8f9' : '#475569' }}
              title="Toggle Mirror Flip"
            >
              <FlipHorizontal className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Refresh Stream Button */}
          <button
            onClick={handleRefreshStream}
            disabled={isRefreshing}
            className="p-0.5 rounded text-slate-400 hover:text-cyan-300 transition-colors"
            title="Refresh Stream Feed"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-cyan-400' : ''}`} />
          </button>

          {/* Connect / Disconnect button for RTSP / remote cameras */}
          {camera.id !== 'CAM-001' && (camera.streamUrl || camera.rtspUrl || camera.id === 'CAM 11') && (
            <button
              onClick={handleToggleConnect}
              className={`p-0.5 rounded transition-colors ${
                isPausedByUser ? 'text-emerald-400 hover:text-emerald-300' : 'text-slate-400 hover:text-red-400'
              }`}
              title={isPausedByUser ? 'Connect Stream' : 'Disconnect Stream'}
            >
              <Power className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Status badge */}
        <div className="flex items-center gap-2">
          {isCritical && (
            <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold"
                  style={{ background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.40)', color: '#f87171' }}>
              BREACH
            </span>
          )}
          <div className="flex items-center gap-1.5">
            <span className={`w-1.5 h-1.5 rounded-full ${
              camera.status === 'ONLINE'   ? 'bg-emerald-400 indicator-pulse' :
              camera.status === 'BLOCKED'  ? 'bg-amber-400 indicator-pulse' :
              camera.status === 'DEGRADED' ? 'bg-amber-500' : 'bg-red-500 indicator-pulse'
            }`} />
            <span className={`text-[10px] font-mono font-semibold ${
              camera.status === 'ONLINE'   ? 'text-emerald-400' :
              camera.status === 'BLOCKED'  ? 'text-amber-400' :
              camera.status === 'DEGRADED' ? 'text-amber-500' : 'text-red-400'
            }`}>
              {camera.status}
            </span>
          </div>
        </div>
      </div>

      {/* Video Area — takes ~85–90% of card height */}
      <div
        className="relative bg-black aspect-video overflow-hidden cursor-crosshair select-none flex items-center justify-center flex-1"
        onClick={() => onSelect?.(camera)}
      >
        {/* Snapshot flash */}
        {isSnapshotting && (
          <div className="absolute inset-0 bg-white z-40 animate-out fade-out duration-200" />
        )}

        {/* Snapshot badge */}
        {snapshotMessage && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-40 cam-badge text-cyan-300 text-[10px] font-mono px-3 py-1 rounded-md animate-in fade-in">
            {snapshotMessage}
          </div>
        )}

        {!isOffline ? (
          <div
            className="absolute inset-0 w-full h-full transition-transform duration-150"
            style={{ transform: `scale(${zoomLevel}) translate(${panOffset.x}%, ${panOffset.y}%)` }}
          >
            {/* Live MJPEG stream - CAM-001 is Local Laptop Camera */}
            {camera.id === 'CAM-001' && (
              <img
                key={streamKey} src={`/api/camera/video_feed?t=${streamKey}`}
                alt="Live MJPEG"
                className="absolute inset-0 w-full h-full object-contain"
                style={{ transform: isFlipped ? 'scaleX(-1)' : 'none' }}
                onError={e => {
                  const t = e.target as HTMLImageElement;
                  t.style.opacity = '0.3';
                  setTimeout(() => { t.src = `/api/camera/video_feed?t=${Date.now()}`; t.style.opacity = '1'; }, 2000);
                }}
              />
            )}
            {/* Remote RTSP or External Stream via Backend Stream Manager */}
            {camera.id !== 'CAM-001' && camera.status === 'ONLINE' && (
              <img
                key={streamKey} src={`/api/cameras/${encodeURIComponent(camera.id)}/stream?t=${streamKey}`}
                alt={camera.name}
                className="absolute inset-0 w-full h-full object-contain"
                onError={e => {
                  const t = e.target as HTMLImageElement;
                  t.style.opacity = '0.3';
                  setTimeout(() => { t.src = `/api/cameras/${encodeURIComponent(camera.id)}/stream?t=${Date.now()}`; t.style.opacity = '1'; }, 3000);
                }}
              />
            )}
            {/* Terrain wireframe */}
            <svg className="w-full h-full opacity-25 pointer-events-none" xmlns="http://www.w3.org/2000/svg">
              <line x1="0" y1="55%" x2="100%" y2="55%" stroke="#06b6d4" strokeWidth="0.8" strokeDasharray="4 4" />
              <line x1="10%" y1="100%" x2="40%" y2="55%" stroke="#243241" strokeWidth="0.8" />
              <line x1="30%" y1="100%" x2="48%" y2="55%" stroke="#243241" strokeWidth="0.8" />
              <line x1="50%" y1="100%" x2="50%" y2="55%" stroke="#243241" strokeWidth="0.8" />
              <line x1="70%" y1="100%" x2="52%" y2="55%" stroke="#243241" strokeWidth="0.8" />
              <line x1="90%" y1="100%" x2="60%" y2="55%" stroke="#243241" strokeWidth="0.8" />
              <polygon points="120,80 130,130 110,130" fill="#070B12" stroke="#162232" strokeWidth="1" />
              <rect x="112" y="70" width="16" height="12" fill="#070B12" stroke="#06b6d4" strokeWidth="0.5" opacity="0.3" />
            </svg>

            {/* Virtual Border Line */}
            {camera.hasVirtualBorder && (
              <div
                className="absolute left-0 right-0 pointer-events-none flex items-center justify-between px-4 z-10"
                style={{ top: `${camera.virtualBorderY || 55}%` }}
              >
                <div className="h-0.5 w-full border-t border-dashed"
                     style={{ borderColor: 'rgba(239,68,68,0.70)' }} />
                <div className="absolute right-4 -top-3 font-mono text-[9px] px-2 py-0.5 rounded"
                     style={{ background: 'rgba(120,0,0,0.75)', border: '1px solid rgba(239,68,68,0.50)', color: '#f87171' }}>
                  ◈ VIRTUAL BORDER · RESTRICTED
                </div>
              </div>
            )}

            {/* AI Bounding Boxes */}
            {showAIOverlays && (camera.detections || []).map(det => {
              const isDetThreat   = det.type === 'threat';
              const isDetVehicle  = det.type === 'vehicle';
              const isDetPerson   = det.type === 'person';
              const boxBorder = isDetThreat   ? 'border-red-500 bg-red-950/15'
                              : isDetVehicle  ? 'border-blue-500 bg-blue-950/15'
                              : isDetPerson   ? 'border-cyan-400 bg-cyan-950/15'
                              :                 'border-amber-400 bg-amber-950/15';
              const tagBg = isDetThreat   ? 'bg-red-950/90 text-red-300 border-red-500'
                           : isDetVehicle  ? 'bg-blue-950/90 text-blue-300 border-blue-500'
                           : isDetPerson   ? 'bg-cyan-950/90 text-cyan-200 border-cyan-400'
                           :                 'bg-amber-950/90 text-amber-200 border-amber-400';
              return (
                <div
                  key={det.id}
                  className={`absolute transition-all duration-300 pointer-events-none border rounded-sm ${boxBorder}`}
                  style={{ left:`${det.x}%`, top:`${det.y}%`, width:`${det.width}%`, height:`${det.height}%` }}
                >
                  <div className="absolute -top-1 -left-1 w-2 h-2 border-t-2 border-l-2 border-inherit" />
                  <div className="absolute -top-1 -right-1 w-2 h-2 border-t-2 border-r-2 border-inherit" />
                  <div className="absolute -bottom-1 -left-1 w-2 h-2 border-b-2 border-l-2 border-inherit" />
                  <div className="absolute -bottom-1 -right-1 w-2 h-2 border-b-2 border-r-2 border-inherit" />
                  <div className={`absolute -top-6 left-0 px-1.5 py-0.5 border rounded text-[9px] font-mono whitespace-nowrap flex items-center gap-1.5 ${tagBg}`}>
                    <span className="font-bold">{det.label}</span>
                    <span>ID:{det.trackingId}</span>
                    <span className="opacity-70">{det.confidence}%</span>
                    {det.speed && <span>({det.speed})</span>}
                  </div>
                  {det.isCrossingBorder && (
                    <div className="absolute -bottom-6 left-0 bg-red-600 text-white font-mono text-[8px] font-bold px-1.5 py-0.5 rounded animate-bounce">
                      ⚡ TRIPWIRE BREACH
                    </div>
                  )}
                </div>
              );
            })}

            {/* Crosshair center */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-30">
              <div className="relative w-10 h-10">
                <div className="absolute top-1/2 left-0 w-3 h-px bg-cyan-400" />
                <div className="absolute top-1/2 right-0 w-3 h-px bg-cyan-400" />
                <div className="absolute top-0 left-1/2 w-px h-3 bg-cyan-400" />
                <div className="absolute bottom-0 left-1/2 w-px h-3 bg-cyan-400" />
                <div className="w-full h-full border border-cyan-400/30 rounded-full" />
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center p-6 space-y-2 select-none">
            <AlertTriangle className="w-10 h-10 text-red-500 mx-auto animate-pulse" />
            <div className="text-xs font-mono font-bold text-red-400 uppercase tracking-wider">
              {camera.status} — NO CARRIER SIGNAL
            </div>
            <div className="text-[11px] font-mono text-slate-500">
              RTSP STREAM UNREACHABLE · PACKET LOSS 100%
            </div>
            <div className="text-[10px] font-mono text-slate-600">
              LAST HEARTBEAT: {camera.lastSeen}
            </div>
          </div>
        )}

        {/* TOP-LEFT: LIVE + Camera ID + Metadata badge */}
        <div className="absolute top-2 left-2 pointer-events-none z-20">
          <div className="cam-badge rounded-md px-2 py-1 flex items-center gap-2 font-mono text-[10px]">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500 indicator-pulse" />
            <span className="text-red-400 font-bold">LIVE</span>
            <span className="text-slate-400">{camera.id}</span>
            <span className="text-slate-600">|</span>
            <span className="text-slate-300">{camera.resolution}</span>
            <span className="text-slate-600">|</span>
            <span className="text-emerald-400">{camera.fps} FPS</span>
          </div>
        </div>

        {/* BOTTOM-LEFT: Location badge */}
        <div className="absolute bottom-2 left-2 pointer-events-none z-20">
          <div className="cam-badge rounded-md px-2 py-1 font-mono text-[10px]">
            <div className="text-slate-300">{camera.location}</div>
            <div className="text-[9px] text-slate-500">
              {camera.latitude.toFixed(4)}° N, {camera.longitude.toFixed(4)}° E
            </div>
          </div>
        </div>

        {/* TOP-RIGHT: Hover controls */}
        <div className="absolute top-2 right-2 flex items-center gap-1 z-30 opacity-0 group-hover:opacity-100 transition-opacity">
          <div className="cam-badge rounded-md flex items-center gap-0.5 p-1">
            <button
              onClick={e => { e.stopPropagation(); setShowAIOverlays(!showAIOverlays); }}
              className="p-1 rounded transition-colors"
              style={{ color: showAIOverlays ? '#67e8f9' : '#64748b' }}
              title={showAIOverlays ? 'Hide AI Overlays' : 'Show AI Overlays'}
            >
              {showAIOverlays ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            </button>
            <button
              onClick={e => { e.stopPropagation(); setShowPTZ(!showPTZ); }}
              className="p-1 rounded transition-colors"
              style={{ color: showPTZ ? '#67e8f9' : '#94a3b8' }}
              title="PTZ Controls"
            >
              <Move className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleSnapshot}
              className="p-1 rounded text-slate-400 hover:text-slate-200 transition-colors"
              title="Snapshot"
            >
              <CameraIcon className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={e => { e.stopPropagation(); setIsMuted(!isMuted); }}
              className="p-1 rounded text-slate-400 hover:text-slate-200 transition-colors"
              title={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5 text-cyan-400" />}
            </button>
            <button
              onClick={e => { e.stopPropagation(); onFullscreen?.(camera); }}
              className="p-1 rounded text-slate-400 hover:text-slate-200 transition-colors"
              title="Fullscreen"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* PTZ Controls */}
        {showPTZ && (
          <div className="absolute bottom-3 right-3 z-30 w-64 animate-in fade-in zoom-in-95" onClick={e => e.stopPropagation()}>
            <PTZControls
              zoomLevel={zoomLevel}
              onPanTilt={handlePanTilt}
              onZoom={handleZoom}
              onReset={() => { setZoomLevel(1.0); setPanOffset({ x: 0, y: 0 }); }}
            />
          </div>
        )}
      </div>

      {/* Footer Telemetry Bar */}
      <div
        className="px-3 py-2 border-t flex items-center justify-between text-xs font-mono shrink-0"
        style={{ background: 'rgba(0,0,0,0.28)', borderColor: 'var(--glass-border)' }}
      >
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 text-cyan-400/90" title="People Detected">
            <Users className="w-3.5 h-3.5" />
            <span className="font-semibold">{camera.detectedPeople}</span>
          </div>
          <div className="flex items-center gap-1 text-blue-400/90" title="Vehicles Detected">
            <Car className="w-3.5 h-3.5" />
            <span className="font-semibold">{camera.detectedVehicles}</span>
          </div>
          <div className="text-[10px] text-slate-500 hidden sm:block">
            SIG: <span className={camera.signalQuality > 70 ? 'text-emerald-400' : 'text-amber-400'}>
              {camera.signalQuality}%
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className="text-[10px] px-1.5 py-0.5 rounded font-mono"
            style={
              camera.aiProcessing
                ? { background: 'rgba(6,182,212,0.10)', border: '1px solid rgba(6,182,212,0.25)', color: '#67e8f9' }
                : { background: 'rgba(255,255,255,0.05)', border: '1px solid var(--glass-border)', color: '#64748b' }
            }
          >
            {camera.aiProcessing ? 'AI ON' : 'AI STANDBY'}
          </span>
          <button
            onClick={() => onSelect?.(camera)}
            className="text-[10px] font-mono text-slate-500 hover:text-cyan-300 transition-colors"
          >
            DETAILS →
          </button>
        </div>
      </div>
    </div>
  );
};
