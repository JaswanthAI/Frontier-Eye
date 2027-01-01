import React, { useState } from 'react';
import { useSurveillance } from '../context/SurveillanceContext';
import { Camera, CameraStatus, StreamType, CameraType } from '../types/camera';
import { camerasApi } from '../api/camerasApi';
import {
  Cctv, Search, Filter, Plus, Trash2, RotateCw, Wifi, Eye, Settings2,
  CheckCircle2, AlertTriangle, X, Radio, Save, RefreshCw
} from 'lucide-react';

const STATUS_COLORS: Record<CameraStatus, string> = {
  'ONLINE': 'bg-emerald-400',
  'OFFLINE': 'bg-rose-400',
  'BLOCKED': 'bg-amber-400',
  'DISCONNECTED': 'bg-slate-400',
  'DEGRADED': 'bg-orange-400',
  'SUSPECTED DAMAGE': 'bg-rose-600',
};

const STATUS_TEXT: Record<CameraStatus, string> = {
  'ONLINE': 'text-emerald-400',
  'OFFLINE': 'text-rose-400',
  'BLOCKED': 'text-amber-400',
  'DISCONNECTED': 'text-slate-400',
  'DEGRADED': 'text-orange-400',
  'SUSPECTED DAMAGE': 'text-rose-500',
};

type AddCameraForm = {
  id: string; name: string; location: string; sector: string;
  stream_type: StreamType; stream_url: string;
  stream_username: string; stream_password: string;
  camera_type: CameraType; fps: number; resolution: string;
  ai_processing: boolean; has_virtual_border: boolean; border_boundary_pct: number;
};

const DEFAULT_FORM: AddCameraForm = {
  id: '', name: '', location: '', sector: 'Sector 1 - North Outpost',
  stream_type: 'rtsp', stream_url: '', stream_username: '', stream_password: '',
  camera_type: 'Fixed', fps: 25, resolution: '1920x1080',
  ai_processing: true, has_virtual_border: false, border_boundary_pct: 50,
};

export const CameraManagementPage: React.FC = () => {
  const { cameras, setCameras } = useSurveillance();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [selectedCam, setSelectedCam] = useState<Camera | null>(null);
  const [form, setForm] = useState<AddCameraForm>(DEFAULT_FORM);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [isTestingStream, setIsTestingStream] = useState(false);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    message?: string;
    error?: string;
    resolution?: string;
  } | null>(null);

  const camList: Camera[] = cameras ?? [];
  const filtered = camList.filter(c => {
    const q = (search || '').toLowerCase().trim();
    const matchSearch = !q || 
      (c.name || '').toLowerCase().includes(q) || 
      (c.id || '').toLowerCase().includes(q) || 
      (c.sector || '').toLowerCase().includes(q) || 
      (c.location || '').toLowerCase().includes(q);
    const matchStatus = statusFilter === 'all' || c.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const online = camList.filter(c => c.status === 'ONLINE').length;
  const offline = camList.filter(c => c.status !== 'ONLINE').length;

  const handleReconnect = async (camId: string) => {
    try {
      await camerasApi.reconnect(camId);
    } catch (err) { setSaveError(err instanceof Error ? err.message : 'Reconnect failed'); }
    try {
      const updated = await camerasApi.list();
      if (setCameras) setCameras(updated);
    } catch {}
  };

  const handleTestStream = async () => {
    if (!form.stream_url.trim()) {
      setTestResult({ success: false, error: 'Please enter a stream URL first.' });
      return;
    }
    let url = form.stream_url.trim();
    if (!url.includes('://') && form.stream_type === 'rtsp') {
      url = `rtsp://${url}`;
      setForm(f => ({ ...f, stream_url: url }));
    }
    setIsTestingStream(true);
    setTestResult(null);
    try {
      const res = await camerasApi.testStream({
        url,
        username: form.stream_username,
        password: form.stream_password,
        stream_type: form.stream_type,
      });
      if (res.success) {
        setTestResult({
          success: true,
          message: res.message || `Connected successfully! ${res.resolution || ''}`,
          resolution: res.resolution,
        });
      } else {
        setTestResult({
          success: false,
          error: res.error || 'Connection failed. Ensure camera is on and IP is reachable.',
        });
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        error: String(err?.message || 'Failed to reach server test probe.'),
      });
    } finally {
      setIsTestingStream(false);
    }
  };

  const openAddModal = () => {
    // Determine the next available camera number
    const existingNums = camList
      .map(c => {
        const m = c.id.match(/\d+/);
        return m ? parseInt(m[0], 10) : 0;
      })
      .filter(n => !isNaN(n));
    const nextNum = existingNums.length > 0 ? Math.max(...existingNums) + 1 : 11;
    const autoId = `CAM-${String(nextNum).padStart(3, '0')}`;

    setForm({
      ...DEFAULT_FORM,
      id: autoId,
    });
    setSaveError('');
    setTestResult(null);
    setIsSaving(false);
    setIsAddOpen(true);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError('');
    if (!form.name.trim() || !form.location.trim()) {
      setSaveError('Camera Name and Physical Location are required.');
      return;
    }
    setIsSaving(true);
    try {
      let finalStreamUrl = form.stream_url.trim();
      if (finalStreamUrl && !finalStreamUrl.includes('://') && form.stream_type === 'rtsp') {
        finalStreamUrl = `rtsp://${finalStreamUrl}`;
      }

      const targetId = form.id.trim() || `CAM-${Date.now().toString().slice(-4)}`;
      const payload = {
        ...form,
        id: targetId,
        stream_url: finalStreamUrl,
        rtsp_url: finalStreamUrl,
        status: 'OFFLINE' as CameraStatus,
        latitude: 34.0, longitude: 74.88,
        signal_quality: 90, video_quality: '1080p HD', last_seen: 'Just now',
        threat_level: 'LOW', detected_people: 0, detected_vehicles: 0,
        thermal_enabled: false, night_vision: false,
      };
      const created = await camerasApi.createCamera(payload);
      setCameras([...camList, created]);
      setIsAddOpen(false);
      setIsSaving(false);
      setSaveError('');
      setTestResult(null);
      setForm(DEFAULT_FORM);
      // Refresh camera list
      const updated = await camerasApi.list();
      if (setCameras) setCameras(updated);
    } catch (err: any) {
      console.error('Failed to create/update camera:', err);
      setSaveError(String(err?.message || 'Failed to save camera. Please check your inputs.'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await camerasApi.deleteCamera(id);
      const updated = await camerasApi.list();
      if (setCameras) setCameras(updated);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Delete failed');
    }
    setDeleteConfirm(null);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCam) return;
    setIsSaving(true);
    try {
      await camerasApi.patch(selectedCam.id, {
        name: (e.target as any).camName?.value,
        location: (e.target as any).camLocation?.value,
        ai_processing: (e.target as any).aiProcessing?.checked,
        stream_url: (e.target as any).streamUrl?.value,
        stream_type: (e.target as any).streamType?.value,
      });
      const updated = await camerasApi.list();
      if (setCameras) setCameras(updated);
      setIsConfigOpen(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Config save failed');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-5 animate-fadeIn">

      {saveError && <div role="alert" className="text-rose-400 text-sm">{saveError}</div>}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-100 flex items-center gap-2.5">
            <Cctv className="w-5 h-5 text-cyan-400" />
            Camera Management
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Manage surveillance units, stream configurations, and AI processing.
          </p>
        </div>
        <button
          onClick={openAddModal}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-slate-900 bg-cyan-400 hover:bg-cyan-300 transition-colors shadow-sm"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Camera
        </button>
      </div>

      {/* KPI Bar */}
      <div className="grid grid-cols-3 gap-3.5">
        <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/60 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">Total Cameras</div>
            <div className="text-xl font-bold text-slate-100 font-mono mt-0.5">{camList.length}</div>
          </div>
          <Cctv className="w-5 h-5 text-slate-500" />
        </div>
        <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/60 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">Online</div>
            <div className="text-xl font-bold text-emerald-400 font-mono mt-0.5">{online}</div>
          </div>
          <CheckCircle2 className="w-5 h-5 text-emerald-500/50" />
        </div>
        <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/60 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">Offline / Issues</div>
            <div className="text-xl font-bold text-rose-400 font-mono mt-0.5">{offline}</div>
          </div>
          <AlertTriangle className="w-5 h-5 text-rose-500/50" />
        </div>
      </div>

      {/* Filter row */}
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-500" />
          <input
            type="text"
            placeholder="Search by camera ID, name, sector, location..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 rounded-lg bg-slate-900/80 border border-slate-800 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500/50"
          />
        </div>
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-slate-500" />
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-lg bg-slate-900/80 border border-slate-800 text-xs text-slate-300 focus:outline-none focus:border-cyan-500/50"
          >
            <option value="all">All Statuses</option>
            <option value="ONLINE">Online</option>
            <option value="OFFLINE">Offline</option>
            <option value="DEGRADED">Degraded</option>
            <option value="BLOCKED">Blocked</option>
          </select>
        </div>
      </div>

      {/* Camera Table */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/40 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-800/50 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
              <tr>
                <th className="py-3 px-4">Camera</th>
                <th className="py-3 px-4">Sector &amp; Location</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Resolution / FPS</th>
                <th className="py-3 px-4">AI</th>
                <th className="py-3 px-4">Stream Source</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-slate-300">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-10 text-slate-500">
                    No cameras match the current filter.
                  </td>
                </tr>
              ) : (
                filtered.map(cam => {
                  const isOnline = cam.status === 'ONLINE';
                  return (
                  <tr key={cam.id} className="hover:bg-slate-800/25 transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        {cam.id === 'CAM-001' || (isOnline && (cam.streamUrl || cam.rtspUrl)) ? (
                          <div className="relative w-12 h-8 rounded border border-emerald-500/40 bg-black overflow-hidden shrink-0 shadow">
                            <img src={cam.id === 'CAM-001' ? "/api/camera/video_feed" : `/api/cameras/${cam.id}/stream`} alt="Live" className="w-full h-full object-cover" />
                            <span className="absolute top-0.5 left-0.5 w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          </div>
                        ) : (
                          <div className="w-12 h-8 rounded border border-slate-800 bg-slate-950 flex items-center justify-center shrink-0 text-[9px] font-mono text-slate-600">
                            NO SIG
                          </div>
                        )}
                        <div>
                          <div className="font-semibold text-slate-200">{cam.name}</div>
                          <div className="text-slate-500 font-mono text-[10px] mt-0.5 flex items-center gap-1.5">
                            <span>{cam.id}</span>
                            {cam.id === 'CAM-001' && (
                              <span className="text-[9px] text-cyan-400 font-semibold">(LOCAL LAPTOP WEBCAM)</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-300">{(cam.sector || '').split(' - ')[1] ?? cam.sector ?? 'Sector 1'}</div>
                      <div className="text-slate-500 text-[11px]">{cam.location}</div>
                    </td>
                    {/* CAMERA STATUS */}
                    <td className="py-3 px-4">
                      <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                        isOnline
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                          : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'}`} />
                        {isOnline ? 'ONLINE' : 'NO SIGNAL'}
                      </span>
                    </td>
                    {/* RESOLUTION / FPS */}
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-400">
                      {cam.resolution || 'N/A'} / {cam.fps || 0} fps
                    </td>
                    {/* AI STATUS */}
                    <td className="py-3 px-4">
                      <span className={`inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded border font-mono ${
                        isOnline
                          ? 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30'
                          : 'bg-slate-800 text-slate-500 border-slate-700'
                      }`}>
                        {cam.aiProcessing ? (isOnline ? 'AI ACTIVE' : 'AI STANDBY') : 'AI OFF'}
                      </span>
                    </td>
                    {/* STREAM SOURCE */}
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-400">
                      {cam.id === 'CAM-001' ? (
                        <span className="text-cyan-400">cv2.VideoCapture(0)</span>
                      ) : cam.streamUrl ? (
                        <span className="text-slate-300 truncate max-w-[160px] inline-block" title={cam.streamUrl}>{cam.streamUrl}</span>
                      ) : cam.rtspUrl ? (
                        <span className="text-slate-300 truncate max-w-[160px] inline-block" title={cam.rtspUrl}>{cam.rtspUrl}</span>
                      ) : (
                        <span className="text-slate-600">Unconfigured</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          title="Configure camera"
                          onClick={() => { setSelectedCam(cam); setIsConfigOpen(true); }}
                          className="p-1.5 rounded-md text-slate-500 hover:text-cyan-400 hover:bg-cyan-500/10 transition-colors"
                        >
                          <Settings2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          title="Reconnect camera"
                          onClick={() => handleReconnect(cam.id)}
                          className="p-1.5 rounded-md text-slate-500 hover:text-emerald-400 hover:bg-emerald-500/10 transition-colors"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          title="Delete camera"
                          onClick={() => setDeleteConfirm(cam.id)}
                          className="p-1.5 rounded-md text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ADD CAMERA MODAL */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Plus className="w-4 h-4 text-cyan-400" />
                Add New Camera
              </h3>
              <button onClick={() => { setIsAddOpen(false); setIsSaving(false); setSaveError(''); }} className="text-slate-500 hover:text-slate-300 transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAdd} className="p-5 space-y-4 text-xs overflow-y-auto max-h-[75vh]">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-400 font-medium mb-1.5">Camera ID</label>
                  <input type="text" placeholder="e.g. CAM-011 (auto if blank)"
                    value={form.id} onChange={e => setForm(f => ({ ...f, id: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700 font-mono text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500" />
                </div>
                <div>
                  <label className="block text-slate-400 font-medium mb-1.5">Camera Name *</label>
                  <input type="text" required placeholder="e.g. North Gate Unit 11"
                    value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-400 font-medium mb-1.5">Physical Location *</label>
                  <input type="text" required placeholder="e.g. North Outpost Gate A"
                    value={form.location} onChange={e => setForm(f => ({ ...f, location: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500" />
                </div>
                <div>
                  <label className="block text-slate-400 font-medium mb-1.5">Sector</label>
                  <select value={form.sector} onChange={e => setForm(f => ({ ...f, sector: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-200 focus:outline-none focus:border-cyan-500">
                    {['Sector 1 - North Outpost','Sector 2 - River Boundary','Sector 3 - Valley Pass','Sector 4 - High Altitude Ridge','Sector 5 - Eastern Gate','Sector 6 - Buffer Zone Alpha','Sector 7 - Perimeter Fence','Sector 8 - Southern Desert'].map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-400 font-medium mb-1.5">Stream Type</label>
                  <select value={form.stream_type} onChange={e => setForm(f => ({ ...f, stream_type: e.target.value as StreamType }))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-200 focus:outline-none focus:border-cyan-500">
                    <option value="rtsp">RTSP</option>
                    <option value="mjpeg">MJPEG (HTTP)</option>
                    <option value="webcam">Local Webcam</option>
                    <option value="webrtc">WebRTC</option>
                    <option value="file">Video File</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 font-medium mb-1.5">Camera Type</label>
                  <select value={form.camera_type} onChange={e => setForm(f => ({ ...f, camera_type: e.target.value as CameraType }))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-200 focus:outline-none focus:border-cyan-500">
                    {['Fixed','PTZ','Bullet','Dome','Thermal','Panoramic'].map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-slate-400 font-medium">Stream URL / Source</label>
                  <button
                    type="button"
                    onClick={handleTestStream}
                    disabled={isTestingStream || !form.stream_url.trim()}
                    className="flex items-center gap-1 text-[11px] px-2.5 py-1 rounded font-mono font-medium text-cyan-300 bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/40 disabled:opacity-40 transition-colors"
                  >
                    <RefreshCw className={`w-3 h-3 ${isTestingStream ? 'animate-spin' : ''}`} />
                    <span>{isTestingStream ? 'Testing...' : 'Test Connection'}</span>
                  </button>
                </div>
                <input type="text" placeholder="e.g. rtsp://10.10.x.x:8554/live or http://10.10.x.x:8080/video"
                  value={form.stream_url} onChange={e => setForm(f => ({ ...f, stream_url: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700 font-mono text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500" />

                {/* Mobile Phone Tip Callout */}
                <div className="mt-2 p-2.5 rounded-lg bg-cyan-950/30 border border-cyan-500/20 text-[11px] text-cyan-200/90 leading-relaxed">
                  <div className="font-semibold text-cyan-400 mb-0.5 flex items-center gap-1.5">
                    <Radio className="w-3.5 h-3.5" /> Mobile Phone Stream Tip:
                  </div>
                  Connect phone &amp; PC to the <strong>same Wi-Fi network</strong>. In your camera app, copy the <strong>Wi-Fi local IP</strong> (e.g. <code className="text-cyan-300">rtsp://10.10.x.x:8554/live</code>), <em>not</em> cellular 100.x.
                </div>

                {/* Stream Test Result Banner */}
                {testResult && (
                  <div className={`mt-2 p-2.5 rounded-lg border text-[11px] ${
                    testResult.success
                      ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300'
                      : 'bg-rose-950/40 border-rose-500/30 text-rose-300'
                  }`}>
                    {testResult.success ? (
                      <div className="flex items-center gap-1.5 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>{testResult.message}</span>
                      </div>
                    ) : (
                      <div className="flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                        <span>{testResult.error}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-400 font-medium mb-1.5">Username</label>
                  <input type="text" placeholder="Optional"
                    value={form.stream_username} onChange={e => setForm(f => ({ ...f, stream_username: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500" />
                </div>
                <div>
                  <label className="block text-slate-400 font-medium mb-1.5">Password</label>
                  <input type="password" placeholder="Optional"
                    value={form.stream_password} onChange={e => setForm(f => ({ ...f, stream_password: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500" />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="block text-slate-400 font-medium mb-1.5">Resolution</label>
                  <select value={form.resolution} onChange={e => setForm(f => ({ ...f, resolution: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-200 focus:outline-none focus:border-cyan-500">
                    {['3840x2160','1920x1080','1280x720','640x480'].map(r => <option key={r} value={r}>{r}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 font-medium mb-1.5">FPS</label>
                  <input type="number" min={1} max={60}
                    value={form.fps} onChange={e => setForm(f => ({ ...f, fps: parseInt(e.target.value) || 25 }))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700 font-mono text-slate-200 focus:outline-none focus:border-cyan-500" />
                </div>
                <div>
                  <label className="block text-slate-400 font-medium mb-1.5">Border Boundary %</label>
                  <input type="number" min={0} max={100}
                    value={form.border_boundary_pct} onChange={e => setForm(f => ({ ...f, border_boundary_pct: parseFloat(e.target.value) || 50 }))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700 font-mono text-slate-200 focus:outline-none focus:border-cyan-500" />
                </div>
              </div>

              <div className="flex items-center gap-6">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={form.ai_processing}
                    onChange={e => setForm(f => ({ ...f, ai_processing: e.target.checked }))}
                    className="w-4 h-4 rounded accent-cyan-400" />
                  <span className="text-slate-300">Enable AI Detection</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={form.has_virtual_border}
                    onChange={e => setForm(f => ({ ...f, has_virtual_border: e.target.checked }))}
                    className="w-4 h-4 rounded accent-cyan-400" />
                  <span className="text-slate-300">Enable Virtual Border</span>
                </label>
              </div>

              {saveError && (
                <div className="px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-400 text-xs">
                  {saveError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button type="button" onClick={() => { setIsAddOpen(false); setIsSaving(false); setSaveError(''); }}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors">
                  Cancel
                </button>
                <button type="submit" disabled={isSaving}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-slate-900 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 transition-colors">
                  <Save className="w-3.5 h-3.5" />
                  {isSaving ? 'Saving...' : 'Add Camera'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIGURE MODAL */}
      {isConfigOpen && selectedCam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-xl border border-slate-800 bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Settings2 className="w-4 h-4 text-cyan-400" />
                Configure: {selectedCam.id}
              </h3>
              <button onClick={() => setIsConfigOpen(false)} className="text-slate-500 hover:text-slate-300"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSaveConfig} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block text-slate-400 font-medium mb-1.5">Camera Name</label>
                <input name="camName" type="text" defaultValue={selectedCam.name}
                  className="w-full px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-200 focus:outline-none focus:border-cyan-500" />
              </div>
              <div>
                <label className="block text-slate-400 font-medium mb-1.5">Location</label>
                <input name="camLocation" type="text" defaultValue={selectedCam.location}
                  className="w-full px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-200 focus:outline-none focus:border-cyan-500" />
              </div>
              <div>
                <label className="block text-slate-400 font-medium mb-1.5">Stream Type</label>
                <select name="streamType" defaultValue={selectedCam.streamType ?? 'rtsp'}
                  className="w-full px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-200 focus:outline-none focus:border-cyan-500">
                  <option value="rtsp">RTSP</option>
                  <option value="mjpeg">MJPEG (HTTP)</option>
                  <option value="webcam">Local Webcam</option>
                  <option value="webrtc">WebRTC</option>
                  <option value="file">Video File</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 font-medium mb-1.5">Stream URL</label>
                <input name="streamUrl" type="text" defaultValue={selectedCam.streamUrl ?? selectedCam.rtspUrl}
                  className="w-full px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700 font-mono text-slate-200 focus:outline-none focus:border-cyan-500" />
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input name="aiProcessing" type="checkbox" defaultChecked={selectedCam.aiProcessing}
                  className="w-4 h-4 rounded accent-cyan-400" />
                <span className="text-slate-300">Enable AI Detection</span>
              </label>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button type="button" onClick={() => setIsConfigOpen(false)} className="px-4 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors">Cancel</button>
                <button type="submit" disabled={isSaving}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-slate-900 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 transition-colors">
                  <Save className="w-3.5 h-3.5" />
                  {isSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRM */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-xl border border-rose-500/30 bg-slate-900 p-5 shadow-2xl space-y-4">
            <h3 className="text-sm font-bold text-slate-100">Delete Camera {deleteConfirm}?</h3>
            <p className="text-xs text-slate-400">This will permanently remove the camera and all associated data from the system.</p>
            <div className="flex items-center justify-end gap-2">
              <button onClick={() => setDeleteConfirm(null)} className="px-4 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors">Cancel</button>
              <button onClick={() => handleDelete(deleteConfirm)} className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-rose-500 hover:bg-rose-400 transition-colors">Delete</button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
