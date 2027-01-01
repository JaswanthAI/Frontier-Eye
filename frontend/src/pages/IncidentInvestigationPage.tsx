import React, { useState, useEffect } from 'react';
import { useSurveillance } from '../context/SurveillanceContext';
import { incidentsApi, IncidentApiResponse } from '../api/incidentsApi';
import { IncidentInvestigation } from '../types/incident';
import { 
  FileSearch, 
  ShieldAlert, 
  Clock, 
  MapPin, 
  Camera, 
  Play, 
  Pause, 
  RotateCcw, 
  FastForward, 
  Download, 
  CheckCircle2, 
  Activity, 
  AlertTriangle,
  Send,
  Radio,
  FileSpreadsheet,
  Sliders,
  ChevronRight,
  Crosshair,
  Loader2
} from 'lucide-react';
import { formatDisplayDate, formatMilitaryDate } from '../utils/dateFormatter';

export const IncidentInvestigationPage: React.FC = () => {
  const { selectedIncidentId, setSelectedIncidentId, setCurrentPage } = useSurveillance();
  
  const [incident, setIncident] = useState<IncidentInvestigation | null>(null);
  const [incidentList, setIncidentList] = useState<IncidentInvestigation[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackProgress, setPlaybackProgress] = useState(65);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [operatorNoteInput, setOperatorNoteInput] = useState('');
  const [caseStatus, setCaseStatus] = useState<string>('ACTIVE');

  useEffect(() => {
    let cancelled = false;
    const initialIncidentId = selectedIncidentId;
    const load = async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const list = await incidentsApi.list();
        if (cancelled) return;
        setIncidentList(list);
        const found = list.find(i => i.id === initialIncidentId) || list[0] || null;
        setIncident(found);
        if (found) {
          setCaseStatus(found.status);
          if (!initialIncidentId) setSelectedIncidentId(found.id);
        }
      } catch (error) {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : 'Unable to load incident records');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => { cancelled = true; };
  // Loading must not restart because selecting the default case updates shared state.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!operatorNoteInput.trim() || !incident) return;
    const now = new Date().toTimeString().split(' ')[0].substring(0, 5);
    const newNote = `${now} - ${operatorNoteInput.trim()}`;
    try {
      const updated = await incidentsApi.addNote(incident.id, incident.operatorNotes, newNote);
      setIncident(updated);
    } catch {
      // Optimistic local update if API fails
      setIncident(prev => prev ? { ...prev, operatorNotes: [...prev.operatorNotes, newNote] } : prev);
    }
    setOperatorNoteInput('');
  };

  const handleStatusChange = async (status: string) => {
    if (!incident) return;
    setCaseStatus(status);
    try { await incidentsApi.updateStatus(incident.id, status); } catch { /* silent */ }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 font-mono text-slate-400">
        <Loader2 className="w-6 h-6 animate-spin mr-3 text-cyan-400" />
        Loading incident data from backend...
      </div>
    );
  }

  if (!incident) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 h-64 font-mono text-slate-500">
        <div>{loadError || 'No incident records are available.'}</div>
        <button onClick={() => window.location.reload()} className="px-3 py-1.5 rounded border border-cyan-500/40 text-cyan-300">Retry</button>
      </div>
    );
  }


  return (
    <div className="space-y-4 font-sans select-none">
      {/* Top Banner: Incident Dossier Header */}
      <div className="bg-[#0A1422] border border-red-500/50 rounded-lg p-4 font-mono text-xs shadow-[0_0_20px_rgba(239,68,68,0.15)] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-red-950 border border-red-500 text-red-400">
            <ShieldAlert className="w-6 h-6 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg font-bold text-slate-100 tracking-wider">
                INCIDENT INVESTIGATION // {incident.id}
              </span>
              <span className="px-2 py-0.5 rounded bg-red-950 border border-red-500 text-red-400 font-bold text-[10px]">
                {incident.severity}
              </span>
              <span className="px-2 py-0.5 rounded bg-amber-950 border border-amber-500 text-amber-400 font-bold text-[10px]">
                {caseStatus}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Case initiated: {formatDisplayDate(incident.timestamp)}  ·  Target: {incident.trackingId}  ·  Location: {incident.location} ({incident.sector})
            </p>
          </div>
        </div>

        {/* Incident Selector & Action Controls */}
        <div className="flex items-center gap-2 flex-wrap">
          {incidentList.length > 0 && (
            <div className="flex items-center gap-1.5 bg-[#060C14] px-2.5 py-1 rounded border border-slate-700">
              <span className="text-slate-400 text-[10px] font-bold uppercase">Case:</span>
              <select
                value={incident.id}
                onChange={e => {
                  const selected = incidentList.find(i => i.id === e.target.value);
                  if (selected) {
                    setIncident(selected);
                    setCaseStatus(selected.status);
                    setSelectedIncidentId(selected.id);
                  }
                }}
                className="bg-transparent text-cyan-300 font-bold text-xs focus:outline-none cursor-pointer"
              >
                {incidentList.map(inc => (
                  <option key={inc.id} value={inc.id} className="bg-slate-900 text-slate-200">
                    {inc.id} - {inc.threatType} ({inc.severity})
                  </option>
                ))}
              </select>
            </div>
          )}
          <button
            onClick={() => handleStatusChange('CONTAINED')}
            className="px-3 py-1.5 bg-amber-950 hover:bg-amber-900 border border-amber-500/50 text-amber-300 rounded font-bold transition-colors"
          >
            Mark Contained
          </button>
          <button
            onClick={() => handleStatusChange('RESOLVED')}
            className="px-3 py-1.5 bg-emerald-950 hover:bg-emerald-900 border border-emerald-500/50 text-emerald-300 rounded font-bold transition-colors"
          >
            Resolve Case
          </button>
          <button
            onClick={() => setCurrentPage('reports')}
            className="px-3 py-1.5 bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/50 text-cyan-300 rounded font-bold transition-colors flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Dossier</span>
          </button>
        </div>
      </div>

      {/* Main Grid: Video Playback & Trajectory (Left 8 Cols) + Telemetry & Timeline (Right 4 Cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Column: Playback & Visual Tracking (8 Cols) */}
        <div className="lg:col-span-8 space-y-4">
          {/* Real evidence image, or the incident camera's current live stream. */}
          <div className="glass-card rounded-xl overflow-hidden flex flex-col font-mono text-xs">
            <div className="flex items-center justify-between px-3 py-2 bg-[#060C14] border-b border-[rgba(255,255,255,0.07)]">
              <div className="flex items-center gap-2 text-cyan-400 font-bold">
                <Camera className="w-4 h-4" />
                <span>EVIDENCE PLAYBACK // {incident.camera} ({incident.cameraId})</span>
              </div>
              <span className="text-[10px] text-slate-400">SYNC TIMESTAMP: 14:32:18.420</span>
            </div>

            {/* Video Canvas Container */}
            <div className="relative aspect-video bg-black overflow-hidden flex items-center justify-center">
              {(incident.snapshot || incident.cameraId === 'CAM-001') && (
                <img
                  src={incident.snapshot || '/api/camera/video_feed'}
                  alt={`Evidence from ${incident.cameraId}`}
                  className="absolute inset-0 w-full h-full object-cover"
                />
              )}
              <div 
                className={`absolute inset-0 w-full h-full ${(incident.snapshot || incident.cameraId === 'CAM-001') ? 'opacity-20' : ''}`}
                style={{
                  backgroundImage: `radial-gradient(ellipse at center, rgba(16, 25, 35, 0.4) 0%, rgba(5, 9, 15, 0.9) 100%), linear-gradient(180deg, #09121a 0%, #0d1a24 45%, #162a38 52%, #0b151e 100%)`,
                }}
              >
                {/* Tactical grid & terrain perspective */}
                <svg className="w-full h-full opacity-35" xmlns="http://www.w3.org/2000/svg">
                  <line x1="0" y1="55%" x2="100%" y2="55%" stroke="#06b6d4" strokeWidth="1" strokeDasharray="4 4" />
                  <line x1="15%" y1="100%" x2="45%" y2="55%" stroke="#243241" strokeWidth="1" />
                  <line x1="85%" y1="100%" x2="55%" y2="55%" stroke="#243241" strokeWidth="1" />
                </svg>
                <div className="absolute inset-0 scanline-overlay opacity-60" />
              </div>

              {/* Virtual Border Demarcation Line */}
              <div className="absolute left-0 right-0 top-[55%] pointer-events-none flex items-center px-6 z-10">
                <div className="h-1 w-full bg-red-500 border-t border-dashed border-red-400 animate-pulse shadow-[0_0_12px_rgba(239,68,68,1)]" />
                <div className="absolute right-6 -top-3.5 bg-red-950 border border-red-500 text-red-400 font-mono text-[9px] px-2 py-0.5 rounded shadow">
                  âš  VIRTUAL BORDER DEMARCATION TRIPWIRE
                </div>
              </div>

              {/* Subject Bounding Box Overlaid */}
              <div className="absolute border-2 border-red-500 bg-red-950/20 shadow-[0_0_20px_rgba(239,68,68,0.5)] rounded w-28 h-48 left-[48%] top-[38%] pointer-events-none">
                <div className="absolute -top-7 left-0 bg-red-950 border border-red-500 text-red-200 px-2 py-0.5 text-[10px] rounded font-mono whitespace-nowrap shadow flex items-center gap-1.5">
                  <span className="font-bold">TARGET BREACH</span>
                  <span>ID: {incident.trackingId}</span>
                  <span className="text-white font-bold">{incident.confidence}%</span>
                </div>
                <div className="absolute -bottom-5 right-0 text-[9px] text-cyan-300 bg-black/80 px-1 rounded font-mono">
                  SPD: 7.4 km/h  ·  DIR: S (182°)
                </div>
              </div>

              {/* Stationary Standby Vehicle Box */}
              <div className="absolute border border-blue-500 bg-blue-950/20 rounded w-36 h-24 left-[18%] top-[58%] pointer-events-none">
                <div className="absolute -top-6 left-0 bg-blue-950 border border-blue-500 text-blue-200 px-1.5 py-0.5 text-[9px] rounded font-mono whitespace-nowrap shadow">
                  STANDBY SUV (V-028)  ·  CONF: 91.2%
                </div>
              </div>

              {/* Watermarks */}
              <div className="absolute top-3 left-3 bg-black/70 px-2 py-1 rounded text-[10px] text-cyan-400 border border-slate-700">
                REC â— EVIDENCE PLAYBACK  ·  FRAME #04821
              </div>
            </div>

            {/* Video Playback Scrubber & Controls */}
            <div className="p-3 bg-[#060C14] border-t border-[rgba(255,255,255,0.07)] space-y-2">
              {/* Scrub Bar */}
              <div className="flex items-center gap-3">
                <span className="text-[10px] text-slate-400 font-mono">14:30:00</span>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={playbackProgress}
                  onChange={e => setPlaybackProgress(Number(e.target.value))}
                  className="w-full accent-cyan-400 cursor-pointer h-1.5 bg-[rgba(255,255,255,0.07)] rounded"
                />
                <span className="text-[10px] text-cyan-400 font-mono font-bold">14:34:00</span>
              </div>

              {/* Control Buttons */}
              <div className="flex items-center justify-between pt-1">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setIsPlaying(!isPlaying)}
                    className="p-1.5 rounded bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/50 text-cyan-300 transition-colors"
                  >
                    {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  </button>
                  <button
                    onClick={() => setPlaybackProgress(0)}
                    className="p-1.5 rounded bg-[rgba(255,255,255,0.07)] hover:bg-[rgba(255,255,255,0.06)] text-slate-300 transition-colors"
                    title="Rewind to Start"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                  <span className="text-[11px] text-slate-400 pl-2">
                    PLAYBACK SPEED:
                  </span>
                  <div className="flex items-center gap-1">
                    {[0.5, 1, 2, 4].map(spd => (
                      <button
                        key={spd}
                        onClick={() => setPlaybackSpeed(spd)}
                        className={`px-1.5 py-0.5 rounded text-[10px] ${
                          playbackSpeed === spd
                            ? 'bg-cyan-950 text-cyan-300 border border-cyan-500/40 font-bold'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>
                </div>

                <div className="text-[11px] text-slate-400">
                  CODEC: <strong className="text-slate-200">HEVC H.265 / 60.0 FPS</strong>
                </div>
              </div>
            </div>
          </div>

          {/* Object Trajectory Map */}
          <div className="glass-card rounded-xl p-4 font-mono text-xs space-y-3">
            <div className="flex items-center justify-between border-b border-[rgba(255,255,255,0.07)] pb-2">
              <div className="flex items-center gap-2 text-slate-100 font-bold">
                <Activity className="w-4 h-4 text-cyan-400" />
                <span className="uppercase tracking-wider">Target Intrusion Trajectory Path</span>
              </div>
              <span className="text-[11px] text-slate-400">WAYPOINTS: 6 RECORDED</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(incident.trajectory || []).length === 0 ? (
                <div className="col-span-3 text-slate-500 text-center py-4">No trajectory waypoints recorded</div>
              ) : (
                (incident.trajectory || []).map((point, index) => (
                  <div key={index} className="p-2.5 rounded bg-[#060C14] border border-[#1E2D3D]">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-cyan-400 font-bold">POINT #{index + 1}</span>
                      <span className="text-slate-400 font-semibold">{point.time}</span>
                    </div>
                    <div className="text-slate-200 font-semibold mt-1 truncate">{point.zone}</div>
                    <div className="text-[10px] text-slate-500 mt-0.5">Coords: X:{point.x}% Y:{point.y}%</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Case Dossier & Visual Tracking Timeline (4 Cols) */}
        <div className="lg:col-span-4 space-y-4">
          {/* Visual Tracking Timeline */}
          <div className="glass-card rounded-xl p-4 font-mono text-xs space-y-3">
            <div className="flex items-center justify-between border-b border-[rgba(255,255,255,0.07)] pb-2">
              <div className="flex items-center gap-2 text-slate-100 font-bold">
                <Clock className="w-4 h-4 text-cyan-400" />
                <span className="uppercase tracking-wider">Visual Tracking Timeline</span>
              </div>
            </div>

            <div className="space-y-4 relative before:absolute before:left-2 before:top-2 before:bottom-2 before:w-px before:bg-[#243241] pt-1">
              {(incident.timeline || []).length === 0 ? (
                <div className="text-slate-500 text-center py-3">No timeline events logged</div>
              ) : (
                (incident.timeline || []).map((item, idx) => (
                  <div key={idx} className="relative pl-6">
                    <span className={`absolute left-1 top-1 w-2.5 h-2.5 rounded-full -translate-x-1/2 ${
                      item.badgeType === 'critical' ? 'bg-red-500 ring-4 ring-red-950' :
                      item.badgeType === 'warning' ? 'bg-amber-400 ring-4 ring-amber-950' :
                      item.badgeType === 'success' ? 'bg-emerald-400 ring-4 ring-emerald-950' :
                      'bg-cyan-400 ring-4 ring-cyan-950'
                    }`} />
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 font-bold">{item.time}</span>
                      <span className="text-[10px] text-slate-500">{item.actor}</span>
                    </div>
                    <div className="text-slate-100 font-semibold text-xs mt-0.5">{item.stage}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">{item.description}</div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Camera Health at Time of Incident */}
          <div className="glass-card rounded-xl p-4 font-mono text-xs space-y-2.5">
            <div className="text-xs font-bold text-slate-200 uppercase tracking-wider pb-2 border-b border-[rgba(255,255,255,0.07)]">
              Sensor Health During Incident
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="bg-[#060C14] p-2 rounded border border-[#1E2D3D]">
                <div className="text-slate-400">Frame Rate:</div>
                <div className="text-emerald-400 font-bold text-sm">{incident.cameraHealth?.fps ?? 30} FPS</div>
              </div>
              <div className="bg-[#060C14] p-2 rounded border border-[#1E2D3D]">
                <div className="text-slate-400">Latency:</div>
                <div className="text-emerald-400 font-bold text-sm">{incident.cameraHealth?.latency ?? '22ms'}</div>
              </div>
              <div className="bg-[#060C14] p-2 rounded border border-[#1E2D3D]">
                <div className="text-slate-400">Signal Strength:</div>
                <div className="text-cyan-400 font-bold text-sm">{incident.cameraHealth?.signal ?? 95}%</div>
              </div>
              <div className="bg-[#060C14] p-2 rounded border border-[#1E2D3D]">
                <div className="text-slate-400">Packet Loss:</div>
                <div className="text-slate-200 font-bold text-sm">{incident.cameraHealth?.packetLoss ?? '0.0%'}</div>
              </div>
            </div>
          </div>

          {/* Operator Case Notes Log */}
          <div className="glass-card rounded-xl p-4 font-mono text-xs space-y-3">
            <div className="text-xs font-bold text-slate-200 uppercase tracking-wider pb-2 border-b border-[rgba(255,255,255,0.07)]">
              Operator Case Log & Dispatches
            </div>

            <div className="space-y-1.5 max-h-36 overflow-y-auto text-[11px] text-slate-300">
              {(incident.operatorNotes || []).length === 0 ? (
                <div className="text-slate-500 text-center py-2">No notes logged yet</div>
              ) : (
                (incident.operatorNotes || []).map((note, index) => (
                  <div key={index} className="p-1.5 rounded bg-[#060C14] border border-[#1E2D3D]">
                    {note}
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleAddNote} className="flex gap-2 pt-1">
              <input
                type="text"
                value={operatorNoteInput}
                onChange={e => setOperatorNoteInput(e.target.value)}
                placeholder="Log operator note..."
                className="flex-1 glass-inset rounded px-2.5 py-1.5 text-slate-200 text-xs focus:outline-none focus:border-cyan-400"
              />
              <button
                type="submit"
                className="p-1.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};

