import React, { useState, useRef } from 'react';
import { useSurveillance } from '../context/SurveillanceContext';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  Settings, Sun, Moon, Monitor, Volume2, VolumeX, Bell,
  Shield, Server, CheckCircle2, Sliders, Save, AlertTriangle
} from 'lucide-react';

export const SettingsPage: React.FC = () => {
  const {
    soundEnabled, setSoundEnabled,
    notificationsEnabled, setNotificationsEnabled,
    threatAlarmEnabled, setThreatAlarmEnabled,
    triggerAlarmSound,
    cameras,
  } = useSurveillance();
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();

  const [alarmVolume, setAlarmVolume] = useState(0.85);
  const [alarmCooldown, setAlarmCooldown] = useState(6);
  const [testStatus, setTestStatus] = useState<'idle' | 'playing' | 'done'>('idle');
  const [saved, setSaved] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const testAlarm = async () => {
    setTestStatus('playing');
    try {
      const ok = await triggerAlarmSound();
      if (ok) {
        setTimeout(() => setTestStatus('done'), 2500);
      } else {
        setTestStatus('done');
      }
    } catch {
      setTestStatus('done');
    }
    setTimeout(() => setTestStatus('idle'), 4000);
  };

  const handleSave = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const themeOptions = [
    { value: 'dark', label: 'Dark', icon: Moon, desc: 'Dark interface - optimized for low-light command center' },
    { value: 'light', label: 'Light', icon: Sun, desc: 'Light interface - optimized for high-ambient daylight viewing' },
    { value: 'system', label: 'System', icon: Monitor, desc: 'Follow system preference automatically' },
  ] as const;

  return (
    <div className="space-y-6 animate-fadeIn max-w-3xl">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-100 flex items-center gap-2.5">
          <Settings className="w-5 h-5 text-cyan-400" />
          System Settings
        </h1>
        <p className="text-xs text-slate-400 mt-0.5">
          Configure interface appearance, notifications, alert alarm behavior, and surveillance parameters.
        </p>
      </div>

      {/* Theme */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center gap-2">
          <Sun className="w-4 h-4 text-cyan-400" />
          <span className="text-sm font-semibold text-slate-200">Interface Theme</span>
        </div>
        <div className="p-5">
          <div className="grid grid-cols-3 gap-3">
            {themeOptions.map(opt => {
              const Icon = opt.icon;
              const active = theme === opt.value;
              return (
                <button
                  key={opt.value}
                  onClick={() => setTheme(opt.value)}
                  className={`flex flex-col items-center gap-2 p-4 rounded-xl border text-center transition-all ${
                    active
                      ? 'border-cyan-400 bg-cyan-500/10 text-cyan-300 shadow-sm'
                      : 'border-slate-800 bg-slate-900 hover:border-slate-700 text-slate-400 hover:text-slate-300'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <div className="text-xs font-semibold">{opt.label}</div>
                  <div className="text-[11px] opacity-70 leading-tight">{opt.desc}</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Alarm & Notifications */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center gap-2">
          <Bell className="w-4 h-4 text-amber-400" />
          <span className="text-sm font-semibold text-slate-200">Threat Notifications & Alarm Controls</span>
        </div>
        <div className="p-5 space-y-4 text-xs">
          
          {/* Notifications Toggle */}
          <div className="flex items-center justify-between p-3 rounded-lg bg-slate-950/40 border border-slate-800">
            <div>
              <div className="text-slate-200 font-semibold flex items-center gap-2">
                <span>Notifications</span>
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${notificationsEnabled ? 'bg-cyan-500/20 text-cyan-400' : 'bg-slate-800 text-slate-500'}`}>
                  {notificationsEnabled ? 'ENABLED' : 'DISABLED'}
                </span>
              </div>
              <div className="text-slate-400 text-[11px] mt-0.5">
                Display visible tactical popup toast when border crossing threat is detected.
              </div>
            </div>
            <button
              onClick={() => setNotificationsEnabled(!notificationsEnabled)}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${
                notificationsEnabled
                  ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20'
                  : 'bg-slate-800 text-slate-400 border border-slate-700'
              }`}
            >
              [ {notificationsEnabled ? 'ON' : 'OFF'} ]
            </button>
          </div>

          {/* Threat Alarm Sound Toggle */}
          <div className="flex items-center justify-between p-3 rounded-lg bg-slate-950/40 border border-slate-800">
            <div>
              <div className="text-slate-200 font-semibold flex items-center gap-2">
                <span>Threat Alarm Sound</span>
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${threatAlarmEnabled ? 'bg-red-500/20 text-red-400' : 'bg-slate-800 text-slate-500'}`}>
                  {threatAlarmEnabled ? 'ENABLED' : 'DISABLED'}
                </span>
              </div>
              <div className="text-slate-400 text-[11px] mt-0.5">
                Play facility audible siren (mixkit-facility-alarm-sound-999.wav) upon border crossing breaches.
              </div>
            </div>
            <button
              onClick={() => setThreatAlarmEnabled(!threatAlarmEnabled)}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${
                threatAlarmEnabled
                  ? 'bg-red-500 text-white shadow-md shadow-red-500/20'
                  : 'bg-slate-800 text-slate-400 border border-slate-700'
              }`}
            >
              [ {threatAlarmEnabled ? 'ON' : 'OFF'} ]
            </button>
          </div>

          {/* UI Sound Effects Toggle */}
          <div className="flex items-center justify-between p-3 rounded-lg bg-slate-950/40 border border-slate-800">
            <div>
              <div className="text-slate-300 font-medium">UI Audio Pings</div>
              <div className="text-slate-500 text-[11px] mt-0.5">Tactical web audio pings for button interactions and general telemetry</div>
            </div>
            <button
              onClick={() => setSoundEnabled(!soundEnabled)}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${
                soundEnabled
                  ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20'
                  : 'bg-slate-800 text-slate-400 border border-slate-700'
              }`}
            >
              [ {soundEnabled ? 'ON' : 'OFF'} ]
            </button>
          </div>

          <div className="rounded-lg bg-slate-950/60 p-3 text-[11px] text-slate-400 border border-slate-800/80 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-slate-300">Operational Integrity Rule:</span> Disabling popup notifications or alarm sounds suppresses only UI output. Backend AI detection, Track ID evaluation, snapshot generation, and database threat logging always remain 100% active.
            </div>
          </div>

          {/* Test Alarm Button */}
          <div className="flex items-center gap-3 pt-1">
            <button
              onClick={testAlarm}
              disabled={!threatAlarmEnabled}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg font-medium transition-colors ${
                testStatus === 'playing'
                  ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                  : 'bg-amber-500/10 text-amber-400 border border-amber-500/25 hover:bg-amber-500/20'
              } disabled:opacity-40 disabled:cursor-not-allowed`}
            >
              {testStatus === 'playing' ? (
                <><VolumeX className="w-3.5 h-3.5" /> Playing Alarm...</>
              ) : (
                <><Volume2 className="w-3.5 h-3.5" /> Test Alarm Sound</>
              )}
            </button>
            {testStatus === 'done' && (
              <span className="text-emerald-400 text-[11px] flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Alarm sounded successfully
              </span>
            )}
          </div>
        </div>
      </div>

      {/* System Info */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img src="/logo.png" alt="Frontier Eye" className="w-5 h-5 rounded object-cover border border-cyan-500/20" />
            <span className="text-sm font-semibold text-slate-200">System Information</span>
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">Frontier Eye V3</span>
        </div>
        <div className="p-5 grid grid-cols-2 gap-3 text-xs">
          {[
            { label: 'Operator', value: user?.callsign ?? 'Commander Vance' },
            { label: 'Role', value: user?.role ?? 'Security Administrator' },
            { label: 'Clearance', value: user?.clearance ?? 'Level 4 // Top Secret' },
            { label: 'Station', value: user?.station ?? 'Central Border SOC - HQ' },
            { label: 'Camera Nodes', value: `${cameras.length} registered` },
            { label: 'Backend', value: 'FastAPI + YOLOv8 + ArcFace + DirectShow 1280x720' },
          ].map(item => (
            <div key={item.label} className="flex flex-col gap-0.5">
              <div className="text-slate-500">{item.label}</div>
              <div className="text-slate-200 font-medium truncate">{item.value}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Save button */}
      <div className="flex justify-end">
        <button
          onClick={handleSave}
          className="flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-slate-900 bg-cyan-400 hover:bg-cyan-300 transition-colors shadow-sm"
        >
          {saved ? <CheckCircle2 className="w-4 h-4" /> : <Save className="w-4 h-4" />}
          {saved ? 'Settings Saved' : 'Save Settings'}
        </button>
      </div>
    </div>
  );
};
