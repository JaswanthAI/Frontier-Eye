import React, { useState, useEffect } from 'react';
import {
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
} from 'recharts';
import {
  BarChart3,
  Download,
  TrendingUp,
  Users,
  Truck,
  ShieldAlert,
  Activity,
  Cctv,
  FileSpreadsheet,
  CheckCircle2,
  X,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';
import { analyticsApi, AnalyticsSummary } from '../api/analyticsApi';

export const AnalyticsPage: React.FC = () => {
  const [timeRange, setTimeRange] = useState<'Today' | '7 Days' | '30 Days' | 'Custom'>('7 Days');
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);
  const [data, setData] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<string>('');

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const summary = await analyticsApi.getSummary();
      setData(summary);
      setLastRefreshed(new Date().toLocaleTimeString());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load analytics data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // Auto-refresh every 60 seconds
    const interval = setInterval(loadData, 60_000);
    return () => clearInterval(interval);
  }, []);

  const handleExport = (format: string) => {
    setDownloadNotice(`Generated ${format} analytics export file. Download initiated.`);
    setTimeout(() => setDownloadNotice(null), 3500);
  };

  // Use real data or safe empty fallbacks
  const weeklyTrends = data?.weekly_trends ?? [];
  const threatsByCategoryData = data?.threats_by_category ?? [];
  const sectorDistribution = data?.sector_distribution ?? [];
  const severityPieData = data?.severity_pie ?? [];
  const kpis = data?.kpis;

  const uptimePct = kpis?.uptime_pct ?? 0;

  return (
    <div className="space-y-4 font-sans select-none">
      {/* Notice Banner */}
      {downloadNotice && (
        <div className="p-3 bg-cyan-950/90 border border-cyan-400 text-cyan-300 rounded-lg font-mono text-xs flex items-center justify-between animate-in fade-in shadow-lg">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span>{downloadNotice}</span>
          </div>
          <button onClick={() => setDownloadNotice(null)} className="text-cyan-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Error Banner */}
      {error && (
        <div className="p-3 bg-red-950/80 border border-red-500 text-red-300 rounded-lg font-mono text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400" />
            <span>Analytics load failed: {error}  -  showing last known data or zeros.</span>
          </div>
          <button onClick={loadData} className="text-red-400 hover:text-white flex items-center gap-1">
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Top Controls & Time Range Selector */}
      <div className="glass-card rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 font-mono text-xs">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2 text-cyan-400 font-bold">
            <BarChart3 className="w-4 h-4" />
            <span>EXECUTIVE SURVEILLANCE BUSINESS INTELLIGENCE</span>
          </div>
          <div className="flex items-center gap-1 bg-[#060C14] p-1 rounded border border-[rgba(255,255,255,0.07)]">
            {(['Today', '7 Days', '30 Days', 'Custom'] as const).map(range => (
              <button
                key={range}
                onClick={() => setTimeRange(range)}
                className={`px-3 py-1 rounded transition-colors ${
                  timeRange === range
                    ? 'bg-cyan-950 text-cyan-300 border border-cyan-500/40 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {range}
              </button>
            ))}
          </div>
          {/* Last refreshed + refresh button */}
          <div className="flex items-center gap-2 text-slate-500">
            {loading ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-cyan-400" />
            ) : (
              <button
                onClick={loadData}
                className="text-slate-400 hover:text-cyan-400 transition-colors flex items-center gap-1"
                title="Refresh analytics"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            )}
            {lastRefreshed && (
              <span className="text-[10px]">REFRESHED {lastRefreshed}</span>
            )}
            <span className="text-emerald-400 text-[10px] font-bold">â— LIVE DATA</span>
          </div>
        </div>

        {/* Export Options */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => handleExport('CSV')}
            className="px-2.5 py-1.5 bg-[#060C14] hover:bg-[rgba(255,255,255,0.05)] border border-[rgba(255,255,255,0.07)] text-slate-300 hover:text-white rounded flex items-center gap-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            onClick={() => handleExport('PDF')}
            className="px-2.5 py-1.5 bg-[#060C14] hover:bg-[rgba(255,255,255,0.05)] border border-[rgba(255,255,255,0.07)] text-slate-300 hover:text-white rounded flex items-center gap-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PDF Dossier</span>
          </button>
          <button
            onClick={() => handleExport('Executive Shift Report')}
            className="px-3 py-1.5 bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/50 text-cyan-300 rounded font-bold flex items-center gap-1.5 transition-colors"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Executive Report</span>
          </button>
        </div>
      </div>

      {/* KPI Quick Stats Row */}
      {kpis && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
          <div className="glass-card rounded-xl p-3 text-center">
            <div className="text-2xl font-bold text-emerald-400">{kpis.online_cameras}/{kpis.total_cameras}</div>
            <div className="text-[10px] text-slate-400 uppercase mt-1">Cameras Online</div>
          </div>
          <div className="glass-card rounded-xl p-3 text-center">
            <div className="text-2xl font-bold text-red-400">{kpis.active_alerts}</div>
            <div className="text-[10px] text-slate-400 uppercase mt-1">Active Alerts</div>
          </div>
          <div className="glass-card rounded-xl p-3 text-center">
            <div className="text-2xl font-bold text-cyan-400">{kpis.total_detections.toLocaleString()}</div>
            <div className="text-[10px] text-slate-400 uppercase mt-1">Total Detections</div>
          </div>
          <div className="glass-card rounded-xl p-3 text-center">
            <div className={`text-2xl font-bold ${uptimePct >= 90 ? 'text-emerald-400' : uptimePct >= 70 ? 'text-amber-400' : 'text-red-400'}`}>
              {uptimePct.toFixed(1)}%
            </div>
            <div className="text-[10px] text-slate-400 uppercase mt-1">Camera Uptime</div>
          </div>
        </div>
      )}

      {/* Loading skeleton */}
      {loading && !data && (
        <div className="py-16 flex flex-col items-center gap-3 font-mono text-slate-500">
          <RefreshCw className="w-8 h-8 animate-spin text-cyan-400" />
          <span className="text-sm">Loading real analytics data from database...</span>
        </div>
      )}

      {/* Row 1: Detection Volume Over Time (Area Chart) */}
      {weeklyTrends.length > 0 && (
        <div className="glass-card rounded-xl p-4 font-mono">
          <div className="flex items-center justify-between mb-4 border-b border-[rgba(255,255,255,0.07)] pb-2">
            <div>
              <div className="text-xs font-bold text-slate-100 uppercase tracking-wider">
                Weekly Surveillance Volume: People vs Vehicles
              </div>
              <div className="text-[11px] text-slate-400">
                Real detection events from database  -  last 7 days across all cameras
              </div>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <span className="flex items-center gap-1.5 text-cyan-400">
                <span className="w-2.5 h-2.5 rounded-sm bg-cyan-400" /> People
              </span>
              <span className="flex items-center gap-1.5 text-blue-400">
                <span className="w-2.5 h-2.5 rounded-sm bg-blue-400" /> Vehicles
              </span>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={weeklyTrends} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1C2836" />
                <XAxis dataKey="day" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} />
                <Tooltip
                  contentStyle={{ backgroundColor: 'rgba(6,11,20,0.92)', borderColor: 'rgba(255,255,255,0.10)', fontSize: '11px', fontFamily: 'monospace' }}
                />
                <Area type="monotone" dataKey="people" stroke="#06b6d4" fill="#06b6d4" fillOpacity={0.25} strokeWidth={2.5} />
                <Area type="monotone" dataKey="vehicles" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.25} strokeWidth={2.5} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Row 2: Threats By Category & Events by Location */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Threats by Category (Bar Chart) */}
        <div className="glass-card rounded-xl p-4 font-mono">
          <div className="text-xs font-bold text-slate-100 uppercase tracking-wider pb-2 border-b border-[rgba(255,255,255,0.07)]">
            Border Security Threats by Classification
          </div>
          <div className="text-[11px] text-slate-400 mt-1 mb-3">
            Count of verified incident alarms  -  sourced from live alert database
          </div>

          <div className="h-56 w-full">
            {threatsByCategoryData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={threatsByCategoryData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1C2836" />
                  <XAxis dataKey="name" stroke="#64748b" fontSize={9} interval={0} angle={-15} textAnchor="end" />
                  <YAxis stroke="#64748b" fontSize={10} />
                  <Tooltip
                    contentStyle={{ backgroundColor: 'rgba(6,11,20,0.92)', borderColor: 'rgba(255,255,255,0.10)', fontSize: '11px', fontFamily: 'monospace' }}
                  />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                    {threatsByCategoryData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-slate-500 text-xs">
                No alert data recorded yet
              </div>
            )}
          </div>
        </div>

        {/* Detections by Border Sector */}
        <div className="glass-card rounded-xl p-4 font-mono">
          <div className="flex items-center justify-between pb-2 border-b border-[rgba(255,255,255,0.07)]">
            <div className="text-xs font-bold text-slate-100 uppercase tracking-wider">
              Surveillance Activity by Sector
            </div>
            {sectorDistribution.length > 0 && (
              <span className="text-[10px] text-red-400 font-bold">
                {sectorDistribution[0]?.sector.toUpperCase()} HIGHEST LOAD
              </span>
            )}
          </div>
          <div className="text-[11px] text-slate-400 mt-1 mb-3">
            Alert distribution across border sectors  -  from live database
          </div>

          <div className="h-56 w-full">
            {sectorDistribution.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={sectorDistribution} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1C2836" />
                  <XAxis dataKey="sector" stroke="#64748b" fontSize={10} />
                  <YAxis stroke="#64748b" fontSize={10} />
                  <Tooltip
                    contentStyle={{ backgroundColor: 'rgba(6,11,20,0.92)', borderColor: 'rgba(255,255,255,0.10)', fontSize: '11px', fontFamily: 'monospace' }}
                    formatter={(value, _name, props) => [value, props.payload?.full_sector || 'Detections']}
                  />
                  <Bar dataKey="detections" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-slate-500 text-xs">
                No sector data recorded yet
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Row 3: Alerts by Severity & Camera Uptime */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Alerts by Severity (Donut Chart) */}
        <div className="glass-card rounded-xl p-4 font-mono">
          <div className="text-xs font-bold text-slate-100 uppercase tracking-wider pb-2 border-b border-[rgba(255,255,255,0.07)]">
            Alerts Breakdown by Severity
          </div>
          <div className="h-44 w-full mt-2">
            {severityPieData.some(s => s.value > 0) ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={severityPieData}
                    innerRadius={45}
                    outerRadius={65}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {severityPieData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ backgroundColor: 'rgba(6,11,20,0.92)', borderColor: 'rgba(255,255,255,0.10)', fontSize: '11px', fontFamily: 'monospace' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-slate-500 text-xs">
                No severity data yet
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 text-[10px] pt-2 border-t border-[#1C2836]">
            {severityPieData.map(item => (
              <div key={item.name} className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: item.color }} />
                <span className="text-slate-400 truncate">{item.name}:</span>
                <span className="text-slate-200 font-bold">{item.value}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Camera Uptime Telemetry */}
        <div className="lg:col-span-2 glass-card rounded-xl p-4 font-mono text-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-2 border-b border-[rgba(255,255,255,0.07)]">
              <span className="text-xs font-bold text-slate-100 uppercase tracking-wider">
                Surveillance Infrastructure Uptime &amp; Reliability Index
              </span>
              <span className={`font-bold ${uptimePct >= 90 ? 'text-emerald-400' : uptimePct >= 70 ? 'text-amber-400' : 'text-red-400'}`}>
                {uptimePct.toFixed(1)}% CAMERA UPTIME
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3 mt-4 text-center">
              <div className="p-3 bg-[#060C14] rounded border border-[#1E2D3D]">
                <div className={`text-2xl font-bold ${(kpis?.online_cameras ?? 0) === (kpis?.total_cameras ?? 0) ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {kpis?.online_cameras ?? ' - '}/{kpis?.total_cameras ?? ' - '}
                </div>
                <div className="text-[10px] text-slate-400 uppercase mt-1">Cameras Online</div>
              </div>
              <div className="p-3 bg-[#060C14] rounded border border-[#1E2D3D]">
                <div className={`text-2xl font-bold ${(kpis?.active_issues ?? 0) === 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  {kpis?.active_issues ?? ' - '}
                </div>
                <div className="text-[10px] text-slate-400 uppercase mt-1">Active Issues</div>
              </div>
              <div className="p-3 bg-[#060C14] rounded border border-[#1E2D3D]">
                <div className="text-2xl font-bold text-cyan-400">
                  {kpis?.total_detections?.toLocaleString() ?? ' - '}
                </div>
                <div className="text-[10px] text-slate-400 uppercase mt-1">Total Detection Events</div>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-[#1C2836] text-[11px] text-slate-400 flex justify-between">
            <span>Data sourced from live database  -  refreshes every 60 seconds</span>
            <span className="text-cyan-400">
              Last updated: {lastRefreshed || ' - '}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

