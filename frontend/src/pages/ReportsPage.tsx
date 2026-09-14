import React, { useState, useEffect } from 'react';
import { 
  FileSpreadsheet, 
  Download, 
  FileText, 
  CheckCircle2, 
  ShieldCheck, 
  Clock, 
  X,
  Activity,
  AlertTriangle,
  Cctv,
  RefreshCw
} from 'lucide-react';
import { api, API_BASE_URL } from '../api/apiClient';

interface ReportStats {
  detection_events: number;
  alerts: number;
  incidents: number;
  cameras: number;
  online_cameras: number;
  generated_at: string;
}

export const ReportsPage: React.FC = () => {
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const [stats, setStats] = useState<ReportStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);

  const fetchStats = async () => {
    setStatsLoading(true);
    try {
      const data = await api.get<ReportStats>('/reports/stats');
      setStats(data);
    } catch (e) {
      console.error('[ReportsPage] Failed to fetch stats:', e);
    } finally {
      setStatsLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  /**
   * Trigger a real file download from the backend endpoint.
   * Uses window.location.href or a hidden anchor to properly download the file.
   */
  const handleDownload = async (endpoint: string, label: string) => {
    setIsError(false);
    setDownloadNotice(`Generating "${label}"  -  preparing download...`);
    try {
      const url = `${API_BASE_URL}${endpoint}`;
      const token = localStorage.getItem('surv_token');
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const response = await fetch(url, { headers });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${await response.text()}`);
      }

      // Extract filename from Content-Disposition header if available
      const disposition = response.headers.get('Content-Disposition') || '';
      const filenameMatch = disposition.match(/filename="?([^"]+)"?/);
      const filename = filenameMatch ? filenameMatch[1] : `${label.replace(/\s+/g, '_')}.csv`;

      const blob = await response.blob();
      const objUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(objUrl);

      setDownloadNotice(`âœ“ "${label}" downloaded successfully.`);
      setTimeout(() => setDownloadNotice(null), 4000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setIsError(true);
      setDownloadNotice(`Export failed: ${msg}`);
      setTimeout(() => { setDownloadNotice(null); setIsError(false); }, 5000);
    }
  };

  const reports = [
    {
      id: 'REP-01',
      title: 'Detection Events Export',
      category: 'AI Detection Data',
      description: `All stored detection events from Camera 1 (local webcam). Includes label, confidence, track ID, anomaly score, and timestamp. ${stats ? `${stats.detection_events.toLocaleString()} records available.` : ''}`,
      endpoint: '/reports/detections.csv',
      format: 'CSV',
      dataCount: stats?.detection_events ?? null,
    },
    {
      id: 'REP-02',
      title: 'Alerts Export',
      category: 'Security Alerts',
      description: `All security alerts stored in the database. Includes severity, type, camera, location, and status. ${stats ? `${stats.alerts} records available.` : ''}`,
      endpoint: '/reports/alerts.csv',
      format: 'CSV',
      dataCount: stats?.alerts ?? null,
    },
    {
      id: 'REP-03',
      title: 'Incidents Export',
      category: 'Incident Records',
      description: `All incident records with full metadata including threat type, severity, tracking ID, and assigned team. ${stats ? `${stats.incidents} records available.` : ''}`,
      endpoint: '/reports/incidents.csv',
      format: 'CSV',
      dataCount: stats?.incidents ?? null,
    },
    {
      id: 'REP-04',
      title: 'Operational Summary Report',
      category: 'System Summary',
      description: 'Plain-text operational summary with live database counts: detections, alerts, incidents, and camera status breakdown.',
      endpoint: '/reports/summary.txt',
      format: 'TXT',
      dataCount: null,
    },
  ];

  return (
    <div className="space-y-4 font-sans select-none">
      {/* Notice Banner */}
      {downloadNotice && (
        <div className={`p-3 border rounded-lg font-mono text-xs flex items-center justify-between animate-in fade-in shadow-lg ${
          isError
            ? 'bg-red-950/90 border-red-400 text-red-300'
            : 'bg-cyan-950/90 border-cyan-400 text-cyan-300'
        }`}>
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{downloadNotice}</span>
          </div>
          <button onClick={() => setDownloadNotice(null)} className="text-cyan-400 hover:text-white ml-4">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header Bar */}
      <div className="glass-card rounded-xl p-4 font-mono text-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg overflow-hidden border border-cyan-500/50 shrink-0 bg-slate-900/60 shadow-[0_0_10px_rgba(6,182,212,0.2)]">
            <img src="/logo.png" alt="Frontier Eye" className="w-full h-full object-cover" />
          </div>
          <div>
            <h2 className="font-bold text-sm text-slate-100 uppercase">
              Mission Reports & Data Export Center
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Real CSV/TXT exports generated from live database records  -  no mock data.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchStats}
            className="px-3 py-1.5 bg-[#060C14] hover:bg-[rgba(255,255,255,0.05)] border border-[rgba(255,255,255,0.07)] text-slate-300 rounded flex items-center gap-1.5 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh Stats</span>
          </button>
        </div>
      </div>

      {/* Live Stats Cards */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 font-mono text-xs">
          <div className="glass-card rounded-xl p-3">
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span className="uppercase tracking-wider text-[10px]">Detection Events</span>
              <Activity className="w-3.5 h-3.5 text-cyan-400" />
            </div>
            <div className="text-2xl font-bold text-cyan-400">{stats.detection_events.toLocaleString()}</div>
            <div className="text-[10px] text-slate-500 mt-1">From CAM-001 webcam</div>
          </div>
          <div className="glass-card rounded-xl p-3">
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span className="uppercase tracking-wider text-[10px]">Alerts</span>
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
            </div>
            <div className="text-2xl font-bold text-amber-400">{stats.alerts}</div>
            <div className="text-[10px] text-slate-500 mt-1">Stored in database</div>
          </div>
          <div className="glass-card rounded-xl p-3">
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span className="uppercase tracking-wider text-[10px]">Incidents</span>
              <ShieldCheck className="w-3.5 h-3.5 text-red-400" />
            </div>
            <div className="text-2xl font-bold text-red-400">{stats.incidents}</div>
            <div className="text-[10px] text-slate-500 mt-1">Stored in database</div>
          </div>
          <div className="glass-card rounded-xl p-3">
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span className="uppercase tracking-wider text-[10px]">Cameras Online</span>
              <Cctv className="w-3.5 h-3.5 text-emerald-400" />
            </div>
            <div className="text-2xl font-bold text-emerald-400">{stats.online_cameras}/{stats.cameras}</div>
            <div className="text-[10px] text-slate-500 mt-1">CAM-001 active</div>
          </div>
        </div>
      )}

      {/* Reports Catalog */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {reports.map(rep => (
          <div 
            key={rep.id} 
            className="bg-[#0A1422] border border-[rgba(255,255,255,0.07)] hover:border-cyan-500/50 rounded-lg p-4 font-mono text-xs flex flex-col justify-between transition-colors group"
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="p-1.5 rounded glass-inset text-cyan-400 group-hover:text-cyan-300">
                    <FileText className="w-4 h-4" />
                  </span>
                  <div>
                    <span className="text-[10px] text-slate-400 uppercase">{rep.category}</span>
                    <h3 className="font-bold text-slate-100 text-sm group-hover:text-cyan-300 transition-colors">
                      {rep.title}
                    </h3>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded glass-inset text-slate-400 text-[10px] shrink-0">
                  {rep.format}
                </span>
              </div>

              <p className="text-[11px] text-slate-400 mt-3 leading-relaxed">
                {rep.description}
              </p>

              {rep.dataCount !== null && (
                <div className="mt-2 text-[10px]">
                  <span className={rep.dataCount === 0 ? 'text-slate-500' : 'text-emerald-400 font-semibold'}>
                    {rep.dataCount === 0
                      ? 'No records yet  -  data will appear once Camera 1 is active.'
                      : `${rep.dataCount.toLocaleString()} records ready for export.`}
                  </span>
                </div>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-[#1C2836] flex items-center justify-end">
              <button
                onClick={() => handleDownload(rep.endpoint, rep.title)}
                disabled={rep.dataCount === 0}
                className={`px-3 py-1.5 rounded border transition-colors flex items-center gap-1.5 font-bold ${
                  rep.dataCount === 0
                    ? 'bg-[#060C14] border-[rgba(255,255,255,0.07)] text-slate-600 cursor-not-allowed'
                    : 'bg-cyan-950 hover:bg-cyan-900 border-cyan-500/40 text-cyan-300 cursor-pointer'
                }`}
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download {rep.format}</span>
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Info Note */}
      <div className="bg-[#060C14] border border-[#1E2D3D] rounded-lg p-3 font-mono text-[11px] text-slate-500">
        <strong className="text-slate-400">Note:</strong> All exports contain only real data from the database.
        Camera 1 (local laptop webcam) is the only active data source.
        Cameras 2 - 10 are offline and generate no data.
        Detection events are stored every {' '}
        <strong className="text-cyan-400">5 seconds</strong> when objects are detected.
      </div>
    </div>
  );
};

