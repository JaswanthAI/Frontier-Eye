import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { ShieldAlert, Lock, User, Key, Terminal, Loader2 } from 'lucide-react';

export const LoginPage: React.FC = () => {
  const { login, demoLogin } = useAuth();
  const [username, setUsername] = useState('vance.s');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) { setError('Please enter operator credentials'); return; }
    setLoading(true);
    setError(null);
    try {
      const ok = await login(username, password);
      if (!ok) setError('Invalid username or password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen w-full relative flex items-center justify-center p-4 overflow-hidden select-none font-sans"
      style={{ background: 'var(--bg-root)' }}
    >
      {/* Subtle background — concentric rings (very low opacity) */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        {[700, 520, 360, 210].map((size, i) => (
          <div
            key={i}
            className="absolute rounded-full"
            style={{
              width: size, height: size,
              border: '1px solid rgba(255,255,255,0.04)',
            }}
          />
        ))}
      </div>

      {/* Corner meta labels */}
      <div className="absolute top-6 left-6 font-mono text-[11px] text-slate-600 space-y-1 hidden sm:block">
        <div>SYS: SURV-NET // KASHMIR-LADAKH SECTOR</div>
        <div>STATION: CENTRAL BORDER SOC-HQ</div>
        <div>CIPHER: AES-256-GCM HARDENED</div>
      </div>

      <div className="absolute top-6 right-6 font-mono text-[11px] text-right space-y-1 hidden sm:block">
        <div className="flex items-center justify-end gap-2 text-emerald-400/80">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 indicator-pulse" />
          <span>Surveillance Network Online</span>
        </div>
        <div className="text-slate-600">DEFCON STATUS: GUARDED // COND-2</div>
        <div className="text-slate-600">OPTICAL NODES: 128/128 SYNCHRONIZED</div>
      </div>

      {/* Auth Card — Glass Level 3 */}
      <div
        className="glass-overlay rounded-2xl w-full max-w-md p-8 relative z-10"
      >
        {/* Header */}
        <div className="text-center space-y-2 mb-8">
          <div
            className="inline-flex items-center justify-center w-16 h-16 rounded-2xl mb-3 overflow-hidden border border-cyan-500/30 shadow-[0_0_30px_rgba(6,182,212,0.25)] bg-slate-900/80"
          >
            <img src="/logo.png" alt="Frontier Eye Logo" className="w-full h-full object-cover" />
          </div>

          <h1 className="text-xl sm:text-2xl font-bold tracking-wide text-slate-100 uppercase">
            AI Border Surveillance
          </h1>
          <p className="text-xs font-mono text-cyan-400/80 tracking-wider">
            INTELLIGENT VIDEO ANALYTICS PLATFORM
          </p>
          <p className="text-[11px] font-mono text-slate-500">
            SECURE COMMAND CENTER ACCESS PORTAL
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4 font-mono text-xs">
          {error && (
            <div className="p-2.5 rounded-lg text-red-400 text-xs"
                 style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)' }}>
              {error}
            </div>
          )}

          <div>
            <label className="block text-slate-400 mb-1.5 font-semibold text-[11px] tracking-wider uppercase">
              Operator Callsign / Username
            </label>
            <div className="relative">
              <User className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
              <input
                type="text"
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="e.g. vance.s"
                className="w-full glass-inset rounded-lg pl-9 pr-3 py-2.5 text-slate-200 text-xs transition-all"
              />
            </div>
          </div>

          <div>
            <label className="block text-slate-400 mb-1.5 font-semibold text-[11px] tracking-wider uppercase">
              Security Clearance Cipher
            </label>
            <div className="relative">
              <Key className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full glass-inset rounded-lg pl-9 pr-3 py-2.5 text-slate-200 text-xs transition-all"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full mt-2 py-3 px-4 rounded-xl font-bold tracking-wider uppercase transition-all active:scale-[0.99] flex items-center justify-center gap-2 text-white text-sm"
            style={{
              background: loading ? 'rgba(6,182,212,0.25)' : 'rgba(6,182,212,0.18)',
              border: '1px solid rgba(6,182,212,0.35)',
              boxShadow: '0 2px 16px rgba(6,182,212,0.12)',
            }}
            onMouseEnter={e => {
              if (!loading) (e.currentTarget as HTMLElement).style.background = 'rgba(6,182,212,0.26)';
            }}
            onMouseLeave={e => {
              if (!loading) (e.currentTarget as HTMLElement).style.background = 'rgba(6,182,212,0.18)';
            }}
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
            <span>{loading ? 'AUTHENTICATING…' : 'SECURE LOGIN'}</span>
          </button>
        </form>

        {/* Demo Login */}
        <div className="mt-5 pt-4 border-t flex flex-col gap-2" style={{ borderColor: 'var(--glass-border)' }}>
          <button
            onClick={demoLogin}
            type="button"
            className="w-full py-2 px-3 rounded-lg text-cyan-400/80 font-mono text-xs flex items-center justify-center gap-2 transition-colors"
            style={{ border: '1px dashed rgba(6,182,212,0.25)', background: 'rgba(6,182,212,0.05)' }}
            onMouseEnter={e => (e.currentTarget.style.background = 'rgba(6,182,212,0.09)')}
            onMouseLeave={e => (e.currentTarget.style.background = 'rgba(6,182,212,0.05)')}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>One-Click Operator Demo Login (SecOps Lead L4)</span>
          </button>
        </div>

        {/* Footer Warning */}
        <div className="mt-6 text-center space-y-1 font-mono">
          <div className="text-[11px] text-red-400/70 font-semibold tracking-wider uppercase">
            Authorized Personnel Only
          </div>
          <div className="text-[10px] text-slate-600">
            Unlawful access attempts are logged and reported to Military Police.
          </div>
        </div>
      </div>

      {/* Bottom version ticker */}
      <div className="absolute bottom-4 left-0 right-0 text-center font-mono text-[10px] text-slate-700">
        AI BORDER SURVEILLANCE SUITE v4.8.2 // SECURE DISTRIBUTED NODE
      </div>
    </div>
  );
};
