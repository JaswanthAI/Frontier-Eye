import React, { useEffect, useRef, useState } from 'react';
import { useSurveillance } from '../context/SurveillanceContext';
import { 
  Sliders, 
  Sparkles, 
  Sun, 
  Contrast, 
  CloudFog, 
  CloudRain, 
  Wind, 
  Eye, 
  Thermometer, 
  CheckCircle2, 
  RotateCcw, 
  ShieldCheck,
  SplitSquareVertical,
  Activity,
  ArrowRight
} from 'lucide-react';

export const VideoEnhancementPage: React.FC = () => {
  const { cameras } = useSurveillance();
  const [selectedCamId, setSelectedCamId] = useState('CAM-001');

  // Enhancement sliders
  const [brightness, setBrightness] = useState(125);
  const [contrast, setContrast] = useState(135);
  const [sharpness, setSharpness] = useState(140);
  const [noiseReduction, setNoiseReduction] = useState(80);
  const [lowLightBoost, setLowLightBoost] = useState(65);
  const [dehazing, setDehazing] = useState(85);
  const [rainFogFilter, setRainFogFilter] = useState(70);

  // Active preset
  const [activePreset, setActivePreset] = useState<string>('Fog');
  const [splitPosition, setSplitPosition] = useState(50); // percentage for split comparison

  const applyPreset = (preset: string) => {
    setActivePreset(preset);
    switch (preset) {
      case 'Low Light':
        setBrightness(145);
        setContrast(120);
        setSharpness(120);
        setNoiseReduction(90);
        setLowLightBoost(95);
        setDehazing(40);
        setRainFogFilter(20);
        break;
      case 'Fog':
        setBrightness(115);
        setContrast(150);
        setSharpness(160);
        setNoiseReduction(60);
        setLowLightBoost(30);
        setDehazing(95);
        setRainFogFilter(90);
        break;
      case 'Rain':
        setBrightness(110);
        setContrast(140);
        setSharpness(150);
        setNoiseReduction(85);
        setLowLightBoost(40);
        setDehazing(60);
        setRainFogFilter(95);
        break;
      case 'Dust':
        setBrightness(120);
        setContrast(145);
        setSharpness(130);
        setNoiseReduction(75);
        setLowLightBoost(25);
        setDehazing(85);
        setRainFogFilter(60);
        break;
      case 'Night Vision':
        setBrightness(130);
        setContrast(160);
        setSharpness(140);
        setNoiseReduction(80);
        setLowLightBoost(100);
        setDehazing(50);
        setRainFogFilter(30);
        break;
      case 'Thermal':
        setBrightness(120);
        setContrast(180);
        setSharpness(170);
        setNoiseReduction(70);
        setLowLightBoost(80);
        setDehazing(90);
        setRainFogFilter(50);
        break;
      case 'Reset':
        setBrightness(100);
        setContrast(100);
        setSharpness(100);
        setNoiseReduction(0);
        setLowLightBoost(0);
        setDehazing(0);
        setRainFogFilter(0);
        setActivePreset('None');
        break;
    }
  };

  const selectedCam = cameras.find(c => c.id === selectedCamId) || cameras[0];
  const selectedStatus = selectedCam?.status || 'unavailable';
  const selectedResolution = selectedCam?.resolution || 'N/A';

  useEffect(() => {
    if (cameras.length && !cameras.some(c => c.id === selectedCamId)) {
      setSelectedCamId(cameras[0].id);
    }
  }, [cameras, selectedCamId]);

  const streamUrl = selectedCamId === 'CAM-001'
    ? '/api/camera/video_feed'
    : `/api/cameras/${encodeURIComponent(selectedCamId)}/stream`;
  const sourceImageRef = useRef<HTMLImageElement>(null);
  const enhancedCanvasRef = useRef<HTMLCanvasElement>(null);
  const animationFrameRef = useRef<number | null>(null);
  const [streamAttempt, setStreamAttempt] = useState(0);

  // Derive CSS filter string for enhanced feed
  const getEnhancedFilter = () => {
    if (activePreset === 'Night Vision') {
      return `brightness(${brightness}%) contrast(${contrast}%) hue-rotate(85deg) saturate(220%)`;
    }
    if (activePreset === 'Thermal') {
      return `invert(100%) hue-rotate(180deg) contrast(${contrast}%) saturate(200%)`;
    }
    return `brightness(${brightness}%) contrast(${contrast}%) saturate(120%)`;
  };

  // Keep exactly one MJPEG consumer. The enhanced pane mirrors the decoded
  // source frame onto a canvas, which avoids a second long-lived stream that
  // could freeze after a route change.
  useEffect(() => {
    let cancelled = false;
    const paint = () => {
      const image = sourceImageRef.current;
      const canvas = enhancedCanvasRef.current;
      if (!cancelled && image && canvas && image.naturalWidth && image.naturalHeight) {
        if (canvas.width !== image.naturalWidth || canvas.height !== image.naturalHeight) {
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
        }
        const context = canvas.getContext('2d');
        if (context) {
          context.filter = getEnhancedFilter();
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          context.filter = 'none';
        }
      }
      if (!cancelled) animationFrameRef.current = requestAnimationFrame(paint);
    };
    animationFrameRef.current = requestAnimationFrame(paint);
    return () => {
      cancelled = true;
      if (animationFrameRef.current !== null) cancelAnimationFrame(animationFrameRef.current);
    };
  }, [brightness, contrast, activePreset, selectedCamId]);

  const activeStreamUrl = `${streamUrl}${streamUrl.includes('?') ? '&' : '?'}view=enhancement&attempt=${streamAttempt}`;

  return (
    <div className="space-y-4 font-sans select-none">
      {/* Top Banner Status Bar */}
      <div className="bg-[#0A1422] border border-cyan-500/40 rounded-lg p-4 font-mono text-xs flex flex-wrap items-center justify-between gap-3 shadow-[0_0_15px_rgba(6,182,212,0.1)]">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded bg-cyan-950 border border-cyan-500/50 text-cyan-400">
            <Sparkles className="w-5 h-5 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm text-slate-100 uppercase">
                AI Video Enhancement & Optical Preprocessing Engine
              </span>
              <span className="px-2 py-0.5 rounded bg-emerald-950 border border-emerald-500/50 text-emerald-400 font-bold text-[10px] animate-pulse">
                AI ENHANCEMENT ACTIVE
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Preview local visual enhancement settings against the current camera frame. Detection results continue to come from the backend AI pipeline.
            </p>
          </div>
        </div>

        {/* Camera Selector: show every configured camera so offline/no-signal devices remain manageable. */}
        <div className="flex items-center gap-2">
          <span className="text-slate-400">FEED SOURCE:</span>
          <select
            value={selectedCamId}
            onChange={e => setSelectedCamId(e.target.value)}
            className="glass-inset rounded px-3 py-1.5 text-cyan-400 font-bold text-xs focus:outline-none focus:border-cyan-400"
          >
            {cameras.map(c => (
              <option key={c.id} value={c.id}>{c.id}  -  {c.name} ({c.status})</option>
            ))}
            {!cameras.length && <option value="CAM-001">CAM-001 - Local Webcam (connecting)</option>}
          </select>
        </div>
      </div>

      {/* Preset Buttons Bar */}
      <div className="glass-card rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
        <div className="flex items-center gap-2">
          <span className="text-slate-400 uppercase tracking-wider text-[11px] font-bold">
            Environmental Presets:
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { name: 'Low Light', icon: Sun },
              { name: 'Fog', icon: CloudFog },
              { name: 'Rain', icon: CloudRain },
              { name: 'Dust', icon: Wind },
              { name: 'Night Vision', icon: Eye },
              { name: 'Thermal', icon: Thermometer },
            ].map(preset => {
              const Icon = preset.icon;
              const isActive = activePreset === preset.name;
              return (
                <button
                  key={preset.name}
                  onClick={() => applyPreset(preset.name)}
                  className={`px-3 py-1.5 rounded border transition-all flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-cyan-950 text-cyan-300 border-cyan-400 font-bold shadow-[0_0_10px_rgba(6,182,212,0.3)]'
                      : 'bg-[#060C14] border-[rgba(255,255,255,0.07)] text-slate-300 hover:text-white hover:border-slate-500'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{preset.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <button
          onClick={() => applyPreset('Reset')}
          className="px-2.5 py-1.5 glass-inset hover:border-slate-500 text-slate-400 hover:text-white rounded flex items-center gap-1 transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Sliders</span>
        </button>
      </div>

      {/* Main Comparison Area: Side-by-Side View */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Left: Original Feed  -  real MJPEG stream without enhancement */}
        <div className="glass-card rounded-xl overflow-hidden flex flex-col font-mono">
          <div className="flex items-center justify-between px-3 py-2 bg-[#060C14] border-b border-[rgba(255,255,255,0.07)] text-xs">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="font-bold text-slate-300">ORIGINAL CAMERA FEED ({selectedCamId})</span>
            </div>
            <span className="text-[10px] text-slate-400 glass-inset px-2 py-0.5 rounded">
              UNPROCESSED  ·  LOCAL WEBCAM
            </span>
          </div>

          <div className="relative aspect-video bg-black overflow-hidden flex items-center justify-center">
            {selectedCam ? (
              <img
                ref={sourceImageRef}
                src={activeStreamUrl}
                alt="Original camera feed"
                className="absolute inset-0 w-full h-full object-cover"
                onError={() => window.setTimeout(() => setStreamAttempt(a => a + 1), 1_000)}
              />
            ) : (
              <div className="text-slate-500 font-mono text-xs text-center p-4">
                <div>Camera {selectedCamId} is {selectedStatus}</div>
                <div className="text-[10px] mt-1">The configured source will reconnect automatically when reachable.</div>
              </div>
            )}
            {/* Raw Watermark */}
            <div className="absolute top-3 left-3 bg-black/70 px-2 py-1 rounded text-[10px] text-slate-400 border border-slate-700 z-10">
              RAW SENSOR STREAM  ·  {selectedCamId}  ·  {selectedResolution}
            </div>
          </div>

          <div className="p-3 bg-[#060C14] border-t border-[rgba(255,255,255,0.07)] text-[11px] text-slate-400 flex justify-between">
            <span>Source: {selectedCam?.name || selectedCamId}</span>
            <span>Stream: {selectedCam?.streamType || 'unknown'}</span>
            <span className="text-cyan-400 font-semibold">{selectedCam?.aiProcessing ? 'AI processing enabled' : 'AI processing disabled'}</span>
          </div>
        </div>

        {/* Right: Enhanced Feed  -  real MJPEG stream with CSS filter pipeline applied */}
        <div className="bg-[#0A1422] border border-cyan-500/50 rounded-lg overflow-hidden flex flex-col font-mono shadow-[0_0_20px_rgba(6,182,212,0.15)]">
          <div className="flex items-center justify-between px-3 py-2 bg-[#060C14] border-b border-[rgba(255,255,255,0.07)] text-xs">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
              <span className="font-bold text-cyan-300">AI-ENHANCED PREPROCESSED FEED</span>
            </div>
            <span className="text-[10px] text-cyan-300 bg-cyan-950/90 border border-cyan-400 px-2 py-0.5 rounded font-bold">
              {activePreset.toUpperCase()} FILTER PIPELINE
            </span>
          </div>

          <div className="relative aspect-video bg-black overflow-hidden flex items-center justify-center">
            {selectedCam ? (
              <canvas ref={enhancedCanvasRef} aria-label="Enhanced camera feed" className="absolute inset-0 w-full h-full object-cover" />
            ) : (
              <div className="text-slate-500 font-mono text-xs text-center p-4">
                <div>Camera {selectedCamId} is {selectedStatus}</div>
                <div className="text-[10px] mt-1">Live enhancement will appear when the source provides frames.</div>
              </div>
            )}
            {/* Virtual Border Line */}
            <div className="absolute left-0 right-0 top-[55%] pointer-events-none flex items-center px-4 z-10">
              <div className="h-0.5 w-full bg-red-500 border-t border-dashed border-red-400 animate-pulse shadow-[0_0_8px_rgba(239,68,68,0.8)]" />
              <span className="absolute right-4 -top-3 bg-red-950 border border-red-500 text-red-400 text-[8px] px-1.5 py-0.2 rounded">
                VIRTUAL TRIPWIRE
              </span>
            </div>
            {/* Enhanced Watermark */}
            <div className="absolute top-3 left-3 bg-cyan-950/90 px-2 py-1 rounded text-[10px] text-cyan-300 border border-cyan-500/40 z-10">
              {activePreset !== 'None' ? `${activePreset.toUpperCase()} FILTER PREVIEW` : 'NO FILTER ACTIVE'}
            </div>
          </div>

          <div className="p-3 bg-[#060C14] border-t border-[rgba(255,255,255,0.07)] text-[11px] text-slate-400 flex justify-between">
            <span className="text-emerald-400 font-semibold">Client-side filter preview</span>
            <span className="text-cyan-400 font-semibold">Brightness: {brightness}%  ·  Contrast: {contrast}%</span>
            <span className="text-emerald-400 font-semibold">Sharpness: {sharpness}%</span>
          </div>
        </div>
      </div>

      {/* Interactive Adjustment Sliders */}
      <div className="glass-card rounded-xl p-4 font-mono text-xs space-y-4">
        <div className="flex items-center justify-between border-b border-[rgba(255,255,255,0.07)] pb-2">
          <div className="flex items-center gap-2 text-slate-100 font-bold">
            <Sliders className="w-4 h-4 text-cyan-400" />
            <span className="uppercase tracking-wider">Fine-Tuning Optical Controls</span>
          </div>
          <span className="text-[11px] text-slate-400">LIVE PREVIEW CONTROLS</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Brightness */}
          <div className="space-y-1.5 bg-[#060C14] p-3 rounded border border-[#1E2D3D]">
            <div className="flex justify-between text-slate-300">
              <span>Brightness:</span>
              <span className="text-cyan-400 font-bold">{brightness}%</span>
            </div>
            <input
              type="range"
              min="50"
              max="200"
              value={brightness}
              onChange={e => setBrightness(Number(e.target.value))}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>

          {/* Contrast */}
          <div className="space-y-1.5 bg-[#060C14] p-3 rounded border border-[#1E2D3D]">
            <div className="flex justify-between text-slate-300">
              <span>Contrast:</span>
              <span className="text-cyan-400 font-bold">{contrast}%</span>
            </div>
            <input
              type="range"
              min="50"
              max="220"
              value={contrast}
              onChange={e => setContrast(Number(e.target.value))}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>

          {/* Sharpness */}
          <div className="space-y-1.5 bg-[#060C14] p-3 rounded border border-[#1E2D3D]">
            <div className="flex justify-between text-slate-300">
              <span>Edge Sharpness:</span>
              <span className="text-cyan-400 font-bold">{sharpness}%</span>
            </div>
            <input
              type="range"
              min="80"
              max="220"
              value={sharpness}
              onChange={e => setSharpness(Number(e.target.value))}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>

          {/* Noise Reduction */}
          <div className="space-y-1.5 bg-[#060C14] p-3 rounded border border-[#1E2D3D]">
            <div className="flex justify-between text-slate-300">
              <span>Noise Reduction (NLM):</span>
              <span className="text-cyan-400 font-bold">{noiseReduction}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={noiseReduction}
              onChange={e => setNoiseReduction(Number(e.target.value))}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>

          {/* Low-Light Enhancement */}
          <div className="space-y-1.5 bg-[#060C14] p-3 rounded border border-[#1E2D3D]">
            <div className="flex justify-between text-slate-300">
              <span>Low-Light ISO Boost:</span>
              <span className="text-cyan-400 font-bold">{lowLightBoost}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={lowLightBoost}
              onChange={e => setLowLightBoost(Number(e.target.value))}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>

          {/* Dehazing */}
          <div className="space-y-1.5 bg-[#060C14] p-3 rounded border border-[#1E2D3D]">
            <div className="flex justify-between text-slate-300">
              <span>Dark Channel Dehaze:</span>
              <span className="text-cyan-400 font-bold">{dehazing}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={dehazing}
              onChange={e => setDehazing(Number(e.target.value))}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>

          {/* Rain / Fog Filter */}
          <div className="space-y-1.5 bg-[#060C14] p-3 rounded border border-[#1E2D3D]">
            <div className="flex justify-between text-slate-300">
              <span>Rain/Fog Streak Filter:</span>
              <span className="text-cyan-400 font-bold">{rainFogFilter}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={rainFogFilter}
              onChange={e => setRainFogFilter(Number(e.target.value))}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>

          {/* Pipeline Summary Card */}
          <div className="bg-[#060C14] p-3 rounded border border-cyan-500/30 flex flex-col justify-between">
            <div className="flex justify-between text-slate-300">
              <span>Status:</span>
              <span className="text-emerald-400 font-bold">ONLINE</span>
            </div>
            <div className="text-[10px] text-slate-400">
              Status: {selectedStatus === 'ONLINE' ? 'LIVE STREAM AVAILABLE' : 'WAITING FOR CAMERA SIGNAL'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

