import React, { useState, useEffect } from 'react';
import { useSurveillance } from '../context/SurveillanceContext';
import { infrastructureApi } from '../api/infrastructureApi';
import { InfrastructureIssue } from '../types/incident';
import { mockStorageStats, mockAvailabilityOverTime } from '../data/mockIncidents';
import { 
  Activity, 
  WifiOff, 
  EyeOff, 
  AlertOctagon, 
  HardDrive, 
  Network, 
  Gauge, 
  CheckCircle, 
  RotateCw,
  Wrench,
  Clock,
  Server,
  Loader2
} from 'lucide-react';
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  Tooltip, 
  ResponsiveContainer,
  CartesianGrid 
} from 'recharts';

export const InfrastructureHealthPage: React.FC = () => {
  const { restartCamera } = useSurveillance();
  const [issues, setIssues] = useState<InfrastructureIssue[]>([]);
  const [loading, setLoading] = useState(true);
  const [dispatchedId, setDispatchedId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    infrastructureApi.list().then(data => {
      if (!cancelled) { setIssues(data); setLoading(false); }
    }).catch(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const handleDispatch = async (id: string) => {
    setDispatchedId(id);
    setIssues(prev => prev.map(issue => issue.id === id ? { ...issue, status: 'Investigating' } : issue));
    try { await infrastructureApi.updateStatus(id, 'Investigating'); } catch { /* silent */ }
    setTimeout(() => setDispatchedId(null), 3000);
  };

  const cards = [
    { title: 'Signal Loss / Power Disconnect', count: issues.filter(i => i.severity === 'Critical' && (i.issue || '').toLowerCase().includes('signal')).length || issues.filter(i => i.severity === 'Critical').length, severity: 'Critical', icon: WifiOff, color: 'text-red-400 border-red-500/40 bg-red-950/20' },
    { title: 'Camera Disconnections', count: issues.filter(i => i.status === 'Active' && i.severity === 'Critical').length, severity: 'Critical', icon: Network, color: 'text-red-400 border-red-500/40 bg-red-950/20' },
    { title: 'Optical Lens Blockage', count: issues.filter(i => (i.issue || '').toLowerCase().includes('obstruct') || (i.issue || '').toLowerCase().includes('block')).length, severity: 'High', icon: EyeOff, color: 'text-amber-400 border-amber-500/40 bg-amber-950/20' },
    { title: 'Suspected Physical Damage', count: issues.filter(i => (i.issue || '').toLowerCase().includes('damage')).length, severity: 'Critical', icon: AlertOctagon, color: 'text-red-400 border-red-500/40 bg-red-950/20' },
    { title: 'Low Video Quality / Bitrate', count: issues.filter(i => i.severity === 'Medium').length, severity: 'Medium', icon: Activity, color: 'text-amber-400 border-amber-500/40 bg-amber-950/20' },
    { title: 'High Network Latency (>150ms)', count: issues.filter(i => (i.issue || '').toLowerCase().includes('packet') || (i.issue || '').toLowerCase().includes('latency')).length, severity: 'Medium', icon: Gauge, color: 'text-cyan-400 border-cyan-500/40 bg-cyan-950/20' },
    { title: 'FPS Degradation (<15 FPS)', count: issues.filter(i => (i.issue || '').toLowerCase().includes('fps') || (i.issue || '').toLowerCase().includes('frame')).length, severity: 'Medium', icon: Activity, color: 'text-cyan-400 border-cyan-500/40 bg-cyan-950/20' },
    { title: 'Storage System Array', count: '90 Days', severity: 'Optimal', icon: HardDrive, color: 'text-emerald-400 border-emerald-500/40 bg-emerald-950/20' },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 font-mono text-slate-400">
        <Loader2 className="w-6 h-6 animate-spin mr-3 text-cyan-400" />
        Loading infrastructure health from backend...
      </div>
    );
  }


  return (
    <div className="space-y-4 font-sans select-none">
      {/* Top 8 Health Indicator Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {cards.map((c, i) => {
          const Icon = c.icon;
          return (
            <div key={i} className={`p-3 rounded-lg border font-mono ${c.color}`}>
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-slate-300 font-semibold">{c.title}</span>
                <Icon className="w-4 h-4 shrink-0" />
              </div>
              <div className="mt-2 text-2xl font-bold tracking-tight">
                {c.count}
              </div>
              <div className="text-[10px] opacity-80 mt-0.5">
                STATUS: {c.severity.toUpperCase()}
              </div>
            </div>
          );
        })}
      </div>

      {/* Main Grid: Availability Chart & Storage Array Status */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Availability Over Time (2 Cols) */}
        <div className="lg:col-span-2 glass-card rounded-xl p-4 font-mono">
          <div className="flex items-center justify-between mb-4 border-b border-[rgba(255,255,255,0.07)] pb-2">
            <div>
              <div className="text-xs font-bold text-slate-100 uppercase tracking-wider">
                Surveillance Network Availability Over Time
              </div>
              <div className="text-[11px] text-slate-400">
                Continuous optical node heartbeat monitoring (Past 24 Hours)
              </div>
            </div>
            <div className="text-right">
              <div className="text-2xl font-bold text-emerald-400">98.4%</div>
              <div className="text-[10px] text-slate-500">AVERAGE AVAILABILITY</div>
            </div>
          </div>

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={mockAvailabilityOverTime} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1C2836" />
                <XAxis dataKey="time" stroke="#64748b" fontSize={10} />
                <YAxis domain={[97.5, 100]} stroke="#64748b" fontSize={10} tickFormatter={val => `${val}%`} />
                <Tooltip 
                  contentStyle={{ backgroundColor: 'rgba(6,11,20,0.92)', borderColor: 'rgba(255,255,255,0.10)', fontSize: '11px', fontFamily: 'monospace' }}
                  formatter={(value: any) => [`${value}%`, 'Availability']}
                />
                <Line type="monotone" dataKey="availability" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3, fill: '#10b981' }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Video Storage Array Status (1 Col) */}
        <div className="glass-card rounded-xl p-4 font-mono text-xs space-y-3.5">
          <div className="flex items-center justify-between border-b border-[rgba(255,255,255,0.07)] pb-2">
            <div className="flex items-center gap-2 text-cyan-400 font-bold">
              <Server className="w-4 h-4" />
              <span>NVR SAN STORAGE ARRAY</span>
            </div>
            <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-950 text-emerald-400 border border-emerald-800">
              OPTIMAL
            </span>
          </div>

          {/* Storage Capacity Bar */}
          <div>
            <div className="flex justify-between text-[11px] text-slate-300 mb-1">
              <span>Used: {mockStorageStats.usedCapacityTB} TB</span>
              <span>Total: {mockStorageStats.totalCapacityTB} TB</span>
            </div>
            <div className="w-full h-3 bg-[#060C14] rounded-full overflow-hidden border border-[rgba(255,255,255,0.07)]">
              <div 
                className="h-full bg-cyan-500 rounded-full transition-all"
                style={{ width: `${(mockStorageStats.usedCapacityTB / mockStorageStats.totalCapacityTB) * 100}%` }}
              />
            </div>
            <div className="flex justify-between text-[10px] text-slate-400 mt-1">
              <span>76.6% Utilization</span>
              <span>112 TB Free Space</span>
            </div>
          </div>

          <div className="space-y-2 text-slate-300 pt-1">
            <div className="flex justify-between">
              <span className="text-slate-400">Retention Policy:</span>
              <span className="text-slate-100 font-semibold">{mockStorageStats.retentionDays} Days Continuous</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Days Stored:</span>
              <span className="text-cyan-400">{mockStorageStats.daysRecorded} Days</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Drive Array Health:</span>
              <span className="text-emerald-400">{mockStorageStats.healthyDrives}/{mockStorageStats.totalDrives} Drives OK</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Array Configuration:</span>
              <span className="text-slate-200">RAID-6 Double Parity</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Ingest Write Bitrate:</span>
              <span className="text-cyan-400">{mockStorageStats.writeBitrateMbps} Mbps</span>
            </div>
          </div>
        </div>
      </div>

      {/* Active Infrastructure Issues Table */}
      <div className="glass-card rounded-xl p-4 font-mono text-xs">
        <div className="flex items-center justify-between pb-3 border-b border-[rgba(255,255,255,0.07)] mb-2">
          <div className="flex items-center gap-2 text-slate-100 font-bold">
            <Wrench className="w-4 h-4 text-amber-400" />
            <span className="uppercase tracking-wider">Active Hardware Incidents & Faults</span>
          </div>
          <span className="text-[11px] text-slate-400">
            {issues.filter(i => i.status === 'Active').length} UNRESOLVED ISSUES
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#060C14] border-b border-[rgba(255,255,255,0.07)] text-[10px] text-slate-400 uppercase">
                <th className="py-2.5 px-3">Camera</th>
                <th className="py-2.5 px-3">Sector</th>
                <th className="py-2.5 px-3">Issue Detected</th>
                <th className="py-2.5 px-3">Severity</th>
                <th className="py-2.5 px-3">Detected At</th>
                <th className="py-2.5 px-3">Duration</th>
                <th className="py-2.5 px-3">Impact</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#182330]">
              {issues.map(iss => (
                <tr key={iss.id} className="hover:bg-[rgba(255,255,255,0.04)] transition-colors">
                  <td className="py-2.5 px-3 font-bold text-cyan-400 whitespace-nowrap">
                    {iss.cameraId}
                  </td>
                  <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
                    {(iss.sector || 'Unknown').split(' - ')[0]}
                  </td>
                  <td className="py-2.5 px-3 font-semibold text-slate-100">
                    {iss.issue}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                      iss.severity === 'Critical' ? 'bg-red-950 text-red-400 border border-red-800' :
                      iss.severity === 'High' ? 'bg-amber-950 text-amber-400 border border-amber-800' :
                      'bg-cyan-950 text-cyan-400 border border-cyan-800'
                    }`}>
                      {iss.severity}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-slate-400 whitespace-nowrap">{iss.detectedAt}</td>
                  <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">{iss.duration}</td>
                  <td className="py-2.5 px-3 text-slate-400">{iss.impact}</td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span className={`px-2 py-0.5 rounded text-[10px] ${
                      iss.status === 'Active' ? 'bg-red-950/60 text-red-400 font-bold' :
                      iss.status === 'Investigating' ? 'bg-amber-950/60 text-amber-400 font-bold' :
                      'bg-emerald-950/60 text-emerald-400'
                    }`}>
                      {iss.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    {iss.status === 'Active' ? (
                      <button
                        onClick={() => handleDispatch(iss.id)}
                        className="px-2 py-1 bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/40 text-cyan-300 rounded text-[10px] transition-colors"
                      >
                        {dispatchedId === iss.id ? 'Dispatching...' : 'Dispatch Field Tech'}
                      </button>
                    ) : (
                      <span className="text-[10px] text-slate-500 font-semibold">In Progress</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

