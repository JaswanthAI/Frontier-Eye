import React, { useState, useEffect, useRef } from 'react';
import { useSurveillance } from '../../context/SurveillanceContext';
import { Search, X, Camera, AlertTriangle, Shield, MapPin, Eye, FileText } from 'lucide-react';

export const GlobalSearchModal: React.FC = () => {
  const {
    isSearchOpen,
    setIsSearchOpen,
    cameras,
    alerts,
    setCurrentPage,
    setSelectedCamera,
    setSelectedIncidentId,
  } = useSurveillance();

  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isSearchOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
    } else {
      setQuery('');
    }
  }, [isSearchOpen]);

  if (!isSearchOpen) return null;

  const q = query.toLowerCase().trim();

  const matchedCameras = cameras.filter(
    c => (c.id || '').toLowerCase().includes(q) || 
         (c.name || '').toLowerCase().includes(q) || 
         (c.location || '').toLowerCase().includes(q) || 
         (c.sector || '').toLowerCase().includes(q)
  ).slice(0, 5);

  const matchedAlerts = alerts.filter(
    a => (a.id || '').toLowerCase().includes(q) || 
         (a.alertType || '').toLowerCase().includes(q) || 
         (a.camera || '').toLowerCase().includes(q) || 
         (a.trackingId ? a.trackingId.toLowerCase().includes(q) : false)
  ).slice(0, 4);

  const navigationMatches = [
    { title: 'Live Surveillance Grid', page: 'surveillance', icon: Camera },
    { title: 'Border Monitoring Tactical Map', page: 'border-map', icon: MapPin },
    { title: 'Camera Management (128 Units)', page: 'cameras', icon: Eye },
    { title: 'AI Detection Engine', page: 'ai-detection', icon: Shield },
    { title: 'Video Enhancement Workbench', page: 'video-enhancement', icon: Eye },
    { title: 'Person Matching Search', page: 'person-matching', icon: Shield },
    { title: 'Incident Investigation Case INC-2026-00421', page: 'incident-investigation', icon: AlertTriangle },
    { title: 'Infrastructure Health & Telemetry', page: 'infrastructure', icon: AlertTriangle },
    { title: 'Analytics & Trends', page: 'analytics', icon: FileText },
  ].filter(n => !q || n.title.toLowerCase().includes(q)).slice(0, 4);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-black/80 backdrop-blur-sm p-4">
      <div 
        className="w-full max-w-2xl glass-card rounded-xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        onClick={e => e.stopPropagation()}
      >
        {/* Search Input Bar */}
        <div className="flex items-center px-4 py-3.5 border-b border-[rgba(255,255,255,0.07)] bg-[#060C14]">
          <Search className="w-5 h-5 text-cyan-400 mr-3 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search cameras (e.g. CAM-024), alerts, tracking IDs (P-1042), sectors, views..."
            className="w-full bg-transparent text-sm text-slate-100 placeholder-slate-500 focus:outline-none font-mono"
          />
          {query && (
            <button onClick={() => setQuery('')} className="text-slate-400 hover:text-white mr-2">
              <X className="w-4 h-4" />
            </button>
          )}
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono text-slate-400 bg-[rgba(255,255,255,0.07)] border border-[rgba(255,255,255,0.07)] rounded">
            ESC
          </kbd>
        </div>

        {/* Results List */}
        <div className="max-h-[60vh] overflow-y-auto p-3 space-y-4">
          {/* Quick Navigation */}
          {navigationMatches.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[11px] font-mono uppercase tracking-wider text-slate-400">
                Navigation & Systems
              </div>
              <div className="space-y-1">
                {navigationMatches.map((item, idx) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={idx}
                      onClick={() => {
                        setCurrentPage(item.page as any);
                        setIsSearchOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 text-left rounded hover:bg-[rgba(255,255,255,0.05)] text-sm text-slate-200 transition-colors group"
                    >
                      <div className="flex items-center gap-2.5">
                        <Icon className="w-4 h-4 text-cyan-400 group-hover:text-cyan-300" />
                        <span>{item.title}</span>
                      </div>
                      <span className="text-xs font-mono text-slate-500 group-hover:text-cyan-400">Jump â†’</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Cameras Match */}
          {matchedCameras.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[11px] font-mono uppercase tracking-wider text-slate-400">
                Surveillance Cameras ({matchedCameras.length})
              </div>
              <div className="space-y-1">
                {matchedCameras.map(cam => (
                  <button
                    key={cam.id}
                    onClick={() => {
                      setSelectedCamera(cam);
                      setCurrentPage('surveillance');
                      setIsSearchOpen(false);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 text-left rounded hover:bg-[rgba(255,255,255,0.05)] text-sm text-slate-200 transition-colors"
                  >
                    <div className="flex items-center gap-2.5">
                      <Camera className="w-4 h-4 text-slate-400" />
                      <div>
                        <div className="font-mono text-xs font-semibold text-cyan-400">{cam.id} - {cam.name}</div>
                        <div className="text-[11px] text-slate-400">{cam.location}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-xs font-mono">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] ${
                        cam.status === 'ONLINE' ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' : 'bg-red-950 text-red-400 border border-red-800'
                      }`}>
                        {cam.status}
                      </span>
                      <span className="text-slate-500">{cam.fps} FPS</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Alerts Match */}
          {matchedAlerts.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[11px] font-mono uppercase tracking-wider text-slate-400">
                Active Alerts & Threats ({matchedAlerts.length})
              </div>
              <div className="space-y-1">
                {matchedAlerts.map(alert => (
                  <button
                    key={alert.id}
                    onClick={() => {
                      setSelectedIncidentId('INC-2026-00421');
                      setCurrentPage('incident-investigation');
                      setIsSearchOpen(false);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 text-left rounded hover:bg-[rgba(255,255,255,0.05)] text-sm text-slate-200 transition-colors"
                  >
                    <div className="flex items-center gap-2.5">
                      <AlertTriangle className={`w-4 h-4 ${alert.severity === 'CRITICAL' ? 'text-red-400' : 'text-amber-400'}`} />
                      <div>
                        <div className="font-mono text-xs font-semibold text-red-400">{alert.id}  ·  {alert.alertType}</div>
                        <div className="text-[11px] text-slate-400">{alert.camera}  ·  {alert.location}</div>
                      </div>
                    </div>
                    <div className="text-xs font-mono text-slate-400">
                      {alert.timestamp}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {navigationMatches.length === 0 && matchedCameras.length === 0 && matchedAlerts.length === 0 && (
            <div className="py-8 text-center text-sm font-mono text-slate-500">
              No matching surveillance records found for "{query}"
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-4 py-2 border-t border-[rgba(255,255,255,0.07)] bg-[#060C14] flex items-center justify-between text-[11px] font-mono text-slate-500">
          <div className="flex items-center gap-3">
            <span>â†‘â†“ Navigate</span>
            <span>â†µ Select</span>
            <span>ESC Close</span>
          </div>
          <span className="text-cyan-400">SYSTEM SECURE L4</span>
        </div>
      </div>
      <div className="fixed inset-0 -z-10" onClick={() => setIsSearchOpen(false)} />
    </div>
  );
};

