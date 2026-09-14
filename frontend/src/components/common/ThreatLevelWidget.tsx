import React from 'react';
import { ThreatLevel } from '../../context/SurveillanceContext';
import { ShieldAlert, AlertTriangle, ShieldCheck, Shield } from 'lucide-react';

interface ThreatLevelWidgetProps {
  level: ThreatLevel;
  activeCount: number;
  crossingsCount: number;
  variant?: 'large' | 'compact';
}

export const ThreatLevelWidget: React.FC<ThreatLevelWidgetProps> = ({
  level,
  activeCount,
  crossingsCount,
  variant = 'large',
}) => {
  const configs: Record<ThreatLevel, {
    bg: string;
    border: string;
    text: string;
    subtext: string;
    indicator: string;
    icon: React.ReactNode;
  }> = {
    CRITICAL: {
      bg: 'bg-red-950/40',
      border: 'border-red-500/60',
      text: 'text-red-400',
      subtext: 'text-red-300/80',
      indicator: 'bg-red-500',
      icon: <ShieldAlert className="w-5 h-5 text-red-400 animate-pulse" />,
    },
    HIGH: {
      bg: 'bg-red-950/30',
      border: 'border-red-500/40',
      text: 'text-red-400',
      subtext: 'text-red-300/80',
      indicator: 'bg-red-500',
      icon: <ShieldAlert className="w-5 h-5 text-red-400" />,
    },
    ELEVATED: {
      bg: 'bg-amber-950/30',
      border: 'border-amber-500/40',
      text: 'text-amber-400',
      subtext: 'text-amber-300/80',
      indicator: 'bg-amber-500',
      icon: <AlertTriangle className="w-5 h-5 text-amber-400" />,
    },
    GUARDED: {
      bg: 'bg-cyan-950/30',
      border: 'border-cyan-500/40',
      text: 'text-cyan-400',
      subtext: 'text-cyan-300/80',
      indicator: 'bg-cyan-500',
      icon: <Shield className="w-5 h-5 text-cyan-400" />,
    },
    LOW: {
      bg: 'bg-emerald-950/30',
      border: 'border-emerald-500/40',
      text: 'text-emerald-400',
      subtext: 'text-emerald-300/80',
      indicator: 'bg-emerald-500',
      icon: <ShieldCheck className="w-5 h-5 text-emerald-400" />,
    },
  };

  const config = configs[level];

  if (variant === 'compact') {
    return (
      <div className={`flex items-center gap-2 px-3 py-1.5 rounded border ${config.bg} ${config.border}`}>
        <span className={`w-2 h-2 rounded-full ${config.indicator} animate-ping`} />
        <span className="text-xs text-slate-400 font-mono tracking-wider">THREAT:</span>
        <span className={`text-xs font-bold font-mono ${config.text}`}>{level}</span>
      </div>
    );
  }

  return (
    <div className={`p-4 rounded-lg border ${config.bg} ${config.border} relative overflow-hidden backdrop-blur-sm`}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {config.icon}
          <span className="text-xs uppercase tracking-widest text-slate-400 font-mono font-semibold">
            Current Threat Level
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className={`w-2.5 h-2.5 rounded-full ${config.indicator} animate-pulse`} />
          <span className="text-xs font-mono text-slate-400 uppercase">DEFCON 2 EQUIV</span>
        </div>
      </div>

      <div className="mt-2 flex items-baseline gap-3">
        <div className={`text-3xl font-display font-bold tracking-wider ${config.text}`}>
          {level}
        </div>
        <div className="text-xs font-mono text-slate-400">
          â€¢ SECTOR 7 RESTRICTED
        </div>
      </div>

      <div className={`mt-2 text-xs font-mono ${config.subtext}`}>
        {activeCount} active incident{activeCount !== 1 ? 's' : ''}  ·  {crossingsCount} unauthorized crossing{crossingsCount !== 1 ? 's' : ''} logged today
      </div>

      {/* High-tech corner accent lines */}
      <div className="absolute top-0 right-0 w-8 h-8 border-t border-r border-current opacity-30" />
      <div className="absolute bottom-0 left-0 w-8 h-8 border-b border-l border-current opacity-30" />
    </div>
  );
};

