import { useEffect, useState } from 'react';
import { api, apiAssetUrl, apiFetch } from '../../api/apiClient';

interface FaceRecord { id: string; name: string; details: string; image_path: string; created_at: string; embedding_dim: number }

export function FaceRecords({ file, faceIndex }: { file: File | null; faceIndex: number | null }) {
  const [records, setRecords] = useState<FaceRecord[]>([]);
  const [name, setName] = useState('');
  const [details, setDetails] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    apiFetch<FaceRecord[]>(`/persons/records?skip=${page * 25}&limit=25`, { signal: controller.signal })
      .then(setRecords).catch(e => { if (!controller.signal.aborted) setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [page, revision]);
  async function save() {
    setBusy(true); setError('');
    try {
      if (editing) await api.patch(`/persons/records/${editing}`, { name, details });
      else {
        if (!file) throw new Error('Upload a reference image first.');
        const body = new FormData();
        body.append('file', file); body.append('name', name); body.append('details', details);
        if (faceIndex !== null) body.append('face_index', String(faceIndex));
        await apiFetch('/persons/records', { method: 'POST', body });
      }
      setName(''); setDetails(''); setEditing(null); setRevision(n => n + 1);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save record'); }
    finally { setBusy(false); }
  }
  async function remove(id: string) {
    if (!window.confirm('Delete this registered person record?')) return;
    try { await api.delete(`/persons/records/${id}`); setRevision(n => n + 1); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not delete record'); }
  }
  return <section className="space-y-3 rounded-xl border border-slate-800 p-4">
    <h2 className="text-sm font-semibold text-slate-200">Registered Face Records</h2>
    <form onSubmit={e => { e.preventDefault(); void save(); }} className="flex flex-wrap gap-3">
      <input aria-label="Person name" required maxLength={160} value={name} onChange={e => setName(e.target.value)} placeholder="Person name" className="bg-slate-900 border border-slate-700 rounded p-2 text-sm" />
      <input aria-label="Person details" maxLength={4000} value={details} onChange={e => setDetails(e.target.value)} placeholder="Details" className="bg-slate-900 border border-slate-700 rounded p-2 text-sm flex-1" />
      <button disabled={busy || (!editing && !file)} className="px-3 py-2 rounded bg-violet-400 text-slate-900 disabled:opacity-40">{busy ? 'Saving...' : editing ? 'Save details' : 'Register selected face'}</button>
      {editing && <button type="button" onClick={() => { setEditing(null); setName(''); setDetails(''); }}>Cancel edit</button>}
    </form>
    {error && <div role="alert" className="text-rose-400 text-sm">{error} <button onClick={() => { setError(''); setRevision(n => n + 1); }}>Retry</button></div>}
    {loading ? <p role="status">Loading face records...</p> : records.length === 0 ? <p className="text-sm text-slate-400">No registered records on this page.</p> : records.map(record => <div key={record.id} className="flex items-center gap-3 border-t border-slate-800 pt-3 text-sm">
      <img src={apiAssetUrl(record.image_path)} alt={record.name} className="w-12 h-12 rounded object-cover" />
      <div className="flex-1"><div>{record.name}</div><div className="text-slate-400">{record.details}</div><div className="text-xs text-slate-500">{record.id} · {new Date(record.created_at).toLocaleString()} {record.embedding_dim !== 512 && '· Embedding unavailable'}</div></div>
      <button onClick={() => { setEditing(record.id); setName(record.name); setDetails(record.details); }}>Edit</button>
      <button className="text-rose-400" onClick={() => void remove(record.id)}>Delete</button>
    </div>)}
    <div className="flex gap-4 text-sm"><button disabled={page === 0} onClick={() => setPage(n => n - 1)}>Previous</button><span>Page {page + 1}</span><button disabled={records.length < 25} onClick={() => setPage(n => n + 1)}>Next</button></div>
  </section>;
}
