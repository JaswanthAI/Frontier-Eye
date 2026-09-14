import React from 'react';

interface SignalMeterProps {
  percentage: number;
  showText?: boolean;
}

export const SignalMeter: React.FC<SignalMeterProps> = ({ percentage, showText = true }) => {
  const totalBlocks = 10;
  const filledBlocks = Math.round((percentage / 100) * totalBlocks);

  let colorClass = 'text-surv-green';
  let barBg = 'bg-surv-green';
  if (percentage <= 25) {
    colorClass = 'text-surv-red';
    barBg = 'bg-surv-red';
  } else if (percentage <= 65) {
    colorClass = 'text-surv-amber';
    barBg = 'bg-surv-amber';
  }

  // Visual text representation like: ████████░░ 82%
  const blocks = Array.from({ length: totalBlocks }, (_, i) => i < filledBlocks ? '█' : '░').join('');

  return (
    <div className="flex items-center gap-2 font-mono text-xs">
      <span className={`tracking-tighter select-none ${colorClass}`} title={`${percentage}%`}>
        {blocks}
      </span>
      {showText && (
        <span className={`font-semibold ${colorClass}`}>
          {percentage}%
        </span>
      )}
    </div>
  );
};
