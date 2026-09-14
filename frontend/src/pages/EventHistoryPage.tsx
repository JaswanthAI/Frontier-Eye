import React, { useState } from 'react';
import { useSurveillance } from '../context/SurveillanceContext';
import { 
  History, 
  Search, 
  Download, 
  Filter, 
  Calendar, 
  CheckCircle2, 
  AlertTriangle, 
  ShieldAlert, 
  Eye, 
  FileSpreadsheet, 
  X 
} from 'lucide-react';
import { formatMilitaryDate } from '../utils/dateFormatter';

interface EventLogItem {
  id: string;
  timestamp: string;
  eventType: string;
  camera: string;
  cameraId: string;
  location: string;
  sector: string;
  objectId: string;
  confidence: number;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  status: 'LOGGED' | 'DISPATCHED' | 'RESOLVED';
}

export const EventHistoryPage: React.FC = () => {
  const { setCurrentPage, setSelectedIncidentId } = useSurveillance();

  const [search, setSearch] = useState('');
  const [selectedType, setSelectedType] = useState('ALL');
  const [selectedSector, setSelectedSector] = useState('ALL');
  const [selectedSeverity, setSelectedSeverity] = useState('ALL');
  const [dateRange, setDateRange] = useState('Today (Past 24h)');
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const initialEvents: EventLogItem[] = [
    { id: 'EV-2026-9042', timestamp: '14:32:18', eventType: 'Unauthorized Border Crossing', camera: 'Surveillance Unit 024', cameraId: 'CAM-024', location: 'Perimeter Fence Point 9', sector: 'Sector 7', objectId: 'P-1042', confidence: 96.8, severity: 'CRITICAL', status: 'DISPATCHED' },
    { id: 'EV-2026-9041', timestamp: '14:30:05', eventType: 'Intrusion Detected', camera: 'Surveillance Unit 004', cameraId: 'CAM-004', location: 'High Altitude Ridge Point 5', sector: 'Sector 4', objectId: 'P-1108', confidence: 94.3, severity: 'CRITICAL', status: 'DISPATCHED' },
    { id: 'EV-2026-9040', timestamp: '14:26:40', eventType: 'Loitering Detected', camera: 'Surveillance Unit 018', cameraId: 'CAM-018', location: 'Eastern Gate Point 3', sector: 'Sector 5', objectId: 'P-0941', confidence: 89.2, severity: 'HIGH', status: 'LOGGED' },
    { id: 'EV-2026-9039', timestamp: '14:25:12', eventType: 'Unauthorized Vehicle', camera: 'Surveillance Unit 024', cameraId: 'CAM-024', location: 'Perimeter Fence Point 9', sector: 'Sector 7', objectId: 'V-028', confidence: 91.2, severity: 'HIGH', status: 'DISPATCHED' },
    { id: 'EV-2026-9038', timestamp: '14:23:00', eventType: 'Camera Disconnected', camera: 'Surveillance Unit 042', cameraId: 'CAM-042', location: 'River Boundary Point 11', sector: 'Sector 2', objectId: 'SYSTEM', confidence: 100.0, severity: 'CRITICAL', status: 'LOGGED' },
    { id: 'EV-2026-9037', timestamp: '14:18:22', eventType: 'Abandoned Object', camera: 'Surveillance Unit 003', cameraId: 'CAM-003', location: 'Valley Pass Point 4', sector: 'Sector 3', objectId: 'OBJ-99', confidence: 76.4, severity: 'MEDIUM', status: 'RESOLVED' },
    { id: 'EV-2026-9036', timestamp: '14:11:05', eventType: 'Camera Blocked', camera: 'Surveillance Unit 058', cameraId: 'CAM-058', location: 'Buffer Zone Alpha Point 8', sector: 'Sector 6', objectId: 'SYSTEM', confidence: 88.5, severity: 'MEDIUM', status: 'RESOLVED' },
    { id: 'EV-2026-9035', timestamp: '14:02:49', eventType: 'Unusual Movement', camera: 'Surveillance Unit 011', cameraId: 'CAM-011', location: 'Valley Pass Point 12', sector: 'Sector 3', objectId: 'V-044', confidence: 82.1, severity: 'LOW', status: 'RESOLVED' },
    { id: 'EV-2026-9034', timestamp: '13:45:10', eventType: 'Person of Interest Match', camera: 'Surveillance Unit 024', cameraId: 'CAM-024', location: 'Perimeter Fence Point 9', sector: 'Sector 7', objectId: 'P-1042', confidence: 94.6, severity: 'CRITICAL', status: 'DISPATCHED' },
    { id: 'EV-2026-9033', timestamp: '13:22:45', eventType: 'Authorized Patrol Checkin', camera: 'Surveillance Unit 001', cameraId: 'CAM-001', location: 'North Outpost Point 1', sector: 'Sector 1', objectId: 'P-089', confidence: 98.4, severity: 'LOW', status: 'RESOLVED' },
  ];

  const filtered = initialEvents.filter(ev => {
    if (selectedType !== 'ALL' && ev.eventType !== selectedType) return false;
    if (selectedSector !== 'ALL' && ev.sector !== selectedSector) return false;
    if (selectedSeverity !== 'ALL' && ev.severity !== selectedSeverity) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        ev.id.toLowerCase().includes(q) ||
        ev.eventType.toLowerCase().includes(q) ||
        ev.camera.toLowerCase().includes(q) ||
        ev.location.toLowerCase().includes(q) ||
        ev.objectId.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleExportCSV = () => {
    const csvContent = "data:text/csv;charset=utf-8," + 
      ["Timestamp,Event ID,Event Type,Camera,Location,Sector,Object ID,Confidence,Severity,Status"]
      .concat(filtered.map(e => `${e.timestamp},${e.id},"${e.eventType}",${e.cameraId},"${e.location}",${e.sector},${e.objectId},${e.confidence}%,${e.severity},${e.status}`))
      .join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `border_surveillance_events_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setExportNotice(`Exported ${filtered.length} audit logs to CSV successfully.`);
    setTimeout(() => setExportNotice(null), 3000);
  };

  return (
    <div className="space-y-4 font-sans select-none">
      {/* Notice Banner */}
      {exportNotice && (
        <div className="p-3 bg-cyan-950/90 border border-cyan-400 text-cyan-300 rounded-lg font-mono text-xs flex items-center justify-between animate-in fade-in shadow-lg">
          <span>{exportNotice}</span>
          <button onClick={() => setExportNotice(null)} className="text-cyan-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Controls & Search Bar */}
      <div className="glass-card rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 font-mono text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search event ID, type, object ID..."
              className="glass-inset rounded pl-8 pr-3 py-1.5 text-slate-200 text-xs focus:outline-none focus:border-cyan-400 w-56 sm:w-64"
            />
          </div>

          {/* Date Range Selector */}
          <div className="flex items-center gap-1.5 glass-inset rounded px-2.5 py-1.5 text-slate-300">
            <Calendar className="w-3.5 h-3.5 text-cyan-400" />
            <select
              value={dateRange}
              onChange={e => setDateRange(e.target.value)}
              className="bg-transparent focus:outline-none text-xs"
            >
              <option>Today (Past 24h)</option>
              <option>Past 7 Days</option>
              <option>Past 30 Days</option>
              <option>Custom Date Range</option>
            </select>
          </div>

          {/* Event Type Filter */}
          <select
            value={selectedType}
            onChange={e => setSelectedType(e.target.value)}
            className="glass-inset rounded px-2.5 py-1.5 text-slate-300 text-xs focus:outline-none focus:border-cyan-400"
          >
            <option value="ALL">All Event Types</option>
            <option value="Unauthorized Border Crossing">Unauthorized Border Crossing</option>
            <option value="Intrusion Detected">Intrusion Detected</option>
            <option value="Loitering Detected">Loitering Detected</option>
            <option value="Unauthorized Vehicle">Unauthorized Vehicle</option>
            <option value="Camera Disconnected">Camera Disconnected</option>
            <option value="Abandoned Object">Abandoned Object</option>
            <option value="Person of Interest Match">Person of Interest Match</option>
          </select>

          {/* Severity Filter */}
          <select
            value={selectedSeverity}
            onChange={e => setSelectedSeverity(e.target.value)}
            className="glass-inset rounded px-2.5 py-1.5 text-slate-300 text-xs focus:outline-none focus:border-cyan-400"
          >
            <option value="ALL">All Severities</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
        </div>

        {/* Export Button */}
        <button
          onClick={handleExportCSV}
          className="px-3 py-1.5 bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/50 text-cyan-300 rounded font-bold transition-colors flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export CSV Audit Log</span>
        </button>
      </div>

      {/* Main Events Table */}
      <div className="glass-card rounded-xl overflow-hidden font-mono text-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#060C14] border-b border-[rgba(255,255,255,0.07)] text-[10px] text-slate-400 uppercase tracking-wider">
                <th className="py-3 px-3">Timestamp</th>
                <th className="py-3 px-3">Event ID</th>
                <th className="py-3 px-3">Event Type</th>
                <th className="py-3 px-3">Camera</th>
                <th className="py-3 px-3">Location / Sector</th>
                <th className="py-3 px-3">Object ID</th>
                <th className="py-3 px-3">Confidence</th>
                <th className="py-3 px-3">Severity</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#182330]">
              {filtered.map(ev => (
                <tr key={ev.id} className="hover:bg-[rgba(255,255,255,0.04)] transition-colors">
                  <td className="py-2.5 px-3 text-slate-300 font-bold whitespace-nowrap">{formatMilitaryDate(ev.timestamp)}</td>
                  <td className="py-2.5 px-3 font-bold text-cyan-400 whitespace-nowrap">{ev.id}</td>
                  <td className="py-2.5 px-3 font-semibold text-slate-100">{ev.eventType}</td>
                  <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">{ev.cameraId}</td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="text-slate-200">{ev.location}</div>
                    <div className="text-[10px] text-slate-500">{ev.sector}</div>
                  </td>
                  <td className="py-2.5 px-3 font-bold text-cyan-300 whitespace-nowrap">{ev.objectId}</td>
                  <td className="py-2.5 px-3 text-emerald-400 font-bold whitespace-nowrap">{ev.confidence}%</td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      ev.severity === 'CRITICAL' ? 'bg-red-950 text-red-400 border border-red-800' :
                      ev.severity === 'HIGH' ? 'bg-amber-950 text-amber-400 border border-amber-800' :
                      'bg-cyan-950 text-cyan-400 border border-cyan-800'
                    }`}>
                      {ev.severity}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span className={`px-2 py-0.5 rounded text-[10px] ${
                      ev.status === 'DISPATCHED' ? 'bg-amber-950/60 text-amber-400' :
                      ev.status === 'RESOLVED' ? 'bg-emerald-950/60 text-emerald-400' :
                      'bg-slate-900 text-slate-400'
                    }`}>
                      {ev.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <button
                      onClick={() => {
                        setSelectedIncidentId('INC-2026-00421');
                        setCurrentPage('incident-investigation');
                      }}
                      className="px-2 py-1 bg-[rgba(255,255,255,0.07)] hover:bg-[rgba(255,255,255,0.06)] text-cyan-400 rounded text-[10px] transition-colors"
                    >
                      Investigate
                    </button>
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

