import React from 'react';

interface ProgressiveSliderProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (val: number) => void;
  formatValue?: (val: number) => string;
  helperText?: string;
}

export const ProgressiveSlider: React.FC<ProgressiveSliderProps> = ({
  id,
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
  formatValue,
  helperText,
}) => {
  const clamped = Math.min(max, Math.max(min, value));
  const pct = max > min ? ((clamped - min) / (max - min)) * 100 : 0;

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-[13px] font-semibold text-slate-900 leading-snug">
          {label}
        </label>
        <span className="font-mono-num text-[13px] font-bold text-emerald-700 whitespace-nowrap shrink-0">
          {formatValue ? formatValue(clamped) : clamped.toFixed(step < 1 ? (step < 0.1 ? 2 : 1) : 0)}{' '}
          <span className="text-[11px] font-semibold text-slate-500">{unit}</span>
        </span>
      </div>
      <div className="relative flex items-center py-1">
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={clamped}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          className="emerald-slider"
          style={{
            background: `linear-gradient(to right, #059669 0%, #059669 ${pct}%, #d1fae5 ${pct}%, #d1fae5 100%)`,
          }}
        />
      </div>
      <div className="flex items-center justify-between text-[10.5px] font-mono-num text-slate-400">
        <span>
          {min} {unit}
        </span>
        {helperText && <span className="font-sans text-[11px] text-slate-500">{helperText}</span>}
        <span>
          {max} {unit}
        </span>
      </div>
    </div>
  );
};
