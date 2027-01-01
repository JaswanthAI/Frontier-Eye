import React, { useState } from 'react';
import { useSurveillance } from '../context/SurveillanceContext';
import { TacticalMap } from '../components/map/TacticalMap';
import { Camera } from '../types/camera';
import { FullscreenFeedModal } from '../components/cctv/FullscreenFeedModal';
import { threatEventsApi } from '../api/threatEventsApi';
import { ThreatEvent } from '../types/threat';
import { 
  Users, 
  Truck, 
  Footprints, 
  AlertTriangle, 
  ShieldAlert, 
  Target, 
  Clock, 
  Radio, 
  CheckCircle2, 
  Eye, 
  Layers,
  ChevronRight
} from 'lucide-react';

export const BorderMonitoringPage: React.FC = () => {
  const { cameras, alerts, setCurrentPage, setSelectedIncidentId } = useSurveillance();
  const [selectedCamera, setSelectedCamera] = useState<Camera | null>(null);
  const [fullscreenCam, setFullscreenCam] = useState<Camera | null>(null);
  const [liveThreats, setLiveThreats] = useState<ThreatEvent[]>([]);

  // Fetch real threat events from backend
  React.useEffect(() => {
    let mounted = true;
    const fetchThreats = async () => {
      try {
        const data = await threatEventsApi.list({ limit: 15 });
        if (mounted && data.length > 0) {
          setLiveThreats(data);
        }
      } catch (err) {
        console.error('Failed to fetch threat events:', err);
      }
    };
    fetchThreats();
    const interval = setInterval(fetchThreats, 3000);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, []);

  // Map real live threats from backend API, or fallback to default operational targets
  const activeTargets = liveThreats.length > 0 ? liveThreats.slice(0, 5).map(t => ({
    id: t.trackingId ? `Track #${t.trackingId}` : t.id.slice(0, 8),
    type: t.eventType,
    sector: t.sector || 'Demarcation Line',
    camera: t.cameraId,
    speed: t.direction || 'BORDER_A → BORDER_B',
    confidence: Math.round(t.confidence * 100) || 92,
    status: t.status === 'NEW' ? 'ACTIVE BREACH' : t.status,
    color: t.severity === 'CRITICAL' ? 'text-rose-400 border-rose-500' : t.severity === 'HIGH' ? 'text-red-400 border-red-500' : 'text-amber-400 border-amber-500',
  })) : [
    { id: 'P-1042', type: 'Intruder / Breach', sector: 'Sector 7', camera: 'CAM-024', speed: '7.4 km/h', confidence: 96.8, status: 'INTRUSION CONFIRMED', color: 'text-red-400 border-red-500' },
    { id: 'P-1108', type: 'High Altitude Scaler', sector: 'Sector 4', camera: 'CAM-004', speed: '9.1 km/h', confidence: 94.3, status: 'TRACKING', color: 'text-red-400 border-red-500' },
    { id: 'V-028', type: 'Stationary Pickup', sector: 'Sector 7', camera: 'CAM-024', speed: '0.0 km/h', confidence: 91.2, status: 'STANDBY VEHICLE', color: 'text-blue-400 border-blue-500' },
    { id: 'P-0941', type: 'Loitering Individual', sector: 'Sector 5', camera: 'CAM-018', speed: '0.4 km/h', confidence: 89.2, status: 'LOITERING (>7m)', color: 'text-amber-400 border-amber-500' },
  ];

  const recentBorderEvents = liveThreats.length > 0 ? liveThreats.slice(0, 6).map(t => {
    const d = new Date(t.timestamp);
    const timeStr = isNaN(d.getTime()) ? 'Recent' : d.toLocaleTimeString();
    return {
      time: timeStr,
      text: `${t.eventType}: ${t.direction || 'Boundary crossed'} on ${t.cameraId} (${t.sector})`,
      type: t.severity === 'CRITICAL' || t.severity === 'HIGH' ? 'critical' : 'warning',
    };
  }) : [
    { time: '14:32:18', text: 'Virtual Fence Breach: Subject P-1042 crossed Sector 7 Demarcation', type: 'critical' },
    { time: '14:30:05', text: 'Thermal Hotspot: Ridge Switchback #3 triggered on CAM-004', type: 'warning' },
    { time: '14:26:40', text: 'Loitering Flag: Sector 5 Eastern Gate optical perimeter', type: 'warning' },
    { time: '14:23:00', text: 'Carrier Signal Drop: CAM-042 River Boundary power cut suspected', type: 'critical' },
    { time: '14:15:30', text: 'Patrol Checkpoint Alpha-1 sync verified', type: 'info' },
  ];

  return (
    <div className="space-y-4 font-sans select-none">
      {/* Top Banner KPI Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="glass-card rounded-xl p-3 font-mono">
          <div className="text-[11px] text-slate-400 uppercase">Persons Crossing</div>
          <div className="mt-1 text-xl font-bold text-cyan-400 flex items-center gap-1.5">
            <Users className="w-4 h-4" />
            <span>128 Verified</span>
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Legitimate checkpoints</div>
        </div>

        <div className="glass-card rounded-xl p-3 font-mono">
          <div className="text-[11px] text-slate-400 uppercase">Vehicles Crossing</div>
          <div className="mt-1 text-xl font-bold text-blue-400 flex items-center gap-1.5">
            <Truck className="w-4 h-4" />
            <span>42 Authorized</span>
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Commercial freight corridor</div>
        </div>

        <div className="bg-[#0A1422] border border-red-500/40 rounded-lg p-3 font-mono shadow-[0_0_12px_rgba(239,68,68,0.15)]">
          <div className="text-[11px] text-red-400 font-bold uppercase">Unauthorized Crossings</div>
          <div className="mt-1 text-xl font-bold text-red-400 flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 animate-pulse" />
            <span>02 ACTIVE</span>
          </div>
          <div className="text-[10px] text-red-300/80 mt-0.5">Sector 7 & Sector 4</div>
        </div>

        <div className="bg-[#0A1422] border border-amber-500/40 rounded-lg p-3 font-mono">
          <div className="text-[11px] text-amber-400 uppercase">Suspicious Movement</div>
          <div className="mt-1 text-xl font-bold text-amber-400 flex items-center gap-1.5">
            <Target className="w-4 h-4" />
            <span>05 Flagged</span>
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Buffer zone anomalies</div>
        </div>

        <div className="glass-card rounded-xl p-3 font-mono col-span-2 sm:col-span-1">
          <div className="text-[11px] text-slate-400 uppercase">Patrol Units Deployed</div>
          <div className="mt-1 text-xl font-bold text-emerald-400 flex items-center gap-1.5">
            <Radio className="w-4 h-4" />
            <span>5 Ground / 2 UAV</span>
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Full corridor coverage</div>
        </div>
      </div>

      {/* Main Screen: Map (Left/Center) + Right Side Activity Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {/* Large Tactical Map (2/3 or 3/4 Width) */}
        <div className="lg:col-span-2 xl:col-span-3 h-[680px]">
          <TacticalMap
            cameras={cameras}
            selectedCameraId={selectedCamera?.id}
            onSelectCamera={cam => setSelectedCamera(cam)}
          />
        </div>

        {/* Right Side: Border Activity & Active Targets */}
        <div className="space-y-4 flex flex-col justify-between">
          {/* Active Tracking Targets */}
          <div className="glass-card rounded-xl p-3.5 font-mono text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[rgba(255,255,255,0.07)] mb-3">
              <div className="flex items-center gap-1.5 text-cyan-400 font-bold">
                <Target className="w-4 h-4 text-cyan-400" />
                <span>ACTIVE TRACKING TARGETS ({activeTargets.length})</span>
              </div>
            </div>

            <div className="space-y-2.5">
              {activeTargets.map((tgt, index) => (
                <div 
                  // Multiple retained threat events can refer to one tracker.
                  // Keep each event row stable instead of colliding on “Track #n”.
                  key={`${tgt.id}-${index}`}
                  onClick={() => {
                    if (tgt.id === 'P-1042') {
                      setSelectedIncidentId('INC-2026-00421');
                      setCurrentPage('incident-investigation');
                    }
                  }}
                  className="p-2.5 rounded bg-[#060C14] border border-[rgba(255,255,255,0.06)] hover:border-cyan-500/50 transition-colors cursor-pointer group"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-100 text-sm">{tgt.id}</span>
                    <span className={`text-[9px] px-1.5 py-0.2 rounded border font-bold ${tgt.color}`}>
                      {tgt.status}
                    </span>
                  </div>

                  <div className="mt-1 text-slate-300 font-semibold">{tgt.type}</div>
                  
                  <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
                    <span>{tgt.camera}  ·  {tgt.sector}</span>
                    <span className="text-cyan-400 font-bold">{tgt.confidence}%</span>
                  </div>

                  <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                    <span>SPEED: {tgt.speed}</span>
                    <span className="text-cyan-400 group-hover:underline">Investigate â†’</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Timeline of Recent Border Events */}
          <div className="glass-card rounded-xl p-3.5 font-mono text-xs flex-1">
            <div className="flex items-center justify-between pb-2 border-b border-[rgba(255,255,255,0.07)] mb-2.5">
              <div className="flex items-center gap-1.5 text-slate-200 font-bold">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                <span>BORDER EVENT TIMELINE</span>
              </div>
            </div>

            <div className="space-y-3 relative before:absolute before:left-2 before:top-2 before:bottom-2 before:w-px before:bg-[#243241]">
              {recentBorderEvents.map((ev, idx) => (
                <div key={idx} className="relative pl-6 text-[11px]">
                  <span className={`absolute left-1 top-1.5 w-2 h-2 rounded-full -translate-x-1/2 ${
                    ev.type === 'critical' ? 'bg-red-500 ring-4 ring-red-950' :
                    ev.type === 'warning' ? 'bg-amber-400 ring-4 ring-amber-950' :
                    'bg-cyan-400 ring-4 ring-cyan-950'
                  }`} />
                  <div className="text-slate-400 font-bold text-[10px]">{ev.time}</div>
                  <div className="text-slate-200 mt-0.5 leading-snug">{ev.text}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Selected Camera Inspector Card */}
          {selectedCamera && (
            <div className="bg-[#060C14] border border-cyan-500/40 rounded-lg p-3 font-mono text-xs animate-in fade-in">
              <div className="flex items-center justify-between pb-1.5 border-b border-[rgba(255,255,255,0.07)]">
                <span className="font-bold text-cyan-300">{selectedCamera.id} Selected</span>
                <button 
                  onClick={() => setFullscreenCam(selectedCamera)}
                  className="text-cyan-400 hover:text-cyan-200 text-[11px] underline"
                >
                  Expand Fullscreen
                </button>
              </div>
              <div className="mt-2 text-[11px] text-slate-300 space-y-1">
                <div>{selectedCamera.name} ({selectedCamera.sector})</div>
                <div>Status: <span className="text-emerald-400">{selectedCamera.status}</span>  ·  Signal: {selectedCamera.signalQuality}%</div>
                <div>Detections: {selectedCamera.detectedPeople} People  ·  {selectedCamera.detectedVehicles} Vehicles</div>
              </div>
            </div>
          )}
        </div>
      </div>

      {fullscreenCam && (
        <FullscreenFeedModal camera={fullscreenCam} onClose={() => setFullscreenCam(null)} />
      )}
    </div>
  );
};

