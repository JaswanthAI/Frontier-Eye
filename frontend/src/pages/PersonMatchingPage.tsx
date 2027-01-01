import { FaceRecords } from '../components/common/FaceRecords';
import { apiAssetUrl, apiFetch, API_BASE_URL } from '../api/apiClient';
import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  ScanFace, UploadCloud, CheckCircle2, AlertTriangle, Camera,
  MapPin, Clock, X, Search, User, FileImage, Loader2
} from 'lucide-react';

interface MatchResult {
  id: string;
  name?: string;
  trackingId: string;
  cameraId: string;
  cameraName: string;
  location: string;
  sector: string;
  confidence: number;
  matchType: 'EXACT' | 'LIKELY' | 'POSSIBLE';
  timestamp: string;
  boundingBox?: { x: number; y: number; w: number; h: number };
  snapshotUrl?: string;
}

interface MatchResponse {
  query_embedding: number[];
  matches: MatchResult[];
  total_checked: number;
  match_threshold: number;
  processing_time_ms: number;
}

const API_BASE = API_BASE_URL;

export const PersonMatchingPage: React.FC = () => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [results, setResults] = useState<MatchResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<{ total_checked: number; processing_time_ms: number; match_threshold: number } | null>(null);
  const [faceIndex, setFaceIndex] = useState<number | null>(null);
  const [faces, setFaces] = useState<{ index: number; preview: string }[]>([]);
  const [detecting, setDetecting] = useState(false);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);
  const detectFaces = async () => {
    if (!selectedFile) return;
    setDetecting(true); setError(null);
    try {
      const body = new FormData(); body.append('file', selectedFile);
      const found = await apiFetch<{ index: number; preview: string }[]>('/persons/faces', { method: 'POST', body });
      setFaces(found); setFaceIndex(found.length === 1 ? 0 : null);
    } catch (e) { setError(e instanceof Error ? e.message : 'Face detection failed'); }
    finally { setDetecting(false); }
  };
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('Please upload an image file (JPEG, PNG, WEBP).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Image must be smaller than 10 MB.');
      return;
    }
    setError(null);
    setResults(null);
    setSelectedFile(file);
    setFaceIndex(null); setFaces([]);
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
  };

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }, []);

  const onDragOver = (e: React.DragEvent) => { e.preventDefault(); setIsDragging(true); };
  const onDragLeave = () => setIsDragging(false);

  const clearFile = () => {
    setSelectedFile(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setResults(null);
    setError(null);
    setMeta(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const runMatch = async () => {
    if (!selectedFile) return;
    setIsSearching(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      if (faceIndex !== null) fd.append('face_index', String(faceIndex));
      const token = localStorage.getItem('surv_token');
      const res = await fetch(`${API_BASE}/persons/match`, {
        method: 'POST',
        body: fd,
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail ?? `HTTP ${res.status}`);
      }
      const data: MatchResponse = await res.json();
      setResults(data.matches ?? []);
      setMeta({ total_checked: data.total_checked, processing_time_ms: data.processing_time_ms, match_threshold: data.match_threshold });
    } catch (err: any) {
      setError(err.message ?? 'Face matching request failed. Ensure the backend is running.');
    } finally {
      setIsSearching(false);
    }
  };

  const getMatchBadge = (type: MatchResult['matchType']) => {
    switch (type) {
      case 'EXACT': return 'bg-rose-500/15 text-rose-400 border border-rose-500/30';
      case 'LIKELY': return 'bg-amber-500/15 text-amber-400 border border-amber-500/30';
      default: return 'bg-cyan-500/15 text-cyan-400 border border-cyan-500/30';
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-100 flex items-center gap-2.5">
          <ScanFace className="w-5 h-5 text-violet-400" />
          Face-Based Person Matching
        </h1>
        <p className="text-xs text-slate-400 mt-0.5">
          Upload a reference photo. The system uses ArcFace embeddings to search all active detection records.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">

        {/* Upload Panel */}
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-slate-300">Reference Image</h2>

          {/* Drop Zone */}
          <div
            onDrop={onDrop}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onClick={() => !selectedFile && fileInputRef.current?.click()}
            className={`relative rounded-xl border-2 border-dashed transition-all cursor-pointer ${
              isDragging
                ? 'border-violet-400 bg-violet-500/10'
                : selectedFile
                  ? 'border-slate-700 bg-slate-900/40 cursor-default'
                  : 'border-slate-700 bg-slate-900/40 hover:border-slate-600 hover:bg-slate-900/60'
            }`}
            style={{ minHeight: '240px' }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
            />

            {previewUrl && selectedFile ? (
              <div className="relative p-4">
                <button
                  onClick={(e) => { e.stopPropagation(); clearFile(); }}
                  className="absolute top-2 right-2 z-10 p-1.5 rounded-full bg-slate-800 border border-slate-700 text-slate-400 hover:text-rose-400 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
                <img
                  src={previewUrl}
                  alt="Reference image"
                  className="w-full h-52 object-contain rounded-lg"
                />
                <div className="mt-3 flex items-center gap-2 text-xs text-slate-400">
                  <FileImage className="w-3.5 h-3.5" />
                  <span className="truncate">{selectedFile.name}</span>
                  <span className="shrink-0 text-slate-500">({(selectedFile.size / 1024).toFixed(0)} KB)</span>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center h-60 gap-3 text-slate-500 p-4">
                <UploadCloud className={`w-12 h-12 ${isDragging ? 'text-violet-400' : 'text-slate-600'} transition-colors`} />
                <div className="text-center">
                  <div className="text-sm font-medium text-slate-300">Drop an image or click to upload</div>
                  <div className="text-xs text-slate-500 mt-1">Supports JPEG, PNG, WEBP — max 10 MB</div>
                </div>
              </div>
            )}
          </div>

          <button disabled={!selectedFile || detecting} onClick={() => void detectFaces()} className="text-sm text-violet-400 disabled:opacity-40">{detecting ? 'Detecting faces...' : 'Detect / select face'}</button>
          <div className="flex gap-2">{faces.map(face => <button key={face.index} aria-label={`Select face ${face.index + 1}`} onClick={() => setFaceIndex(face.index)} className={`border-2 rounded ${faceIndex === face.index ? 'border-violet-400' : 'border-slate-700'}`}><img src={face.preview} alt={`Face ${face.index + 1}`} className="w-16 h-16 object-cover" /></button>)}</div>
          {error && (
            <div className="px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-400 text-xs flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              {error}
            </div>
          )}

          <button
            onClick={runMatch}
            disabled={!selectedFile || isSearching}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-semibold text-slate-900 bg-violet-400 hover:bg-violet-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm"
          >
            {isSearching ? (
              <><Loader2 className="w-4 h-4 animate-spin" /> Searching detection records...</>
            ) : (
              <><Search className="w-4 h-4" /> Run Face Match</>
            )}
          </button>

          {meta && (
            <div className="px-3.5 py-2.5 rounded-lg bg-slate-900/60 border border-slate-800 text-xs text-slate-400 grid grid-cols-3 gap-3">
              <div className="text-center">
                <div className="text-slate-200 font-semibold font-mono">{meta.total_checked}</div>
                <div className="text-[10px]">Records Checked</div>
              </div>
              <div className="text-center border-x border-slate-800">
                <div className="text-slate-200 font-semibold font-mono">{meta.processing_time_ms}ms</div>
                <div className="text-[10px]">Processing Time</div>
              </div>
              <div className="text-center">
                <div className="text-slate-200 font-semibold font-mono">{((meta.match_threshold ?? 0.6) * 100).toFixed(0)}%</div>
                <div className="text-[10px]">Threshold</div>
              </div>
            </div>
          )}
        </div>

        {/* Results Panel */}
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-slate-300">
            Match Results
            {results !== null && (
              <span className="ml-2 text-xs font-normal text-slate-400">
                — {results.length} match{results.length !== 1 ? 'es' : ''} found
              </span>
            )}
          </h2>

          {results === null ? (
            <div className="h-64 rounded-xl border border-dashed border-slate-800 flex flex-col items-center justify-center gap-3 text-slate-500">
              <User className="w-10 h-10 text-slate-700" />
              <div className="text-sm text-slate-500">Upload an image and run the search</div>
              <div className="text-xs text-slate-600">Results will appear here</div>
            </div>
          ) : results.length === 0 ? (
            <div className="h-64 rounded-xl border border-dashed border-slate-800 flex flex-col items-center justify-center gap-3 text-slate-500">
              <CheckCircle2 className="w-10 h-10 text-emerald-500/50" />
              <div className="text-sm">No matches found in detection records</div>
              <div className="text-xs text-slate-600">No stored face met the matching threshold</div>
            </div>
          ) : (
            <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1">
              {results.map(r => (
                <div key={r.id} className={`p-4 rounded-xl border transition-all ${
                  r.matchType === 'EXACT' ? 'border-rose-500/25 bg-rose-500/5' :
                  r.matchType === 'LIKELY' ? 'border-amber-500/25 bg-amber-500/5' :
                  'border-slate-800 bg-slate-900/50'
                }`}>
                  <div className="flex items-center justify-between mb-2.5">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${getMatchBadge(r.matchType)}`}>
                      {r.matchType}
                    </span>
                    <span className="text-xs font-mono font-bold text-slate-200">
                      {(r.confidence * 100).toFixed(1)}% similarity
                    </span>
                  </div>

                  <div className="w-full bg-slate-800 rounded-full h-1.5 mb-3 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${r.matchType === 'EXACT' ? 'bg-rose-400' : r.matchType === 'LIKELY' ? 'bg-amber-400' : 'bg-cyan-400'}`}
                      style={{ width: `${r.confidence * 100}%` }}
                    />
                  </div>

                  {r.snapshotUrl ? (
                    <img src={apiAssetUrl(r.snapshotUrl)} alt="Matched face" className="w-16 h-16 object-cover rounded mb-2" />
                  ) : (
                    <div className="w-16 h-16 rounded mb-2 bg-slate-800 text-[10px] text-slate-500 flex items-center justify-center text-center px-1">Image unavailable</div>
                  )}
                  {r.name && <div className="text-sm mb-2">{r.name}</div>}
                  <div className="space-y-1.5 text-xs text-slate-400">
                    <div className="flex items-center gap-2">
                      <Camera className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-slate-200 font-medium">{r.cameraName}</span>
                      <span className="text-slate-500">({r.cameraId})</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      <span>{r.sector} — {r.location}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span className="font-mono">{r.timestamp}</span>
                    </div>
                    {r.trackingId && (
                      <div className="text-[10px] font-mono text-slate-500">
                        Tracking ID: #{r.trackingId}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <FaceRecords file={selectedFile} faceIndex={faceIndex} />
    </div>
  );
};
