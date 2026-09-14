import React from 'react';
import { 
  ChevronUp, 
  ChevronDown, 
  ChevronLeft, 
  ChevronRight, 
  ZoomIn, 
  ZoomOut, 
  RotateCcw,
  Crosshair
} from 'lucide-react';

interface PTZControlsProps {
  onPanTilt?: (direction: string) => void;
  onZoom?: (delta: number) => void;
  zoomLevel: number;
  onReset?: () => void;
}

export const PTZControls: React.FC<PTZControlsProps> = ({
  onPanTilt,
  onZoom,
  zoomLevel,
  onReset
}) => {
  return (
    <div className="bg-[#0B111A]/95 border border-cyan-500/40 rounded-lg p-3 shadow-xl backdrop-blur-md font-mono text-xs select-none">
      <div className="flex items-center justify-between border-b border-[#243241] pb-1.5 mb-2.5">
        <div className="flex items-center gap-1 text-cyan-400 font-bold">
          <Crosshair className="w-3.5 h-3.5" />
          <span>PTZ OPTICS CONTROL</span>
        </div>
        <span className="text-[10px] text-slate-400">SERVO ACTIVE</span>
      </div>

      <div className="flex items-center justify-between gap-4">
        {/* Directional Pad */}
        <div className="relative w-24 h-24 bg-[#101923] border border-[#243241] rounded-full flex items-center justify-center p-1 shadow-inner">
          <button
            onClick={() => onPanTilt?.('UP')}
            className="absolute top-1 p-1 hover:text-cyan-400 active:scale-95 text-slate-400 transition-all"
            title="Tilt Up"
          >
            <ChevronUp className="w-4 h-4" />
          </button>
          <button
            onClick={() => onPanTilt?.('DOWN')}
            className="absolute bottom-1 p-1 hover:text-cyan-400 active:scale-95 text-slate-400 transition-all"
            title="Tilt Down"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
          <button
            onClick={() => onPanTilt?.('LEFT')}
            className="absolute left-1 p-1 hover:text-cyan-400 active:scale-95 text-slate-400 transition-all"
            title="Pan Left"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={() => onPanTilt?.('RIGHT')}
            className="absolute right-1 p-1 hover:text-cyan-400 active:scale-95 text-slate-400 transition-all"
            title="Pan Right"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          
          <button
            onClick={onReset}
            className="w-8 h-8 rounded-full bg-[#162232] border border-cyan-500/30 text-cyan-400 flex items-center justify-center hover:bg-cyan-950 transition-colors"
            title="Center Optic"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        </div>

        {/* Zoom & Presets */}
        <div className="space-y-2 flex-1">
          <div className="flex items-center justify-between text-[11px] text-slate-300">
            <span>ZOOM</span>
            <span className="font-bold text-cyan-400">{zoomLevel.toFixed(1)}x</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => onZoom?.(-0.5)}
              className="p-1.5 rounded bg-[#162232] border border-[#243241] text-slate-300 hover:text-cyan-400 hover:border-cyan-500/40"
              title="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <div className="flex-1 h-2 bg-[#162232] rounded-full overflow-hidden">
              <div 
                className="h-full bg-cyan-400 rounded-full transition-all"
                style={{ width: `${Math.min(100, (zoomLevel / 4) * 100)}%` }}
              />
            </div>
            <button
              onClick={() => onZoom?.(0.5)}
              className="p-1.5 rounded bg-[#162232] border border-[#243241] text-slate-300 hover:text-cyan-400 hover:border-cyan-500/40"
              title="Zoom In"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1 pt-1">
            <button onClick={() => onZoom?.(1.0 - zoomLevel)} className="py-0.5 text-[10px] bg-[#162232] hover:bg-[#1E2D3D] text-slate-300 rounded border border-[#243241]">1x</button>
            <button onClick={() => onZoom?.(2.0 - zoomLevel)} className="py-0.5 text-[10px] bg-[#162232] hover:bg-[#1E2D3D] text-slate-300 rounded border border-[#243241]">2x</button>
            <button onClick={() => onZoom?.(4.0 - zoomLevel)} className="py-0.5 text-[10px] bg-[#162232] hover:bg-[#1E2D3D] text-slate-300 rounded border border-[#243241]">4x</button>
          </div>
        </div>
      </div>
    </div>
  );
};
