import { api } from '../../api/apiClient';
import React, { useState } from 'react';
import { Camera } from '../../types/camera';
import { PTZControls } from './PTZControls';
import { SignalMeter } from '../common/SignalMeter';
import { 
  X, 
  Camera as CameraIcon, 
  Sliders, 
  Volume2, 
  VolumeX, 
  Eye, 
  EyeOff, 
  ShieldAlert, 
  Activity, 
  Maximize, 
  Layers, 
  Info,
  Radio,
  Clock,
  Crosshair,
  FlipHorizontal,
  RefreshCw,
  Power,
  Edit2,
  Check
} from 'lucide-react';

interface FullscreenFeedModalProps {
  camera: Camera | null;
  onClose: () => void;
}

export const FullscreenFeedModal: React.FC<FullscreenFeedModalProps> = ({ camera, onClose }) => {
  const [showAIOverlays, setShowAIOverlays] = useState(true);
  const [zoomLevel, setZoomLevel] = useState(1.0);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [isMuted, setIsMuted] = useState(true);
  const [activeFilter, setActiveFilter] = useState<'normal' | 'night' | 'thermal' | 'dehaze'>('normal');
  const [isFlipped, setIsFlipped] = useState(true);

  // Live Stream Controls State
  const [streamKey, setStreamKey] = useState(Date.now());
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [isPausedByUser, setIsPausedByUser] = useState(false);
  const [isEditingUrl, setIsEditingUrl] = useState(false);
  const [streamUrlInput, setStreamUrlInput] = useState(
    camera ? (camera.streamUrl || camera.rtspUrl || '') : ''
  );
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  if (!camera) return null;

  const handleToggleFlip = async () => {
    try {
      const res = await fetch('/api/camera/flip', { method: 'POST' });
      const d = await res.json();
      setIsFlipped(d.flip_horizontal);
    } catch {
      setIsFlipped(prev => !prev);
    }
  };

  const handleRefreshStream = async () => {
    setIsRefreshing(true);
    setStatusNotice('Refreshing live stream feed...');
    try {
      await fetch(`/api/cameras/${encodeURIComponent(camera.id)}/reconnect`, { method: 'POST' });
    } catch {
      // ignore
    }
    setStreamKey(Date.now());
    setTimeout(() => {
      setIsRefreshing(false);
      setStatusNotice('Feed refreshed');
      setTimeout(() => setStatusNotice(null), 2500);
    }, 600);
  };

  const handleToggleConnect = async () => {
    if (isPausedByUser || camera.status !== 'ONLINE') {
      // Connect
      setIsReconnecting(true);
      setStatusNotice(`Connecting ${camera.id} (TCP)...`);
      try {
        await fetch(`/api/cameras/${encodeURIComponent(camera.id)}/reconnect`, { method: 'POST' });
        setIsPausedByUser(false);
      } catch {
        // ignore
      }
      setStreamKey(Date.now());
      setTimeout(() => {
        setIsReconnecting(false);
        setStatusNotice('Connection requested; waiting for live frames');
        setTimeout(() => setStatusNotice(null), 2500);
      }, 700);
    } else {
      // Disconnect
      setIsDisconnecting(true);
      setStatusNotice(`Disconnecting ${camera.id}...`);
      try {
        await fetch(`/api/cameras/${encodeURIComponent(camera.id)}/disconnect`, { method: 'POST' });
        setIsPausedByUser(true);
      } catch {
        // ignore
      }
      setStreamKey(Date.now());
      setTimeout(() => {
        setIsDisconnecting(false);
        setStatusNotice('Feed disconnected (Standby)');
        setTimeout(() => setStatusNotice(null), 2500);
      }, 700);
    }
  };

  const handleSaveStreamUrl = async () => {
    if (!streamUrlInput.trim()) return;
    setStatusNotice('Updating stream URL...');
    try {
      await fetch(`/api/cameras/${encodeURIComponent(camera.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stream_url: streamUrlInput.trim(),
          rtsp_url: streamUrlInput.trim(),
        }),
      });
      setIsEditingUrl(false);
      setIsPausedByUser(false);
      setStreamKey(Date.now());
      setStatusNotice('URL updated · Reconnecting...');
      setTimeout(() => setStatusNotice(null), 3000);
    } catch {
      setStatusNotice('Failed to update URL');
      setTimeout(() => setStatusNotice(null), 2500);
    }
  };

  const handlePanTilt = (direction: string) => {
    setPanOffset(prev => {
      switch (direction) {
        case 'UP': return { ...prev, y: Math.max(-25, prev.y - 5) };
        case 'DOWN': return { ...prev, y: Math.min(25, prev.y + 5) };
        case 'LEFT': return { ...prev, x: Math.max(-25, prev.x - 5) };
        case 'RIGHT': return { ...prev, x: Math.min(25, prev.x + 5) };
        default: return prev;
      }
    });
  };

  const getFilterStyle = () => {
    switch (activeFilter) {
      case 'night':
        return 'hue-rotate-90 saturate-200 brightness-90 contrast-125';
      case 'thermal':
        return 'invert hue-rotate-180 saturate-200 contrast-150';
      case 'dehaze':
        return 'contrast-150 brightness-110 saturate-150';
      default:
        return '';
    }
  };

  const streamSrc = camera.id === 'CAM-001'
    ? `/api/camera/video_feed?t=${streamKey}`
    : `/api/cameras/${encodeURIComponent(camera.id)}/stream?t=${streamKey}`;

  return (
    <div className="fixed inset-0 z-50 bg-black/95 flex flex-col p-3 font-sans animate-in fade-in">
      {/* Header Bar */}
      <div className="flex items-center justify-between pb-3 border-b border-[#243241]">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 text-cyan-400 font-mono text-sm font-bold">
            <Radio className="w-4 h-4 animate-pulse" />
            <span>PRIMARY SURVEILLANCE FEED // {camera.id}</span>
          </div>
          <span className="text-xs font-mono text-slate-400">({camera.name} • {camera.location})</span>
          <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
            !isPausedByUser && camera.status === 'ONLINE' ? 'bg-emerald-950 text-emerald-400 border-emerald-800' : 'bg-red-950 text-red-400 border-red-800'
          }`}>
            {isPausedByUser ? 'DISCONNECTED' : camera.status}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {/* Stream Control Buttons: Refresh & Connect/Disconnect */}
          <div className="flex items-center gap-1.5 bg-[#101923] p-1 rounded border border-[#243241]">
            <button
              onClick={handleRefreshStream}
              disabled={isRefreshing}
              className="px-2.5 py-1 rounded transition-all flex items-center gap-1.5 font-mono text-xs text-cyan-300 hover:text-white bg-cyan-950/60 hover:bg-cyan-900 border border-cyan-500/40 disabled:opacity-50"
              title="Refresh Live Stream Feed"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>{isRefreshing ? 'Refreshing...' : 'Refresh'}</span>
            </button>

            <button
              onClick={handleToggleConnect}
              disabled={isReconnecting || isDisconnecting}
              className={`px-2.5 py-1 rounded transition-all flex items-center gap-1.5 font-mono text-xs border ${
                isPausedByUser
                  ? 'bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 border-emerald-500/50'
                  : 'bg-red-950/80 hover:bg-red-900 text-red-300 border-red-500/50'
              } disabled:opacity-50`}
              title={isPausedByUser ? 'Connect to Live Stream' : 'Disconnect Live Stream'}
            >
              <Power className="w-3.5 h-3.5" />
              <span>{isPausedByUser ? 'Connect' : 'Disconnect'}</span>
            </button>
          </div>

          {/* Filter Presets */}
          <div className="flex items-center gap-1 bg-[#101923] p-1 rounded border border-[#243241] text-xs font-mono">
            <button
              onClick={() => setActiveFilter('normal')}
              className={`px-2 py-1 rounded transition-colors ${activeFilter === 'normal' ? 'bg-cyan-950 text-cyan-300 border border-cyan-500/40' : 'text-slate-400'}`}
            >
              Standard
            </button>
            <button
              onClick={() => setActiveFilter('night')}
              className={`px-2 py-1 rounded transition-colors ${activeFilter === 'night' ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/40' : 'text-slate-400'}`}
            >
              Night Vision
            </button>
            <button
              onClick={() => setActiveFilter('thermal')}
              className={`px-2 py-1 rounded transition-colors ${activeFilter === 'thermal' ? 'bg-purple-950 text-purple-300 border border-purple-500/40' : 'text-slate-400'}`}
            >
              FLIR Thermal
            </button>
            <button
              onClick={() => setActiveFilter('dehaze')}
              className={`px-2 py-1 rounded transition-colors ${activeFilter === 'dehaze' ? 'bg-blue-950 text-blue-300 border border-blue-500/40' : 'text-slate-400'}`}
            >
              Dehazed
            </button>
          </div>

          {/* Flip Horizontal Toggle */}
          {camera.id === 'CAM-001' && (
            <button
              onClick={handleToggleFlip}
              className={`px-2 py-1 rounded transition-colors flex items-center gap-1 font-mono text-xs ${
                isFlipped ? 'bg-cyan-950 text-cyan-300 border border-cyan-500/40' : 'text-slate-400 hover:text-white border border-[#243241]'
              }`}
              title="Toggle horizontal flip (Mirror mode)"
            >
              <FlipHorizontal className="w-3.5 h-3.5" />
              <span>Flip H</span>
            </button>
          )}

          <button
            onClick={onClose}
            className="p-2 rounded bg-[#101923] border border-[#243241] text-slate-400 hover:text-white hover:border-slate-500 transition-colors"
            title="Close Fullscreen"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Viewport & Side Diagnostics */}
      <div className="flex-1 flex gap-3 pt-3 overflow-hidden">
        {/* Large Stream Area */}
        <div className="flex-1 relative bg-black rounded-lg border border-[#243241] overflow-hidden flex items-center justify-center">
          {/* Toast / Status notice */}
          {statusNotice && (
            <div className="absolute top-4 left-1/2 -translate-x-1/2 z-40 bg-[#0b111a]/95 border border-cyan-400/80 text-cyan-300 text-xs font-mono px-4 py-2 rounded shadow-2xl animate-in fade-in flex items-center gap-2">
              <Radio className="w-3.5 h-3.5 animate-pulse text-cyan-400" />
              <span>{statusNotice}</span>
            </div>
          )}

          <div 
            className={`w-full h-full relative transition-all duration-150 ${getFilterStyle()}`}
            style={{
              transform: `scale(${zoomLevel}) translate(${panOffset.x}%, ${panOffset.y}%)`,
            }}
          >
            {/* Live MJPEG stream — full resolution in fullscreen view */}
            <img
              key={streamKey}
              src={streamSrc}
              alt="Live Surveillance Stream"
              className="absolute inset-0 w-full h-full object-contain"
              style={{ transform: (camera.id === 'CAM-001' && isFlipped) ? 'scaleX(-1)' : 'none' }}
              onError={(e) => { (e.target as HTMLImageElement).style.opacity = '0.4'; }}
              onLoad={(e) => { (e.target as HTMLImageElement).style.opacity = '1'; }}
            />

            {/* Tactical Depth Perspective Grid Overlay */}
            <svg className="absolute inset-0 w-full h-full pointer-events-none opacity-20" xmlns="http://www.w3.org/2000/svg">
              <defs>
                <linearGradient id="fullscreenGridFade" x1="0" y1="1" x2="0" y2="0">
                  <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.6" />
                  <stop offset="60%" stopColor="#06b6d4" stopOpacity="0.1" />
                  <stop offset="100%" stopColor="#06b6d4" stopOpacity="0" />
                </linearGradient>
              </defs>
              <line x1="0" y1="85%" x2="100%" y2="85%" stroke="#243241" strokeWidth="1" strokeDasharray="4 4" />
              <line x1="0" y1="70%" x2="100%" y2="70%" stroke="#243241" strokeWidth="1" strokeDasharray="4 4" />
              <line x1="0" y1="55%" x2="100%" y2="55%" stroke="#06b6d4" strokeWidth="1" strokeDasharray="2 4" />
              <line x1="15%" y1="100%" x2="42%" y2="55%" stroke="#243241" strokeWidth="1.5" />
              <line x1="35%" y1="100%" x2="48%" y2="55%" stroke="#243241" strokeWidth="1.5" />
              <line x1="65%" y1="100%" x2="52%" y2="55%" stroke="#243241" strokeWidth="1.5" />
              <line x1="85%" y1="100%" x2="58%" y2="55%" stroke="#243241" strokeWidth="1.5" />
            </svg>

            {/* Tactical Scanlines */}
            <div className="absolute inset-0 scanline-overlay opacity-60" />

            {/* Tactical Reticle HUD */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-40">
              <div className="relative w-24 h-24 border border-cyan-400/40 rounded-full flex items-center justify-center">
                <div className="w-2 h-2 bg-cyan-400 rounded-full" />
                <div className="absolute top-0 w-px h-6 bg-cyan-400" />
                <div className="absolute bottom-0 w-px h-6 bg-cyan-400" />
                <div className="absolute left-0 h-px w-6 bg-cyan-400" />
                <div className="absolute right-0 h-px w-6 bg-cyan-400" />
              </div>
            </div>

            {/* Virtual Border Line */}
            {camera.hasVirtualBorder && (
              <div 
                className="absolute left-0 right-0 pointer-events-none flex items-center justify-between px-6 z-10"
                style={{ top: `${camera.virtualBorderY || 55}%` }}
              >
                <div className="h-0.5 w-full bg-red-500 border-t border-dashed border-red-400 animate-pulse shadow-[0_0_12px_rgba(239,68,68,1)]" />
                <div className="absolute right-6 -top-3.5 bg-red-950 border border-red-500 text-red-400 font-mono text-[10px] px-3 py-1 rounded shadow-lg whitespace-nowrap">
                  ⚠️ VIRTUAL BORDER TRIPWIRE • SECTOR DEMARCATION
                </div>
              </div>
            )}

            {/* AI Bounding Boxes */}
            {showAIOverlays && camera.detections && camera.detections.map(det => {
              const isDetThreat = det.type === 'threat';
              const isDetVehicle = det.type === 'vehicle';
              const isDetPerson = det.type === 'person';

              const boxBorder = isDetThreat 
                ? 'border-red-500 bg-red-950/20 shadow-[0_0_15px_rgba(239,68,68,0.5)]'
                : isDetVehicle 
                ? 'border-blue-500 bg-blue-950/20 shadow-[0_0_12px_rgba(59,130,246,0.4)]'
                : isDetPerson
                ? 'border-cyan-400 bg-cyan-950/20 shadow-[0_0_12px_rgba(6,182,212,0.4)]'
                : 'border-amber-400 bg-amber-950/20 shadow-[0_0_10px_rgba(245,158,11,0.4)]';

              return (
                <div
                  key={det.id}
                  className={`absolute pointer-events-none border-2 rounded-sm ${boxBorder}`}
                  style={{
                    left: `${det.x}%`,
                    top: `${det.y}%`,
                    width: `${det.width}%`,
                    height: `${det.height}%`,
                  }}
                >
                  <div className="absolute -top-7 left-0 px-2 py-0.5 bg-black/80 border border-cyan-400 text-cyan-300 rounded text-[10px] font-mono whitespace-nowrap shadow-md flex items-center gap-2">
                    <span className="font-bold">{det.label}</span>
                    <span>ID: {det.trackingId}</span>
                    <span className="text-emerald-400 font-bold">{det.confidence}%</span>
                    {det.speed && <span>({det.speed})</span>}
                  </div>
                </div>
              );
            })}
          </div>

          {/* PTZ Floating Box (Bottom Right) */}
          <div className="absolute bottom-4 right-4 z-30 w-72">
            <PTZControls
              zoomLevel={zoomLevel}
              onPanTilt={handlePanTilt}
              onZoom={delta => setZoomLevel(prev => Math.min(4.0, Math.max(1.0, +(prev + delta).toFixed(1))))}
              onReset={() => {
                setZoomLevel(1.0);
                setPanOffset({ x: 0, y: 0 });
              }}
            />
          </div>
        </div>

        {/* Right Sidebar: Optical Diagnostics & Telemetry */}
        <div className="w-80 bg-[#101923] border border-[#243241] rounded-lg p-3.5 space-y-4 font-mono text-xs overflow-y-auto">
          <div>
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider pb-1 border-b border-[#243241]">
              Optical Diagnostics
            </div>
            <div className="mt-2.5 space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-400">Resolution:</span>
                <span className="text-slate-200 font-semibold">{camera.resolution}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Frame Rate:</span>
                <span className="text-emerald-400 font-semibold">{camera.fps} FPS</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Video Quality:</span>
                <span className="text-cyan-400 font-semibold">{camera.videoQuality}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Signal Strength:</span>
                <SignalMeter percentage={camera.signalQuality} />
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Bitrate:</span>
                <span className="text-slate-200">12.4 Mbps (H.265)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Latency:</span>
                <span className="text-emerald-400">22ms</span>
              </div>
            </div>
          </div>

          <div>
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider pb-1 border-b border-[#243241]">
              AI Analytics Engine
            </div>
            <div className="mt-2.5 space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-400">Model Pipeline:</span>
                <span className="text-cyan-400">Edge-YOLOv9 Border</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Inference Time:</span>
                <span className="text-emerald-400">8.4ms / frame</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Detected People:</span>
                <span className="text-cyan-400 font-bold">{camera.detectedPeople}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Detected Vehicles:</span>
                <span className="text-blue-400 font-bold">{camera.detectedVehicles}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Tripwire Crossing:</span>
                <span className={camera.hasVirtualBorder ? 'text-red-400 font-bold' : 'text-slate-500'}>
                  {camera.hasVirtualBorder ? 'ACTIVE MONITORING' : 'OFF'}
                </span>
              </div>
            </div>
          </div>

          <div>
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider pb-1 border-b border-[#243241]">
              Geographic Coordinates
            </div>
            <div className="mt-2.5 space-y-1 text-slate-300">
              <div>LAT: {camera.latitude.toFixed(6)}° N</div>
              <div>LNG: {camera.longitude.toFixed(6)}° E</div>
              <div>ELEVATION: 1,420m ASL</div>
              <div>SECTOR: {camera.sector}</div>
            </div>
          </div>

          {/* RTSP Stream URL and Controls */}
          <div>
            <div className="flex items-center justify-between pb-1 border-b border-[#243241]">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                RTSP Stream URL
              </span>
              <button
                onClick={() => setIsEditingUrl(prev => !prev)}
                className="text-[10px] text-cyan-400 hover:text-cyan-300 flex items-center gap-1 font-mono"
              >
                <Edit2 className="w-3 h-3" />
                <span>{isEditingUrl ? 'Cancel' : 'Edit URL'}</span>
              </button>
            </div>

            {isEditingUrl ? (
              <div className="mt-2 space-y-2">
                <input
                  type="text"
                  value={streamUrlInput}
                  onChange={e => setStreamUrlInput(e.target.value)}
                  placeholder="rtsp://192.168.x.x:8554/"
                  className="w-full bg-[#0B111A] border border-cyan-500/50 rounded px-2.5 py-1.5 text-xs text-cyan-200 font-mono focus:outline-none focus:border-cyan-400"
                />
                <div className="flex gap-2">
                  <button
                    onClick={handleSaveStreamUrl}
                    className="flex-1 bg-cyan-600 hover:bg-cyan-500 text-black font-bold py-1 px-2 rounded text-[11px] font-mono flex items-center justify-center gap-1"
                  >
                    <Check className="w-3 h-3" />
                    <span>Save & Connect</span>
                  </button>
                  <button
                    onClick={() => { setIsEditingUrl(false); setStreamUrlInput(camera.streamUrl || camera.rtspUrl || ''); }}
                    className="bg-[#1C2633] hover:bg-[#243241] text-slate-400 py-1 px-2 rounded text-[11px] font-mono"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-2 p-2 bg-[#0B111A] rounded border border-[#243241] text-[10px] text-cyan-300 break-all select-all font-mono">
                {camera.streamUrl || camera.rtspUrl || ''}
              </div>
            )}

            {/* Quick Action Buttons in Sidebar */}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                onClick={handleRefreshStream}
                disabled={isRefreshing}
                className="px-2 py-1.5 bg-[#162230] hover:bg-[#1f3147] border border-cyan-500/30 text-cyan-300 rounded font-mono text-[10px] flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>Refresh Feed</span>
              </button>

              <button
                onClick={handleToggleConnect}
                disabled={isReconnecting || isDisconnecting}
                className={`px-2 py-1.5 border rounded font-mono text-[10px] flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 ${
                  isPausedByUser
                    ? 'bg-emerald-950/70 hover:bg-emerald-900 border-emerald-500/40 text-emerald-300'
                    : 'bg-red-950/70 hover:bg-red-900 border-red-500/40 text-red-300'
                }`}
              >
                <Power className="w-3 h-3" />
                <span>{isPausedByUser ? 'Connect' : 'Disconnect'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
