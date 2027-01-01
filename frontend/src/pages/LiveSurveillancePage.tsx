import React, { useState, useRef, useEffect } from 'react';
import { useSurveillance } from '../context/SurveillanceContext';
import { Camera, BorderSector } from '../types/camera';
import { CameraFeedCard } from '../components/cctv/CameraFeedCard';
import { FullscreenFeedModal } from '../components/cctv/FullscreenFeedModal';
import {
  LayoutGrid, Maximize2, SlidersHorizontal, Search, Filter,
  Volume2, VolumeX, Pin, RefreshCw, Shield, Radio
} from 'lucide-react';

const GRID_CONFIGS = [1, 4, 9, 16] as const;
const SECTORS: BorderSector[] = [
  'Sector 1 - North Outpost', 'Sector 2 - River Boundary',
  'Sector 3 - Valley Pass', 'Sector 4 - High Altitude Ridge',
  'Sector 5 - Eastern Gate', 'Sector 6 - Buffer Zone Alpha',
  'Sector 7 - Perimeter Fence', 'Sector 8 - Southern Desert',
];

export const LiveSurveillancePage: React.FC = () => {
  const {
    cameras, soundEnabled, setSoundEnabled,
    gridSize, setGridSize, togglePinCamera,
    setCurrentPage, isLoading
  } = useSurveillance();

  const [search, setSearch] = useState('');
  const [sectorFilter, setSectorFilter] = useState<BorderSector | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ONLINE' | 'OFFLINE'>('all');
  const [fullscreenCam, setFullscreenCam] = useState<Camera | null>(null);
  const [alarmPlaying, setAlarmPlaying] = useState(false);
  const alarmRef = useRef<HTMLAudioElement | null>(null);

  const filtered = cameras.filter(c => {
    const q = (search || '').toLowerCase().trim();
    const matchSearch = !q || 
      (c.name || '').toLowerCase().includes(q) || 
      (c.id || '').toLowerCase().includes(q) || 
      (c.sector || '').toLowerCase().includes(q);
    const matchSector = sectorFilter === 'all' || c.sector === sectorFilter;
    const matchStatus = statusFilter === 'all' || c.status === statusFilter;
    return matchSearch && matchSector && matchStatus;
  });

  const pinned = filtered.filter(c => c.isPinned);
  const rest = filtered.filter(c => !c.isPinned);
  const sorted = [...pinned, ...rest];

  const visibleCams = sorted.slice(0, gridSize);

  const toggleAlarm = () => {
    if (alarmPlaying) {
      alarmRef.current?.pause();
      if (alarmRef.current) alarmRef.current.currentTime = 0;
      setAlarmPlaying(false);
    } else {
      const audio = new Audio('/api/static/alarm.wav');
      audio.volume = 0.6;
      alarmRef.current = audio;
      audio.play().then(() => setAlarmPlaying(true)).catch(() => {});
      audio.onended = () => setAlarmPlaying(false);
    }
  };

  const getGridCols = () => {
    switch (gridSize) {
      case 1: return 'grid-cols-1';
      case 4: return 'grid-cols-2';
      case 9: return 'grid-cols-3';
      case 16: return 'grid-cols-4';
      default: return 'grid-cols-2';
    }
  };

  const onlineCnt = cameras.filter(c => c.status === 'ONLINE').length;

  return (
    <div className="h-full flex flex-col gap-3 animate-fadeIn">

      {/* Header Strip */}
      <div className="flex flex-wrap items-center gap-3 shrink-0">
        <div className="flex-1 min-w-0">
          <h1 className="text-lg font-bold text-slate-100 flex items-center gap-2">
            <Radio className="w-4 h-4 text-cyan-400 animate-pulse" />
            Live Surveillance
          </h1>
          <p className="text-xs text-slate-400">
            {onlineCnt} of {cameras.length} cameras streaming
          </p>
        </div>

        {/* Controls Row */}
        <div className="flex items-center gap-2 flex-wrap">

          {/* Grid Size Selector */}
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-800/80 border border-slate-700/50">
            {GRID_CONFIGS.map(size => (
              <button
                key={size}
                onClick={() => setGridSize(size)}
                className={`px-2.5 py-1.5 rounded-md text-[11px] font-mono font-semibold transition-colors ${
                  gridSize === size
                    ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30'
                    : 'text-slate-500 hover:text-slate-300'
                }`}
                title={`${size}-camera grid`}
              >
                {size === 1 ? '1×1' : size === 4 ? '2×2' : size === 9 ? '3×3' : '4×4'}
              </button>
            ))}
          </div>

          {/* Sound Toggle */}
          <button
            onClick={() => setSoundEnabled(!soundEnabled)}
            title={soundEnabled ? 'Mute audio alerts' : 'Enable audio alerts'}
            className={`p-2 rounded-lg border transition-colors ${
              soundEnabled
                ? 'bg-cyan-500/10 text-cyan-400 border-cyan-500/25'
                : 'text-slate-500 border-slate-700 hover:text-slate-300'
            }`}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          {/* Alarm Test Button */}
          <button
            onClick={toggleAlarm}
            title={alarmPlaying ? 'Stop alarm' : 'Test alarm sound'}
            className={`p-2 rounded-lg border transition-colors ${
              alarmPlaying
                ? 'bg-rose-500/15 text-rose-400 border-rose-500/30 animate-pulse'
                : 'text-slate-500 border-slate-700 hover:text-amber-400 hover:border-amber-500/30'
            }`}
          >
            <Shield className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Filter Strip */}
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <div className="relative">
          <Search className="absolute left-2.5 top-2 w-3.5 h-3.5 text-slate-500" />
          <input
            type="text"
            placeholder="Search cameras..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-8 pr-3 py-1.5 rounded-lg bg-slate-900/80 border border-slate-800 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500/50 w-48"
          />
        </div>

        <select
          value={sectorFilter}
          onChange={e => setSectorFilter(e.target.value as any)}
          className="px-3 py-1.5 rounded-lg bg-slate-900/80 border border-slate-800 text-xs text-slate-300 focus:outline-none focus:border-cyan-500/50"
        >
          <option value="all">All Sectors</option>
          {SECTORS.map(s => <option key={s} value={s}>{(s || '').split(' - ')[1] || s}</option>)}
        </select>

        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value as any)}
          className="px-3 py-1.5 rounded-lg bg-slate-900/80 border border-slate-800 text-xs text-slate-300 focus:outline-none focus:border-cyan-500/50"
        >
          <option value="all">All Statuses</option>
          <option value="ONLINE">Online Only</option>
          <option value="OFFLINE">Offline Only</option>
        </select>

        <div className="ml-auto text-xs text-slate-500">
          Showing {visibleCams.length} of {filtered.length} cameras
        </div>
      </div>

      {/* Camera Grid */}
      <div className={`flex-1 grid ${getGridCols()} gap-3 overflow-y-auto min-h-0`}>
        {isLoading ? (
          <div className="col-span-full flex flex-col items-center justify-center gap-4 py-20 text-slate-500">
            <RefreshCw className="w-8 h-8 animate-spin text-cyan-500" />
            <div className="text-sm">Loading camera status?</div>
          </div>
        ) : visibleCams.length === 0 ? (
          <div className="col-span-full flex flex-col items-center justify-center gap-4 py-20 text-slate-500">
            <Radio className="w-12 h-12 text-slate-700" />
            <div className="text-sm">No cameras match the current filters</div>
          </div>
        ) : (
          visibleCams.map(cam => (
            <div key={cam.id} className="relative group">
              <CameraFeedCard
                camera={cam}
                onTogglePin={(id) => togglePinCamera(id)}
                onFullscreen={(c) => setFullscreenCam(c)}
              />
            </div>
          ))
        )}
      </div>

      {/* Fullscreen Modal */}
      {fullscreenCam && (
        <FullscreenFeedModal
          camera={fullscreenCam}
          onClose={() => setFullscreenCam(null)}
        />
      )}
    </div>
  );
};
