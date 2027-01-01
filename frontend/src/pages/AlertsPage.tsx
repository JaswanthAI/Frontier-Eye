import React, { useState } from 'react';
import { useSurveillance } from '../context/SurveillanceContext';
import { Alert, AlertSeverity, AlertStatus, AlertType } from '../types/alert';
import { 
  BellRing, 
  ShieldAlert, 
  AlertTriangle, 
  CheckCircle2, 
  Search, 
  Filter, 
  Eye, 
  MapPin, 
  FileSearch, 
  Check, 
  X, 
  Radio, 
  ArrowRight, 
  UserCheck 
} from 'lucide-react';
import { formatMilitaryDate, formatTimeAgo } from '../utils/dateFormatter';

export const AlertsPage: React.FC = () => {
  const { 
    alerts, 
    acknowledgeAlert, 
    resolveAlert, 
    setCurrentPage, 
    setSelectedIncidentId,
    setSelectedCamera,
    cameras 
  } = useSurveillance();

  const [severityFilter, setSeverityFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [search, setSearch] = useState<string>('');
  const [pendingActionId, setPendingActionId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const runAlertAction = async (id: string, action: (alertId: string) => Promise<void>) => {
    setPendingActionId(id);
    setActionError(null);
    try {
      await action(id);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'The alert update failed.');
    } finally {
      setPendingActionId(null);
    }
  };

  const filteredAlerts = alerts.filter(a => {
    if (severityFilter !== 'ALL' && a.severity !== severityFilter) return false;
    if (statusFilter === 'ACTIVE' && a.status === 'RESOLVED') return false;
    if (statusFilter === 'RESOLVED' && a.status !== 'RESOLVED') return false;
    if (search.trim()) {
      const q = search.toLowerCase().trim();
      return (
        (a.id || '').toLowerCase().includes(q) ||
        (a.alertType || '').toLowerCase().includes(q) ||
        (a.camera || '').toLowerCase().includes(q) ||
        (a.location || '').toLowerCase().includes(q) ||
        (a.trackingId ? a.trackingId.toLowerCase().includes(q) : false)
      );
    }
    return true;
  });

  const getSeverityBadge = (sev: AlertSeverity) => {
    switch (sev) {
      case 'CRITICAL':
        return 'bg-red-950/80 text-red-400 border-red-500 shadow-[0_0_8px_rgba(239,68,68,0.3)] animate-pulse';
      case 'HIGH':
        return 'bg-red-950/50 text-red-400 border-red-800';
      case 'MEDIUM':
        return 'bg-amber-950/60 text-amber-400 border-amber-800';
      case 'LOW':
        return 'bg-cyan-950/60 text-cyan-400 border-cyan-800';
    }
  };

  const getStatusBadge = (status: AlertStatus) => {
    switch (status) {
      case 'ACTIVE':
        return 'bg-red-950/80 text-red-400 border-red-800 font-bold';
      case 'ACKNOWLEDGED':
        return 'bg-amber-950/80 text-amber-400 border-amber-800';
      case 'INVESTIGATING':
        return 'bg-blue-950/80 text-blue-400 border-blue-800';
      case 'RESOLVED':
        return 'bg-emerald-950/80 text-emerald-400 border-emerald-800';
    }
  };

  return (
    <div className="space-y-4 font-sans select-none">
      {actionError && <div role="alert" className="rounded border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-300">{actionError}</div>}
      {/* Top Banner Triage Controls */}
      <div className="glass-card rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 font-mono text-xs">
        <div className="flex flex-wrap items-center gap-2">
          {/* Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search alert type, camera, ID (P-1042)..."
              className="glass-inset rounded pl-8 pr-3 py-1.5 text-slate-200 text-xs focus:outline-none focus:border-cyan-400 w-56 sm:w-64"
            />
          </div>

          {/* Severity Filters */}
          <div className="flex items-center gap-1 bg-[#060C14] p-1 rounded border border-[rgba(255,255,255,0.07)]">
            {['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map(sev => (
              <button
                key={sev}
                onClick={() => setSeverityFilter(sev)}
                className={`px-2 py-0.5 rounded text-[11px] font-bold transition-all ${
                  severityFilter === sev
                    ? 'bg-cyan-950 text-cyan-300 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {sev}
              </button>
            ))}
          </div>

          {/* Status Filters */}
          <div className="flex items-center gap-1 bg-[#060C14] p-1 rounded border border-[rgba(255,255,255,0.07)]">
            {['ALL', 'ACTIVE', 'RESOLVED'].map(st => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-2 py-0.5 rounded text-[11px] font-bold transition-all ${
                  statusFilter === st
                    ? 'bg-cyan-950 text-cyan-300 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="text-slate-400 flex items-center gap-3">
          <span>ALERTS: <strong className="text-cyan-400">{filteredAlerts.length}</strong> LOGGED</span>
          <span className="text-slate-600">|</span>
          <span className="text-red-400">
            {alerts.filter(a => a.status === 'ACTIVE' && a.severity === 'CRITICAL').length} UNACKNOWLEDGED CRITICAL
          </span>
        </div>
      </div>

      {/* Main Alerts List Table */}
      <div className="glass-table rounded-xl overflow-hidden font-mono text-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="text-[10px] text-slate-400 uppercase tracking-wider" style={{ background: "var(--table-header-bg)", borderBottom: "1px solid rgba(255,255,255,0.10)" }}>
                <th className="py-3 px-3">Severity</th>
                <th className="py-3 px-3">Alert Type & ID</th>
                <th className="py-3 px-3">Sensor & Location</th>
                <th className="py-3 px-3">Timestamp</th>
                <th className="py-3 px-3">Tracking ID</th>
                <th className="py-3 px-3">Confidence</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Assigned To</th>
                <th className="py-3 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#182330]">
              {filteredAlerts.map(alert => (
                <tr 
                  key={alert.id}
                  className={`hover:bg-[rgba(13,22,34,0.96)] transition-colors ${
                    alert.severity === 'CRITICAL' && alert.status === 'ACTIVE' ? 'bg-red-950/10' : ''
                  }`}
                >
                  {/* Severity */}
                  <td className="py-3 px-3 whitespace-nowrap">
                    <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${getSeverityBadge(alert.severity)}`}>
                      {alert.severity}
                    </span>
                  </td>

                  {/* Alert Type */}
                  <td className="py-3 px-3">
                    <div className="font-bold text-slate-100 flex items-center gap-1.5">
                      {alert.severity === 'CRITICAL' ? (
                        <ShieldAlert className="w-3.5 h-3.5 text-red-400 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      )}
                      <span>{alert.alertType}</span>
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5">{alert.id}</div>
                  </td>

                  {/* Sensor & Location */}
                  <td className="py-3 px-3">
                    <div className="font-semibold text-cyan-400">{alert.camera} ({alert.cameraId})</div>
                    <div className="text-[10px] text-slate-400">{alert.location}</div>
                  </td>

                  {/* Timestamp */}
                  <td className="py-3 px-3 whitespace-nowrap">
                    <div className="font-bold text-slate-200">
                      {formatMilitaryDate(alert.timestamp)}
                    </div>
                    {formatTimeAgo(alert.timestamp) && (
                      <div className="text-[10px] text-cyan-400 font-mono mt-0.5">
                        {formatTimeAgo(alert.timestamp)}
                      </div>
                    )}
                  </td>

                  {/* Tracking ID */}
                  <td className="py-3 px-3 whitespace-nowrap">
                    {alert.trackingId ? (
                      <span className="font-bold text-cyan-300 bg-cyan-950/60 border border-cyan-500/40 px-1.5 py-0.2 rounded text-[10px]">
                        {alert.trackingId}
                      </span>
                    ) : (
                      <span className="text-slate-600">N/A</span>
                    )}
                  </td>

                  {/* Confidence */}
                  <td className="py-3 px-3 whitespace-nowrap">
                    <span className="font-bold text-emerald-400">{alert.confidence}%</span>
                  </td>

                  {/* Status */}
                  <td className="py-3 px-3 whitespace-nowrap">
                    <span className={`px-2 py-0.5 rounded border text-[10px] ${getStatusBadge(alert.status)}`}>
                      {alert.status}
                    </span>
                  </td>

                  {/* Assigned Team */}
                  <td className="py-3 px-3 text-slate-300 text-[11px] whitespace-nowrap">
                    {alert.assignedTo || 'Unassigned'}
                  </td>

                  {/* Actions */}
                  <td className="py-3 px-3 text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-1.5">
                      {/* Acknowledge */}
                      {alert.status === 'ACTIVE' && (
                        <button
                          onClick={() => void runAlertAction(alert.id, acknowledgeAlert)}
                          disabled={pendingActionId === alert.id}
                          className="px-2 py-1 bg-amber-950 hover:bg-amber-900 border border-amber-600 text-amber-300 rounded text-[10px] font-bold transition-colors"
                          title="Acknowledge Alert"
                        >
                          {pendingActionId === alert.id ? 'Updating…' : 'Acknowledge'}
                        </button>
                      )}

                      {/* Investigate */}
                      <button
                        onClick={() => {
                          setSelectedIncidentId('INC-2026-00421');
                          setCurrentPage('incident-investigation');
                        }}
                        className="p-1.5 bg-[rgba(255,255,255,0.07)] hover:bg-[rgba(255,255,255,0.06)] text-cyan-400 border border-cyan-500/40 rounded transition-colors"
                        title="Open Deep Incident Investigation Case"
                      >
                        <FileSearch className="w-3.5 h-3.5" />
                      </button>

                      {/* View on Map */}
                      <button
                        onClick={() => setCurrentPage('border-map')}
                        className="p-1.5 bg-[rgba(255,255,255,0.07)] hover:bg-[rgba(255,255,255,0.06)] text-slate-300 hover:text-white border border-[rgba(255,255,255,0.07)] rounded transition-colors"
                        title="View Incident Location on Tactical Map"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                      </button>

                      {/* Mark Resolved */}
                      {alert.status !== 'RESOLVED' && (
                        <button
                          onClick={() => void runAlertAction(alert.id, resolveAlert)}
                          disabled={pendingActionId === alert.id}
                          className="p-1.5 bg-[rgba(255,255,255,0.07)] hover:bg-emerald-950 text-slate-400 hover:text-emerald-400 border border-[rgba(255,255,255,0.07)] rounded transition-colors"
                          title="Mark Incident Resolved"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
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



