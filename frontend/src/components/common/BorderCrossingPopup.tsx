import React from 'react';
import { ShieldAlert, X, ExternalLink, Volume2 } from 'lucide-react';
import { useSurveillance } from '../../context/SurveillanceContext';

export const BorderCrossingPopup: React.FC = () => {
  const {
    activeCrossingThreat,
    dismissCrossingThreat,
    notificationsEnabled,
    setCurrentPage,
  } = useSurveillance();

  if (!notificationsEnabled || !activeCrossingThreat) {
    return null;
  }

  const {
    camera = 'CAM-001',
    trackingId = 'N/A',
    direction = 'BORDER A → BORDER B',
    severity = 'HIGH',
    timestamp = new Date().toLocaleTimeString(),
    snapshotUrl,
  } = activeCrossingThreat;

  const isFaceMatch = direction.startsWith('FACE MATCH:');

  const handleInvestigate = () => {
    dismissCrossingThreat();
    setCurrentPage('alerts');
  };

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="fixed top-16 right-5 z-50 w-96 rounded-xl border border-red-500/50 bg-slate-900/95 p-4 shadow-2xl backdrop-blur-md transition-all duration-300 animate-in"
      style={{
        boxShadow: '0 10px 40px -10px rgba(239, 68, 68, 0.4), 0 0 0 1px rgba(239, 68, 68, 0.3)',
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-500/20 text-red-400 animate-pulse">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xs font-mono font-bold tracking-wider text-red-400 uppercase">
              {isFaceMatch ? 'PERSON OF INTEREST MATCH' : 'BORDER CROSSING DETECTED'}
            </div>
            <div className="text-[11px] text-slate-400">
              {isFaceMatch ? 'Registered-person recognition alert' : 'Perimeter Breach Telemetry Alert'}
            </div>
          </div>
        </div>

        <button
          id="dismiss-crossing-popup"
          onClick={dismissCrossingThreat}
          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200 transition-colors"
          title="Dismiss Alert"
          aria-label="Dismiss Alert"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-slate-950/60 p-2.5 text-xs font-mono border border-slate-800/80">
        <div>
          <span className="text-slate-400">Camera:</span>{' '}
          <span className="font-semibold text-cyan-400">{camera}</span>
        </div>
        <div>
          <span className="text-slate-400">Track ID:</span>{' '}
          <span className="font-semibold text-amber-400">#{trackingId}</span>
        </div>
        <div className="col-span-2">
          <span className="text-slate-400">{isFaceMatch ? 'Match:' : 'Direction:'}</span>{' '}
          <span className="font-bold text-red-400">{direction}</span>
        </div>
        <div>
          <span className="text-slate-400">Severity:</span>{' '}
          <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-bold bg-red-500/20 text-red-400 border border-red-500/30">
            {severity}
          </span>
        </div>
        <div>
          <span className="text-slate-400">Time:</span>{' '}
          <span className="text-slate-300">{timestamp}</span>
        </div>
      </div>

      {snapshotUrl && (
        <div className="mt-2.5 overflow-hidden rounded border border-slate-800/80 max-h-24 bg-black flex items-center justify-center">
          <img
            src={snapshotUrl.startsWith('http') ? snapshotUrl : `/api${snapshotUrl}`}
            alt="Border Crossing Snapshot"
            className="w-full h-full object-cover"
            onError={(e) => {
              (e.target as HTMLElement).style.display = 'none';
            }}
          />
        </div>
      )}

      <div className="mt-3 flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
        <span className="flex items-center gap-1 text-[11px] text-red-400/90 font-medium">
          <Volume2 className="h-3.5 w-3.5 animate-pulse" /> Alarm Active
        </span>
        <button
          onClick={handleInvestigate}
          className="flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1 text-xs font-semibold text-white hover:bg-red-500 transition-colors"
        >
          <span>Investigate</span>
          <ExternalLink className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
};
