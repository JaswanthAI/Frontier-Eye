import React, { useEffect, useState } from 'react';
import { api } from '../api/apiClient';
import { 
  User, 
  Truck, 
  ShieldAlert, 
  Clock, 
  Package, 
  AlertTriangle, 
  Activity, 
  ScanFace,
  Cpu,
  CheckCircle2,
  TrendingUp,
  BarChart2,
  Zap
} from 'lucide-react';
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
  CartesianGrid
} from 'recharts';

interface DetectionEvent {
  id: number;
  camera_id: string;
  label: string;
  confidence: number;
  track_id: number | null;
  anomaly_score: number | null;
  captured_at: string;
}

interface CategoryMetric {
  category: string;
  count: number;
  averageConfidence: number;
  threatRate: number;
}

interface HourlyPoint {
  hour: string;
  people: number;
  vehicles: number;
  threats: number;
}

const getCategoryIcon = (name: string) => {
  const n = name.toLowerCase();
  if (n.includes('person') || n.includes('people')) return User;
  if (n.includes('vehicle') || n.includes('car') || n.includes('truck')) return Truck;
  if (n.includes('intrusion') || n.includes('threat')) return ShieldAlert;
  if (n.includes('loitering') || n.includes('loiter')) return Clock;
  if (n.includes('abandoned') || n.includes('object')) return Package;
  if (n.includes('border') || n.includes('crossing')) return AlertTriangle;
  if (n.includes('unusual') || n.includes('movement')) return Activity;
  if (n.includes('face') || n.includes('match')) return ScanFace;
  return Cpu;
};

export const AIDetectionPage: React.FC = () => {
  const [events, setEvents] = useState<DetectionEvent[]>([]);
  const [categories, setCategories] = useState<CategoryMetric[]>([]);
  const [hourlyData, setHourlyData] = useState<HourlyPoint[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [avgConfidence, setAvgConfidence] = useState(0);
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        // This is a live dashboard, not a historical export.  A bounded recent
        // window keeps navigation responsive even after long camera uptime.
        const data = await api.get<DetectionEvent[]>('/detections?limit=250');
        setEvents(data);
        setTotalCount(data.length);

        if (data.length === 0) {
          setIsLoading(false);
          return;
        }

        // Average confidence
        const avgConf = data.reduce((s, e) => s + e.confidence, 0) / data.length;
        setAvgConfidence(Math.round(avgConf * 100));

        // Build category metrics
        const catMap: Record<string, { confs: number[]; anomalous: number }> = {};
        data.forEach(e => {
          const label = e.label;
          if (!catMap[label]) catMap[label] = { confs: [], anomalous: 0 };
          catMap[label].confs.push(e.confidence);
          if (e.anomaly_score !== null && e.anomaly_score < 0) catMap[label].anomalous++;
        });
        const cats: CategoryMetric[] = Object.entries(catMap).map(([cat, v]) => ({
          category: cat.charAt(0).toUpperCase() + cat.slice(1),
          count: v.confs.length,
          averageConfidence: Math.round(v.confs.reduce((a, b) => a + b, 0) / v.confs.length * 100),
          threatRate: Math.round((v.anomalous / v.confs.length) * 100),
        })).sort((a, b) => b.count - a.count);
        setCategories(cats);

        // Build hourly data
        const hourMap: Record<string, HourlyPoint> = {};
        data.forEach(e => {
          if (!e.captured_at) return;
          const hour = new Date(e.captured_at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false }).substring(0, 5);
          if (!hourMap[hour]) hourMap[hour] = { hour, people: 0, vehicles: 0, threats: 0 };
          const l = e.label.toLowerCase();
          if (l === 'person') hourMap[hour].people++;
          else if (l === 'car' || l === 'truck' || l === 'vehicle') hourMap[hour].vehicles++;
          if (e.anomaly_score !== null && e.anomaly_score < 0) hourMap[hour].threats++;
        });
        const hPoints = Object.values(hourMap).sort((a, b) => a.hour.localeCompare(b.hour)).slice(-12);
        setHourlyData(hPoints);
      } catch (err) {
        console.error('[AIDetectionPage] Failed to load detections:', err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchData();
    const interval = setInterval(fetchData, 15_000);
    return () => clearInterval(interval);
  }, []);

  // Pie chart data from real categories
  const pieData = categories.slice(0, 6).map((c, i) => ({
    name: c.category,
    value: c.count,
    color: ['#06b6d4', '#3b82f6', '#ef4444', '#f59e0b', '#dc2626', '#8b5cf6'][i % 6],
  }));

  return (
    <div className="space-y-4 font-sans select-none">
      {/* Top Banner */}
      <div className="glass-card rounded-xl p-4 font-mono text-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded bg-cyan-950 border border-cyan-500/50 text-cyan-400">
            <Cpu className="w-5 h-5 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm text-slate-100 uppercase">
                Edge AI Perception & Classification Engine
              </span>
              <span className="px-2 py-0.5 rounded bg-cyan-950 border border-cyan-400 text-cyan-300 font-bold text-[10px]">
                YOLO11s + ByteTrack
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Real-time multi-class inference on Camera 1 (local laptop webcam).
              {isLoading && ' Loading detection data...'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 text-[11px]">
          <div>
            <span className="text-slate-400">TOTAL DETECTIONS:</span>{' '}
            <strong className="text-cyan-400 text-sm">{totalCount.toLocaleString()}</strong>
          </div>
          <div className="h-4 w-px bg-[#243241]" />
          <div>
            <span className="text-slate-400">AVG CONFIDENCE:</span>{' '}
            <strong className="text-emerald-400 text-sm">{avgConfidence}%</strong>
          </div>
          <div className="h-4 w-px bg-[#243241]" />
          <div>
            <span className="text-slate-400">ACTIVE CAMERA:</span>{' '}
            <strong className="text-slate-200 text-sm">CAM-001</strong>
          </div>
        </div>
      </div>

      {/* Category Cards from real data */}
      {categories.length === 0 ? (
        <div className="glass-card rounded-xl p-8 text-center font-mono text-slate-500 text-xs">
          {isLoading ? (
            <span className="animate-pulse">Loading AI detection data from Camera 1...</span>
          ) : (
            <span>No detections recorded yet. Camera 1 (local webcam) must be active and detecting objects for data to appear here.</span>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {categories.slice(0, 8).map((cat, idx) => {
            const Icon = getCategoryIcon(cat.category);
            const isSelected = activeCategory === cat.category;
            return (
              <div
                key={idx}
                onClick={() => setActiveCategory(isSelected ? 'All' : cat.category)}
                className={`p-3 rounded-lg border font-mono cursor-pointer transition-all ${
                  isSelected
                    ? 'bg-cyan-950/60 border-cyan-400 shadow-[0_0_12px_rgba(6,182,212,0.2)]'
                    : 'bg-[#0A1422] border-[rgba(255,255,255,0.07)] hover:border-slate-500'
                }`}
              >
                <div className="flex items-center justify-between text-slate-400">
                  <span className="text-[11px] font-semibold text-slate-200 truncate">{cat.category}</span>
                  <Icon className="w-4 h-4 text-cyan-400 shrink-0" />
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-100 tracking-tight">
                  {cat.count}
                </div>
                <div className="mt-1 flex items-center justify-between text-[10px]">
                  <span className="text-slate-400">Confidence:</span>
                  <span className="text-emerald-400 font-bold">{cat.averageConfidence}%</span>
                </div>
                <div className="mt-0.5 flex items-center justify-between text-[10px]">
                  <span className="text-slate-400">Anomaly Rate:</span>
                  <span className={cat.threatRate > 50 ? 'text-red-400 font-bold' : 'text-amber-400'}>
                    {cat.threatRate}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Charts Grid */}
      {hourlyData.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Hourly Trend */}
          <div className="lg:col-span-2 glass-card rounded-xl p-4 font-mono">
            <div className="flex items-center justify-between mb-4 border-b border-[rgba(255,255,255,0.07)] pb-2">
              <div>
                <div className="text-xs font-bold text-slate-100 uppercase tracking-wider">
                  Detection Velocity (Real-Time)
                </div>
                <div className="text-[11px] text-slate-400">
                  Live inference counts from Camera 1 (CAM-001 webcam)
                </div>
              </div>
              <div className="flex items-center gap-3 text-[11px]">
                <span className="flex items-center gap-1 text-cyan-400"><span className="w-2 h-2 rounded bg-cyan-400" /> People</span>
                <span className="flex items-center gap-1 text-blue-400"><span className="w-2 h-2 rounded bg-blue-400" /> Vehicles</span>
                <span className="flex items-center gap-1 text-red-400"><span className="w-2 h-2 rounded bg-red-400" /> Anomalies</span>
              </div>
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={hourlyData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1C2836" />
                  <XAxis dataKey="hour" stroke="#64748b" fontSize={10} />
                  <YAxis stroke="#64748b" fontSize={10} />
                  <Tooltip contentStyle={{ backgroundColor: 'rgba(6,11,20,0.92)', borderColor: 'rgba(255,255,255,0.10)', fontSize: '11px', fontFamily: 'monospace' }} />
                  <Area type="monotone" dataKey="people" stroke="#06b6d4" fill="#06b6d4" fillOpacity={0.2} strokeWidth={2} />
                  <Area type="monotone" dataKey="vehicles" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.2} strokeWidth={2} />
                  <Area type="monotone" dataKey="threats" stroke="#ef4444" fill="#ef4444" fillOpacity={0.3} strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Pie Chart */}
          <div className="glass-card rounded-xl p-4 font-mono flex flex-col justify-between">
            <div>
              <div className="text-xs font-bold text-slate-100 uppercase tracking-wider pb-2 border-b border-[rgba(255,255,255,0.07)]">
                Detections by Classification
              </div>
              <div className="text-[11px] text-slate-400 mt-1 mb-2">
                Proportional distribution of detected objects
              </div>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={pieData} innerRadius={45} outerRadius={65} paddingAngle={3} dataKey="value">
                      {pieData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ backgroundColor: 'rgba(6,11,20,0.92)', borderColor: 'rgba(255,255,255,0.10)', fontSize: '11px', fontFamily: 'monospace' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[10px] pt-2 border-t border-[#1C2836]">
              {pieData.map(item => (
                <div key={item.name} className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                  <span className="text-slate-400 truncate">{item.name}:</span>
                  <span className="text-slate-100 font-bold">{item.value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

