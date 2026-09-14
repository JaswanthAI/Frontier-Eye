import React, { useState } from 'react';
import { Camera } from '../../types/camera';
import { 
  ZoomIn, 
  ZoomOut, 
  RotateCcw, 
  Layers, 
  ShieldAlert, 
  Crosshair, 
  Radio, 
  Navigation,
  Eye,
  Filter,
  CheckCircle2
} from 'lucide-react';

interface PatrolUnit {
  id: string;
  name: string;
  type: 'ground' | 'drone' | 'k9';
  x: number; // percentage
  y: number;
  status: 'PATROLLING' | 'INTERCEPTING' | 'STANDBY';
  callsign: string;
}

interface TacticalMapProps {
  cameras: Camera[];
  selectedSector?: string;
  onSelectCamera?: (camera: Camera) => void;
  selectedCameraId?: string;
}

export const TacticalMap: React.FC<TacticalMapProps> = ({
  cameras,
  selectedSector,
  onSelectCamera,
  selectedCameraId,
}) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  
  // Layer toggles
  const [showCameras, setShowCameras] = useState(true);
  const [showPatrols, setShowPatrols] = useState(true);
  const [showBufferZone, setShowBufferZone] = useState(true);
  const [showGrid, setShowGrid] = useState(true);

  // Hovered item for HUD tooltip
  const [hoveredCamera, setHoveredCamera] = useState<Camera | null>(null);

  // Patrol Units
  const patrolUnits: PatrolUnit[] = [
    { id: 'u-1', name: 'Alpha QRT Lead', type: 'ground', x: 68, y: 56, status: 'INTERCEPTING', callsign: 'ALPHA-1' },
    { id: 'u-2', name: 'Echo Mountain Patrol', type: 'ground', x: 42, y: 38, status: 'PATROLLING', callsign: 'ECHO-4' },
    { id: 'u-3', name: 'River Recon Patrol', type: 'ground', x: 26, y: 22, status: 'PATROLLING', callsign: 'RIVER-2' },
    { id: 'u-4', name: 'Overwatch Drone 04', type: 'drone', x: 66, y: 52, status: 'INTERCEPTING', callsign: 'DRONE-04' },
    { id: 'u-5', name: 'Desert Mobile Patrol', type: 'ground', x: 82, y: 74, status: 'STANDBY', callsign: 'DESERT-3' },
  ];

  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true);
    setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isDragging) {
      setPan({
        x: e.clientX - dragStart.x,
        y: e.clientY - dragStart.y,
      });
    }
  };

  const handleMouseUp = () => setIsDragging(false);

  // Map cameras to 2D percentage space based on sector coordinates
  const getCameraCoords = (cam: Camera, index: number) => {
    // Generate deterministic 2D percentage positions distributed across border line
    const sectorOffsets: Record<string, { startX: number; startY: number }> = {
      'Sector 1 - North Outpost': { startX: 12, startY: 14 },
      'Sector 2 - River Boundary': { startX: 24, startY: 22 },
      'Sector 3 - Valley Pass': { startX: 35, startY: 32 },
      'Sector 4 - High Altitude Ridge': { startX: 46, startY: 42 },
      'Sector 5 - Eastern Gate': { startX: 58, startY: 50 },
      'Sector 6 - Buffer Zone Alpha': { startX: 68, startY: 58 },
      'Sector 7 - Perimeter Fence': { startX: 78, startY: 66 },
      'Sector 8 - Southern Desert': { startX: 88, startY: 76 },
    };

    const base = sectorOffsets[cam.sector] || { startX: 50, startY: 50 };
    const localOffset = (index % 16) - 8;
    const x = Math.min(95, Math.max(5, base.startX + localOffset * 0.7));
    const y = Math.min(95, Math.max(5, base.startY + localOffset * 0.5 + (index % 3 === 0 ? 3 : -3)));
    return { x, y };
  };

  return (
    <div className="relative w-full h-full min-h-[550px] bg-[#070B12] rounded-lg border border-[#243241] overflow-hidden select-none flex flex-col font-sans">
      {/* Top Map HUD Controls */}
      <div className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-2 bg-[#0B111A]/90 border border-[#243241] p-1.5 rounded-md backdrop-blur-md font-mono text-xs">
        <div className="flex items-center gap-1.5 px-2 text-cyan-400 font-bold border-r border-[#243241]">
          <Crosshair className="w-4 h-4" />
          <span>TACTICAL SITUATIONAL MAP</span>
        </div>

        {/* Layer Toggles */}
        <button
          onClick={() => setShowCameras(!showCameras)}
          className={`px-2 py-1 rounded text-[11px] transition-colors ${
            showCameras ? 'bg-cyan-950 text-cyan-300 border border-cyan-500/40' : 'text-slate-500'
          }`}
        >
          Cameras ({cameras.length})
        </button>

        <button
          onClick={() => setShowPatrols(!showPatrols)}
          className={`px-2 py-1 rounded text-[11px] transition-colors ${
            showPatrols ? 'bg-blue-950 text-blue-300 border border-blue-500/40' : 'text-slate-500'
          }`}
        >
          Patrol Units ({patrolUnits.length})
        </button>

        <button
          onClick={() => setShowBufferZone(!showBufferZone)}
          className={`px-2 py-1 rounded text-[11px] transition-colors ${
            showBufferZone ? 'bg-amber-950 text-amber-300 border border-amber-500/40' : 'text-slate-500'
          }`}
        >
          Restricted Zone
        </button>

        <button
          onClick={() => setShowGrid(!showGrid)}
          className={`px-2 py-1 rounded text-[11px] transition-colors ${
            showGrid ? 'bg-[#162232] text-slate-200' : 'text-slate-500'
          }`}
        >
          Grid
        </button>
      </div>

      {/* Map Zoom Controls (Top Right) */}
      <div className="absolute top-3 right-3 z-20 flex flex-col gap-1 bg-[#0B111A]/90 border border-[#243241] p-1 rounded-md backdrop-blur-md text-slate-300">
        <button
          onClick={() => setZoom(prev => Math.min(3, +(prev + 0.25).toFixed(2)))}
          className="p-1.5 rounded hover:bg-[#162232] hover:text-cyan-400"
          title="Zoom In"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          onClick={() => setZoom(prev => Math.max(0.75, +(prev - 0.25).toFixed(2)))}
          className="p-1.5 rounded hover:bg-[#162232] hover:text-cyan-400"
          title="Zoom Out"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
          className="p-1.5 rounded hover:bg-[#162232] hover:text-cyan-400"
          title="Reset Map View"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      {/* Map Canvas / SVG Viewport */}
      <div
        className="w-full h-full flex-1 cursor-grab active:cursor-grabbing relative overflow-hidden"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
      >
        <div
          className="w-full h-full absolute inset-0 transition-transform duration-75 origin-center"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
        >
          {/* Tactical Geo Map SVG */}
          <svg className="w-full h-full" viewBox="0 0 1000 700" preserveAspectRatio="none">
            <defs>
              {/* Tactical grid pattern */}
              <pattern id="tactical-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#162232" strokeWidth="0.75" />
                <circle cx="20" cy="20" r="0.8" fill="#243241" />
              </pattern>

              {/* Buffer zone diagonal hatch */}
              <pattern id="buffer-stripes" width="12" height="12" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
                <line x1="0" y1="0" x2="0" y2="12" stroke="rgba(245, 158, 11, 0.15)" strokeWidth="4" />
              </pattern>

              {/* Radar pulse gradient */}
              <radialGradient id="breach-gradient" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="rgba(239, 68, 68, 0.8)" />
                <stop offset="50%" stopColor="rgba(239, 68, 68, 0.3)" />
                <stop offset="100%" stopColor="rgba(239, 68, 68, 0)" />
              </radialGradient>
            </defs>

            {/* Base Background */}
            <rect width="1000" height="700" fill="#080E17" />

            {/* Grid layer */}
            {showGrid && <rect width="1000" height="700" fill="url(#tactical-grid)" opacity="0.6" />}

            {/* Border Sector Zones Background Shading */}
            <g opacity="0.25">
              {/* Sovereign territory fill */}
              <polygon points="0,700 1000,700 1000,650 780,520 550,380 320,240 120,110 0,60" fill="#0B1522" />
            </g>

            {/* Restricted Buffer Zone (100m strip along border line) */}
            {showBufferZone && (
              <path
                d="M -20,80 Q 250,190 480,360 T 1020,680 L 1020,640 Q 750,500 480,320 T -20,40 Z"
                fill="url(#buffer-stripes)"
                stroke="rgba(245, 158, 11, 0.3)"
                strokeWidth="1"
              />
            )}

            {/* Sovereign Demarcation Border Line */}
            <path
              d="M -20,60 Q 250,170 480,340 T 1020,660"
              fill="none"
              stroke="#ef4444"
              strokeWidth="3"
              strokeDasharray="8 4"
              className="animate-pulse"
              filter="drop-shadow(0 0 4px rgba(239, 68, 68, 0.8))"
            />

            {/* Sector Division Lines & Labels */}
            <g stroke="#243241" strokeWidth="1" strokeDasharray="2 4">
              <line x1="150" y1="0" x2="150" y2="700" />
              <line x1="280" y1="0" x2="280" y2="700" />
              <line x1="420" y1="0" x2="420" y2="700" />
              <line x1="560" y1="0" x2="560" y2="700" />
              <line x1="700" y1="0" x2="700" y2="700" />
              <line x1="840" y1="0" x2="840" y2="700" />
            </g>

            {/* Sector Labels in Watermark */}
            <g fill="#243241" fontFamily="monospace" fontSize="11" fontWeight="bold">
              <text x="50" y="40">SECTOR 1 [NORTH]</text>
              <text x="180" y="40">SECTOR 2 [RIVER]</text>
              <text x="310" y="40">SECTOR 3 [VALLEY]</text>
              <text x="450" y="40">SECTOR 4 [RIDGE]</text>
              <text x="590" y="40">SECTOR 5 [GATE]</text>
              <text x="730" y="40">SECTOR 7 [FENCE]</text>
              <text x="870" y="40">SECTOR 8 [DESERT]</text>
            </g>

            {/* Active Breach Hotspots (Sector 7 - CAM-024) */}
            <g transform="translate(760, 510)">
              <circle r="45" fill="url(#breach-gradient)" className="animate-ping" opacity="0.6" />
              <circle r="28" fill="rgba(239, 68, 68, 0.2)" stroke="#ef4444" strokeWidth="1.5" />
              <circle r="8" fill="#ef4444" />
              <text x="16" y="4" fill="#ef4444" fontFamily="monospace" fontSize="10" fontWeight="bold">
                BREACH HOTSPOT [INC-00421]
              </text>
            </g>

            {/* Secondary Alert (Sector 4 - CAM-004) */}
            <g transform="translate(480, 340)">
              <circle r="22" fill="rgba(245, 158, 11, 0.2)" stroke="#f59e0b" strokeWidth="1" />
              <circle r="6" fill="#f59e0b" />
              <text x="12" y="3" fill="#f59e0b" fontFamily="monospace" fontSize="9">
                INTRUSION [CAM-004]
              </text>
            </g>

            {/* Patrol Units */}
            {showPatrols && patrolUnits.map(unit => {
              const cx = unit.x * 10;
              const cy = unit.y * 7;
              return (
                <g key={unit.id} transform={`translate(${cx}, ${cy})`}>
                  {/* Trail / breadcrumbs */}
                  <circle cx="-12" cy="4" r="2" fill="#3b82f6" opacity="0.4" />
                  <circle cx="-24" cy="8" r="1.5" fill="#3b82f6" opacity="0.2" />
                  {/* Unit icon circle */}
                  <circle r="9" fill="#0c2340" stroke="#38bdf8" strokeWidth="1.5" />
                  <polygon points="0,-5 4,4 -4,4" fill="#38bdf8" transform="rotate(45)" />
                  <text x="12" y="3" fill="#38bdf8" fontFamily="monospace" fontSize="9" fontWeight="bold">
                    {unit.callsign} ({unit.status})
                  </text>
                </g>
              );
            })}

            {/* Camera Nodes */}
            {showCameras && cameras.map((cam, idx) => {
              const { x, y } = getCameraCoords(cam, idx);
              const cx = x * 10;
              const cy = y * 7;

              const isCamSelected = selectedCameraId === cam.id;
              const isCrit = cam.threatLevel === 'CRITICAL';
              const isDeg = cam.status === 'DEGRADED' || cam.status === 'BLOCKED' || cam.status === 'SUSPECTED DAMAGE';
              const isOff = cam.status === 'OFFLINE' || cam.status === 'DISCONNECTED';

              const fill = isCrit ? '#ef4444' : isOff ? '#64748b' : isDeg ? '#f59e0b' : '#10b981';

              return (
                <g
                  key={cam.id}
                  transform={`translate(${cx}, ${cy})`}
                  className="cursor-pointer transition-transform hover:scale-150"
                  onClick={() => onSelectCamera?.(cam)}
                  onMouseEnter={() => setHoveredCamera(cam)}
                  onMouseLeave={() => setHoveredCamera(null)}
                >
                  {isCrit && (
                    <circle r="12" fill="none" stroke="#ef4444" strokeWidth="1.5" className="animate-ping" opacity="0.8" />
                  )}
                  {isCamSelected && (
                    <circle r="10" fill="none" stroke="#06b6d4" strokeWidth="2" strokeDasharray="3 2" />
                  )}
                  <circle r="4.5" fill={fill} stroke="#070B12" strokeWidth="1" />
                  {/* FOV Cones for priority cameras */}
                  {(cam.id === 'CAM-024' || cam.id === 'CAM-004' || cam.id === 'CAM-001') && (
                    <path
                      d="M 0,0 L -18,-24 L 18,-24 Z"
                      fill={isCrit ? 'rgba(239, 68, 68, 0.15)' : 'rgba(6, 182, 212, 0.1)'}
                      stroke={isCrit ? 'rgba(239, 68, 68, 0.4)' : 'rgba(6, 182, 212, 0.3)'}
                      strokeWidth="0.5"
                    />
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        {/* Hover Camera Telemetry Tooltip */}
        {hoveredCamera && (
          <div className="absolute bottom-4 left-4 z-30 bg-[#101923]/95 border border-cyan-500/60 rounded-md p-3 shadow-2xl backdrop-blur-md font-mono text-xs w-72 pointer-events-none animate-in fade-in">
            <div className="flex items-center justify-between pb-1.5 border-b border-[#243241]">
              <span className="font-bold text-cyan-300">{hoveredCamera.id}</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${
                hoveredCamera.status === 'ONLINE' ? 'bg-emerald-950 text-emerald-400' : 'bg-red-950 text-red-400'
              }`}>
                {hoveredCamera.status}
              </span>
            </div>
            <div className="mt-2 space-y-1 text-slate-300 text-[11px]">
              <div>{hoveredCamera.name}</div>
              <div className="text-slate-400">{hoveredCamera.location}</div>
              <div className="flex justify-between pt-1">
                <span>Detections:</span>
                <span className="text-cyan-400 font-bold">{hoveredCamera.detectedPeople}P · {hoveredCamera.detectedVehicles}V</span>
              </div>
              <div className="flex justify-between">
                <span>Signal:</span>
                <span className="text-emerald-400">{hoveredCamera.signalQuality}%</span>
              </div>
              <div className="flex justify-between">
                <span>Threat:</span>
                <span className={hoveredCamera.threatLevel === 'CRITICAL' ? 'text-red-400 font-bold' : 'text-slate-400'}>
                  {hoveredCamera.threatLevel}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Bottom Legend */}
        <div className="absolute bottom-3 right-3 z-20 flex items-center gap-3 px-3 py-1.5 bg-[#0B111A]/90 border border-[#243241] rounded-md backdrop-blur-md font-mono text-[11px] text-slate-400">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
            <span>Normal Cam</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
            <span>Warning</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping" />
            <span className="text-red-400">Active Threat</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-400" />
            <span className="text-sky-300">Patrol Unit</span>
          </div>
        </div>
      </div>
    </div>
  );
};
