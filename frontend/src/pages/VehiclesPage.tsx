import React, { useState, useEffect } from 'react';
import {
  Car,
  UploadCloud,
  Zap,
  CheckCircle,
  FileCode,
  Search,
  Plus,
  Trash2,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Camera,
  Filter,
  Eye,
  X,
  Radio,
  FileText
} from 'lucide-react';
import { vehiclesApi } from '../api/vehiclesApi';
import { VehicleRecord, SuspectVehicle, VehicleStats } from '../types/vehicle';
import { useSurveillance } from '../context/SurveillanceContext';

export const VehiclesPage: React.FC = () => {
  const { cameras } = useSurveillance();
  const [activeTab, setActiveTab] = useState<'records' | 'anpr' | 'suspects' | 'anpr-test'>('records');
  const [records, setRecords] = useState<VehicleRecord[]>([]);
  const [suspects, setSuspects] = useState<SuspectVehicle[]>([]);
  const [stats, setStats] = useState<VehicleStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState<string>('all');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  // New suspect form state
  const [newPlate, setNewPlate] = useState('');
  const [newType, setNewType] = useState('SUV');
  const [newColor, setNewColor] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [newSeverity, setNewSeverity] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'>('HIGH');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // ANPR Test Mode State
  const [testSource, setTestSource] = useState<'camera' | 'upload'>('camera');
  const [testFile, setTestFile] = useState<File | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<any | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  const handleRunAnprTest = async () => {
    setIsTesting(true);
    setTestError(null);
    setTestResult(null);
    try {
      const formData = new FormData();
      formData.append('source', testSource);
      if (testSource === 'upload' && testFile) {
        formData.append('file', testFile);
      }
      const res = await fetch('/api/vehicles/anpr/test', {
        method: 'POST',
        body: formData,
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({ detail: 'HTTP ' + res.status }));
        throw new Error(errData.detail || 'Test execution failed');
      }
      const data = await res.json();
      setTestResult(data);
    } catch (err: any) {
      setTestError(err.message || 'Failed to execute ANPR test');
    } finally {
      setIsTesting(false);
    }
  };


  const loadData = async () => {
    setIsLoading(true);
    try {
      const [recs, suspList, st] = await Promise.all([
        vehiclesApi.getRecords({ limit: 50 }).catch(() => null),
        vehiclesApi.getSuspects().catch(() => null),
        vehiclesApi.getStats().catch(() => null),
      ]);
      if (recs) setRecords(recs);
      if (suspList) setSuspects(suspList);
      if (st) setStats(st);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 10000);
    return () => clearInterval(interval);
  }, []);

  const handleAddSuspect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlate.trim()) return;
    setIsSubmitting(true);
    setFormError(null);
    try {
      const created = await vehiclesApi.createSuspect({
        plate_number: newPlate.trim().toUpperCase(),
        vehicle_type: newType,
        vehicle_color: newColor.trim(),
        description: newDesc.trim(),
        notes: newNotes.trim(),
        severity: newSeverity,
        status: 'ACTIVE',
      });
      setSuspects(previous => [created, ...previous.filter(s => s.id !== created.id)]);
      setIsAddModalOpen(false);
      setNewPlate('');
      setNewColor('');
      setNewDesc('');
      setNewNotes('');
    } catch (err) {
      console.error('[VehiclesPage] Failed to create suspect vehicle:', err);
      setFormError(err instanceof Error ? err.message : 'Could not save the suspect vehicle.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteSuspect = async (id: string) => {
    if (!window.confirm(`Delete suspect record ${id}?`)) return;
    try {
      await vehiclesApi.deleteSuspect(id);
      setSuspects(prev => prev.filter(s => s.id !== id));
    } catch (err) {
      console.error('[VehiclesPage] Failed to delete suspect:', err);
    }
  };

  // Filtered records
  const filteredRecords = records.filter(r => {
    const q = (searchQuery || '').toLowerCase().trim();
    const matchesSearch = !q || 
      (r.plateNumber || '').toLowerCase().includes(q) ||
      (r.cameraName || '').toLowerCase().includes(q) ||
      (r.sector || '').toLowerCase().includes(q);
    const matchesType = selectedType === 'all' || (r.vehicleType || '').toLowerCase() === selectedType.toLowerCase();
    return matchesSearch && matchesType;
  });

  const anprRecords = records.filter(r => r.plateNumber && String(r.plateNumber).trim() !== '' && r.plateNumber !== 'N/A' && r.plateNumber !== 'UNKNOWN');

  const getSeverityBadge = (sev: string) => {
    switch (sev) {
      case 'CRITICAL':
        return 'bg-red-500/10 text-red-400 border border-red-500/30';
      case 'HIGH':
        return 'bg-amber-500/10 text-amber-400 border border-amber-500/30';
      case 'MEDIUM':
        return 'bg-yellow-500/10 text-yellow-400 border border-yellow-500/30';
      default:
        return 'bg-blue-500/10 text-blue-400 border border-blue-500/30';
    }
  };

  return (
    <div className="space-y-5 animate-fadeIn">
      {/* Top Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-100 flex items-center gap-2.5">
            <Car className="w-5 h-5 text-cyan-400" />
            Vehicles & ANPR Intelligence
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Automated number plate recognition, vehicle tracking, and watchlist database.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={loadData}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white border border-slate-700/60 bg-slate-800/40 hover:bg-slate-800/80 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-cyan-400' : ''}`} />
            Refresh
          </button>
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-slate-900 bg-cyan-400 hover:bg-cyan-300 transition-colors shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Suspect Vehicle
          </button>
        </div>
      </div>

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/60 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400 font-medium">Total Vehicle Detections</div>
            <div className="text-xl font-bold text-slate-100 mt-1">{stats?.total_records ?? records.length}</div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-cyan-500/10 flex items-center justify-center text-cyan-400">
            <Car className="w-4 h-4" />
          </div>
        </div>

        <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/60 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400 font-medium">ANPR Plate Captures</div>
            <div className="text-xl font-bold text-slate-100 mt-1">{anprRecords.length}</div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-400">
            <CheckCircle2 className="w-4 h-4" />
          </div>
        </div>

        <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/60 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400 font-medium">Active Suspect Watchlist</div>
            <div className="text-xl font-bold text-amber-400 mt-1">{suspects.filter(s => s.status === 'ACTIVE').length}</div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-amber-500/10 flex items-center justify-center text-amber-400">
            <ShieldAlert className="w-4 h-4" />
          </div>
        </div>

        <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/60 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400 font-medium">Monitored Sectors</div>
            <div className="text-xl font-bold text-slate-100 mt-1">{cameras.length}</div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-blue-500/10 flex items-center justify-center text-blue-400">
            <Camera className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-slate-800 gap-6 text-sm font-medium">
        <button
          onClick={() => setActiveTab('records')}
          className={`pb-2.5 flex items-center gap-2 border-b-2 transition-colors ${
            activeTab === 'records'
              ? 'border-cyan-400 text-cyan-400 font-semibold'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Car className="w-4 h-4" />
          Vehicle Detections ({records.length})
        </button>

        <button
          onClick={() => setActiveTab('anpr')}
          className={`pb-2.5 flex items-center gap-2 border-b-2 transition-colors ${
            activeTab === 'anpr'
              ? 'border-cyan-400 text-cyan-400 font-semibold'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <FileText className="w-4 h-4" />
          ANPR Records ({anprRecords.length})
        </button>

        <button
          onClick={() => setActiveTab('suspects')}
          className={`pb-2.5 flex items-center gap-2 border-b-2 transition-colors ${
            activeTab === 'suspects'
              ? 'border-cyan-400 text-cyan-400 font-semibold'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <ShieldAlert className="w-4 h-4" />
          Suspect Watchlist ({suspects.length})
        </button>

        <button
          onClick={() => setActiveTab('anpr-test')}
          className={`pb-2.5 flex items-center gap-2 border-b-2 transition-colors ${
            activeTab === 'anpr-test'
              ? 'border-cyan-400 text-cyan-400 font-semibold'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Zap className="w-4 h-4 text-amber-400" />
          ANPR Test Mode (Interactive)
        </button>
      </div>

      {/* ANPR Test Mode Tab Content */}
      {activeTab === 'anpr-test' && (
        <div className="space-y-6 animate-fadeIn">
          <div className="p-5 rounded-2xl border border-slate-800 bg-slate-900/70 shadow-lg space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                  <Zap className="w-5 h-5 text-amber-400" />
                  ANPR End-to-End Pipeline Diagnostic Tester
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Verifies Vehicle Detection &rarr; Plate Detection &rarr; Crop &rarr; Preprocessing &rarr; EasyOCR &rarr; Indian Plate Format Validation.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs px-2.5 py-1 rounded bg-slate-800 text-slate-300 font-mono border border-slate-700">
                  Target: Indian Standard & Bharat Series
                </span>
              </div>
            </div>

            {/* Test Source Selection */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div
                onClick={() => setTestSource('camera')}
                className={`p-4 rounded-xl border cursor-pointer transition-all ${
                  testSource === 'camera'
                    ? 'bg-cyan-500/10 border-cyan-500/50 shadow-md ring-1 ring-cyan-500/20'
                    : 'bg-slate-900/40 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                    testSource === 'camera' ? 'bg-cyan-500/20 text-cyan-300' : 'bg-slate-800 text-slate-400'
                  }`}>
                    <Camera className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-slate-200">Source A: Live Camera 1 (Webcam)</h4>
                    <p className="text-xs text-slate-400 mt-0.5">Capture the active live frame from CAM-001</p>
                  </div>
                </div>
              </div>

              <div
                onClick={() => setTestSource('upload')}
                className={`p-4 rounded-xl border cursor-pointer transition-all ${
                  testSource === 'upload'
                    ? 'bg-cyan-500/10 border-cyan-500/50 shadow-md ring-1 ring-cyan-500/20'
                    : 'bg-slate-900/40 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                    testSource === 'upload' ? 'bg-cyan-500/20 text-cyan-300' : 'bg-slate-800 text-slate-400'
                  }`}>
                    <UploadCloud className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold text-slate-200">Source B: Upload Image or Video</h4>
                    <p className="text-xs text-slate-400 mt-0.5 truncate">
                      {testFile ? testFile.name : 'Upload test photo (e.g. TN01AB1234) or MP4 clip'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* File Input when Upload Source is Active */}
            {testSource === 'upload' && (
              <div className="p-4 rounded-xl border border-dashed border-slate-700 bg-slate-950/40 flex flex-col items-center justify-center text-center">
                <input
                  type="file"
                  id="anpr-file-input"
                  accept="image/*,video/*"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      setTestFile(e.target.files[0]);
                    }
                  }}
                  className="hidden"
                />
                <label
                  htmlFor="anpr-file-input"
                  className="cursor-pointer flex flex-col items-center gap-2 text-slate-400 hover:text-slate-200"
                >
                  <UploadCloud className="w-8 h-8 text-cyan-400" />
                  <span className="text-xs font-semibold text-cyan-400">Click to browse or drop media here</span>
                  <span className="text-[11px] text-slate-500">Supports JPEG, PNG, WEBP, MP4, AVI, MOV</span>
                  {testFile && (
                    <span className="text-xs font-mono text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded border border-emerald-500/30 mt-1">
                      Selected: {testFile.name} ({(testFile.size / 1024).toFixed(1)} KB)
                    </span>
                  )}
                </label>
              </div>
            )}

            {/* Run Button */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={handleRunAnprTest}
                disabled={isTesting || (testSource === 'upload' && !testFile)}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-bold text-xs flex items-center gap-2 transition-all shadow-md disabled:opacity-50"
              >
                {isTesting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Executing OCR Pipeline...
                  </>
                ) : (
                  <>
                    <Zap className="w-4 h-4" />
                    Run ANPR Pipeline Test
                  </>
                )}
              </button>
            </div>

            {/* Error Message */}
            {testError && (
              <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>Test Execution Failed: {testError}</span>
              </div>
            )}

            {/* Test Results Pipeline Inspection */}
            {testResult && (
              <div className="mt-4 pt-4 border-t border-slate-800 space-y-5 animate-fadeIn">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-slate-200 flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 text-emerald-400" />
                    Pipeline Breakdown Results ({testResult.processing_time_ms} ms)
                  </h4>
                  <span className={`text-xs font-mono font-bold px-2.5 py-1 rounded border ${
                    testResult.ocr.status === 'CONFIRMED'
                      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                      : testResult.ocr.status === 'LOW CONFIDENCE'
                      ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                      : 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                  }`}>
                    {testResult.ocr.status}
                  </span>
                </div>

                {/* Pipeline Step Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                  {/* Step 1: Vehicle */}
                  <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/50">
                    <div className="text-[11px] text-slate-400 font-medium">1. Vehicle Detection</div>
                    <div className="text-sm font-bold text-slate-100 mt-1 flex items-center gap-1.5">
                      {testResult.vehicle.detected ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                          DETECTED
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="w-4 h-4 text-rose-400" />
                          NOT DETECTED
                        </>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono mt-1">
                      Confidence: {(testResult.vehicle.confidence * 100).toFixed(0)}%
                    </div>
                  </div>

                  {/* Step 2: Plate */}
                  <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/50">
                    <div className="text-[11px] text-slate-400 font-medium">2. Plate Localization</div>
                    <div className="text-sm font-bold text-slate-100 mt-1 flex items-center gap-1.5">
                      {testResult.plate.detected ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                          DETECTED
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="w-4 h-4 text-rose-400" />
                          NOT DETECTED
                        </>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono mt-1">
                      BBox: {testResult.plate.bbox ? `[${testResult.plate.bbox.join(', ')}]` : 'None'}
                    </div>
                  </div>

                  {/* Step 3: OCR Result */}
                  <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/50">
                    <div className="text-[11px] text-slate-400 font-medium">3. License Plate Text</div>
                    <div className="text-base font-mono font-black text-cyan-300 mt-1 tracking-wider">
                      {testResult.ocr.text}
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono mt-1">
                      Confidence: {(testResult.ocr.confidence * 100).toFixed(0)}%
                    </div>
                  </div>

                  {/* Step 4: Indian Format */}
                  <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/50">
                    <div className="text-[11px] text-slate-400 font-medium">4. Indian Registration</div>
                    <div className="text-sm font-bold text-slate-100 mt-1 flex items-center gap-1.5">
                      {testResult.ocr.is_valid_indian_format ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                          <span className="text-emerald-400">VALID FORMAT</span>
                        </>
                      ) : (
                        <>
                          <span className="text-amber-400">UNVERIFIED / UNSTRUCTURED</span>
                        </>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono mt-1 flex items-center justify-between">
                      <span>Raw: '{testResult.ocr.raw_ocr}'</span>
                      {testResult.ocr.state_name && testResult.ocr.state_name !== 'Unknown' && (
                        <span className="text-cyan-400 font-semibold">{testResult.ocr.state_name}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className={`p-3.5 rounded-xl border flex items-center justify-between gap-4 ${
                  testResult.watchlist?.matched
                    ? 'bg-rose-500/10 border-rose-500/40'
                    : 'bg-emerald-500/10 border-emerald-500/30'
                }`}>
                  <div>
                    <div className="text-[11px] text-slate-400 font-medium">5. Active Suspect Watchlist</div>
                    <div className={`text-sm font-bold mt-1 ${testResult.watchlist?.matched ? 'text-rose-300' : 'text-emerald-300'}`}>
                      {testResult.watchlist?.matched
                        ? `THREAT MATCH — ${testResult.watchlist.plate_number}`
                        : 'NO ACTIVE THREAT MATCH'}
                    </div>
                    {testResult.watchlist?.matched && (
                      <div className="text-[10px] text-slate-300 mt-1">
                        Severity: {testResult.watchlist.severity || 'UNSPECIFIED'}
                        {testResult.watchlist.description ? ` · ${testResult.watchlist.description}` : ''}
                      </div>
                    )}
                  </div>
                  {testResult.watchlist?.matched
                    ? <AlertTriangle className="w-6 h-6 text-rose-400 shrink-0" />
                    : <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />}
                </div>

                {/* Visual Image Inspection Preview */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                  {/* Plate Crop */}
                  <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-950/60 flex flex-col items-center">
                    <div className="text-xs font-semibold text-slate-300 mb-2">Step A: Cropped Plate</div>
                    {testResult.plate.crop_base64 ? (
                      <img
                        src={testResult.plate.crop_base64}
                        alt="Plate Crop"
                        className="max-h-24 object-contain rounded border border-slate-700 bg-black"
                      />
                    ) : (
                      <div className="h-20 flex items-center justify-center text-xs text-slate-500 font-mono">No crop available</div>
                    )}
                  </div>

                  {/* Preprocessed Image */}
                  <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-950/60 flex flex-col items-center">
                    <div className="text-xs font-semibold text-slate-300 mb-2">Step B: CLAHE Preprocessed</div>
                    {testResult.plate.preprocessed_base64 ? (
                      <img
                        src={testResult.plate.preprocessed_base64}
                        alt="Preprocessed Plate"
                        className="max-h-24 object-contain rounded border border-slate-700 bg-black"
                      />
                    ) : (
                      <div className="h-20 flex items-center justify-center text-xs text-slate-500 font-mono">No image available</div>
                    )}
                  </div>

                  {/* Annotated Full Frame */}
                  <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-950/60 flex flex-col items-center">
                    <div className="text-xs font-semibold text-slate-300 mb-2">Step C: Annotated Frame</div>
                    {testResult.annotated_frame_base64 ? (
                      <img
                        src={testResult.annotated_frame_base64}
                        alt="Annotated Frame"
                        className="max-h-28 object-contain rounded border border-slate-700 bg-black"
                      />
                    ) : (
                      <div className="h-20 flex items-center justify-center text-xs text-slate-500 font-mono">No frame available</div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Filter / Search Bar */}
      {activeTab !== 'anpr-test' && (
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-500" />
          <input
            type="text"
            placeholder="Search by license plate, camera, sector..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 rounded-lg bg-slate-900/80 border border-slate-800 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500/50"
          />
        </div>

        {activeTab === 'records' && (
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Filter className="w-4 h-4 text-slate-500" />
            <select
              value={selectedType}
              onChange={e => setSelectedType(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-900/80 border border-slate-800 text-xs text-slate-300 focus:outline-none focus:border-cyan-500/50"
            >
              <option value="all">All Vehicle Types</option>
              <option value="Car">Car</option>
              <option value="SUV">SUV</option>
              <option value="Truck">Truck</option>
              <option value="Motorcycle">Motorcycle</option>
              <option value="Van">Van</option>
              <option value="Bus">Bus</option>
            </select>
          </div>
        )}
      </div>
      )}

      {/* TAB 1: VEHICLE DETECTIONS */}
      {activeTab === 'records' && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/40 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-800/50 text-slate-400 font-medium uppercase text-[10px] tracking-wider border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4">License Plate</th>
                  <th className="py-3 px-4">Type & Color</th>
                  <th className="py-3 px-4">Camera & Sector</th>
                  <th className="py-3 px-4">Detection Time</th>
                  <th className="py-3 px-4">Confidence</th>
                  <th className="py-3 px-4">Watchlist Match</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                {filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-8 text-slate-500">
                      No vehicle detection records match the current filters.
                    </td>
                  </tr>
                ) : (
                  filteredRecords.map(r => (
                    <tr key={r.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 px-4">
                        <span className="font-mono font-bold px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-cyan-300">
                          {r.plateNumber || 'UNKNOWN'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-medium text-slate-200">{r.vehicleType}</span>
                        {r.vehicleColor && <span className="text-slate-400 ml-1.5">({r.vehicleColor})</span>}
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-200">{r.cameraName}</div>
                        <div className="text-[11px] text-slate-500">{r.sector}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-400 font-mono text-[11px]">
                        {r.detectedAt ? new Date(r.detectedAt).toLocaleString() : (r.createdAt ? new Date(r.createdAt).toLocaleString() : 'Recently')}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <div className="w-16 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-cyan-400 rounded-full"
                              style={{ width: `${Math.round((r.plateConfidence ?? 0.85) * 100)}%` }}
                            />
                          </div>
                          <span className="font-mono text-[11px]">{Math.round((r.plateConfidence ?? 0.85) * 100)}%</span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        {r.isSuspect ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-red-500/15 text-red-400 border border-red-500/30">
                            <AlertTriangle className="w-3 h-3" />
                            SUSPECT MATCH
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-800 text-slate-400 border border-slate-700">
                            Clear
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: ANPR RECORDS */}
      {activeTab === 'anpr' && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/40 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-800/50 text-slate-400 font-medium uppercase text-[10px] tracking-wider border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4">Plate Number</th>
                  <th className="py-3 px-4">Vehicle Classification</th>
                  <th className="py-3 px-4">Capture Point</th>
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">OCR Confidence</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                {anprRecords.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-8 text-slate-500">
                      No ANPR plate capture records recorded yet.
                    </td>
                  </tr>
                ) : (
                  anprRecords.map(r => (
                    <tr key={r.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-cyan-300">
                        {r.plateNumber}
                      </td>
                      <td className="py-3 px-4">
                        {r.vehicleType} {r.vehicleColor ? `• ${r.vehicleColor}` : ''}
                      </td>
                      <td className="py-3 px-4 text-slate-300">
                        {r.cameraName} ({r.sector})
                      </td>
                      <td className="py-3 px-4 text-slate-400 font-mono text-[11px]">
                        {r.detectedAt ? new Date(r.detectedAt).toLocaleString() : (r.createdAt ? new Date(r.createdAt).toLocaleString() : 'Recently')}
                      </td>
                      <td className="py-3 px-4 font-mono">
                        {Math.round((r.plateConfidence ?? 0.85) * 100)}%
                      </td>
                      <td className="py-3 px-4">
                        {r.isSuspect ? (
                          <span className="text-red-400 font-medium flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5" /> Flagged
                          </span>
                        ) : (
                          <span className="text-emerald-400 font-medium flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: SUSPECT WATCHLIST */}
      {activeTab === 'suspects' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {suspects.length === 0 ? (
            <div className="col-span-full text-center py-12 rounded-xl border border-slate-800 bg-slate-900/40 text-slate-500">
              No suspect vehicles on the active watchlist.
            </div>
          ) : (
            suspects.map(s => (
              <div
                key={s.id}
                className="p-4 rounded-xl border border-slate-800 bg-slate-900/60 hover:border-slate-700 transition-all flex flex-col justify-between space-y-3.5"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-sm px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-red-400">
                      {s.plateNumber}
                    </span>
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${getSeverityBadge(s.severity)}`}>
                      {s.severity}
                    </span>
                  </div>

                  <div className="mt-2.5">
                    <div className="text-xs font-semibold text-slate-200">
                      {s.vehicleType} {s.vehicleColor ? `• ${s.vehicleColor}` : ''}
                    </div>
                    <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                      {s.description || 'No detailed intelligence description provided.'}
                    </p>
                    {s.notes && (
                      <p className="text-[11px] text-amber-400/80 mt-1 bg-amber-500/5 p-1.5 rounded border border-amber-500/10">
                        {s.notes}
                      </p>
                    )}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-500">
                  <span>Detections: <strong className="text-slate-300 font-mono">{s.detectionCount}</strong></span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleDeleteSuspect(s.id)}
                      title="Delete record"
                      className="p-1 rounded text-slate-500 hover:text-red-400 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ADD SUSPECT VEHICLE MODAL */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-400" />
                Add Suspect Vehicle
              </h3>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="text-slate-500 hover:text-slate-300 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddSuspect} className="space-y-3.5 text-xs">
              {formError && <div role="alert" className="rounded border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-rose-300">{formError}</div>}
              <div>
                <label className="block text-slate-400 font-medium mb-1">License Plate Number *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. TN01AB1234"
                  value={newPlate}
                  onChange={e => setNewPlate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700 font-mono text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-medium mb-1">Vehicle Type</label>
                  <select
                    value={newType}
                    onChange={e => setNewType(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-200 focus:outline-none focus:border-cyan-500"
                  >
                    <option value="SUV">SUV</option>
                    <option value="Car">Car</option>
                    <option value="Truck">Truck</option>
                    <option value="Motorcycle">Motorcycle</option>
                    <option value="Van">Van</option>
                    <option value="Bus">Bus</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 font-medium mb-1">Color</label>
                  <input
                    type="text"
                    placeholder="e.g. Black"
                    value={newColor}
                    onChange={e => setNewColor(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-200 focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 font-medium mb-1">Threat Severity</label>
                <select
                  value={newSeverity}
                  onChange={e => setNewSeverity(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-200 focus:outline-none focus:border-cyan-500"
                >
                  <option value="LOW">LOW</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="HIGH">HIGH</option>
                  <option value="CRITICAL">CRITICAL</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-400 font-medium mb-1">Intelligence Description</label>
                <textarea
                  rows={2}
                  placeholder="Reason for flagging, associated suspects, intelligence briefing..."
                  value={newDesc}
                  onChange={e => setNewDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-medium mb-1">Tactical Notes</label>
                <input
                  type="text"
                  placeholder="Checkpoint evasion, border sector sighting..."
                  value={newNotes}
                  onChange={e => setNewNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-1.5 rounded-lg text-xs font-semibold text-slate-900 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 transition-colors"
                >
                  {isSubmitting ? 'Saving...' : 'Add Suspect'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
