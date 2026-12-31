import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import type { ChannelMeta } from '../types/rhythm';

interface RotaryKnobProps {
  channel: ChannelMeta;
  value: number; // 0..1
  defaultValue?: number;
  isHighlighted?: boolean;
  onChange: (nextVal: number) => void;
}

const START_ANGLE = -135;
const END_ANGLE = 135;

export function RotaryKnob({
  channel,
  value,
  defaultValue = 0.75,
  isHighlighted = false,
  onChange,
}: RotaryKnobProps) {
  const [isDragging, setIsDragging] = useState(false);
  const startYRef = useRef(0);
  const startValRef = useRef(value);
  const lastNonZeroRef = useRef(value > 0.01 ? value : defaultValue);

  useEffect(() => {
    if (value > 0.01) {
      lastNonZeroRef.current = value;
    }
  }, [value]);

  useEffect(() => {
    if (!isDragging) return;
    const handleMove = (e: PointerEvent) => {
      const deltaY = startYRef.current - e.clientY;
      const sensitivity = e.shiftKey ? 0.0025 : 0.0075;
      const next = Math.max(0, Math.min(1, startValRef.current + deltaY * sensitivity));
      onChange(Math.round(next * 100) / 100);
    };
    const handleUp = () => setIsDragging(false);

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [isDragging, onChange]);

  const pct = Math.round(value * 100);
  const angle = START_ANGLE + value * (END_ANGLE - START_ANGLE);

  const cx = 40;
  const cy = 40;
  const r = 30;
  const polar = (deg: number, radius = r) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return { x: cx + radius * Math.cos(rad), y: cy + radius * Math.sin(rad) };
  };
  const arc = (startDeg: number, endDeg: number) => {
    const start = polar(endDeg);
    const end = polar(startDeg);
    const largeArc = endDeg - startDeg <= 180 ? '0' : '1';
    return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y}`;
  };
  const dot = polar(angle, 19);

  const handleToggleMute = () => {
    if (value > 0.005) {
      onChange(0);
    } else {
      onChange(lastNonZeroRef.current || defaultValue);
    }
  };

  return (
    <div
      className={`flex flex-col items-center p-3 rounded-lg bg-[#0E1118] border transition-colors ${
        isHighlighted
          ? 'border-slate-500'
          : 'border-[#232A38] hover:border-[#323C4F]'
      }`}
    >
      <div
        role="slider"
        tabIndex={0}
        aria-label={`${channel.label} 音量`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        onPointerDown={(e) => {
          if (e.button !== 0 && e.pointerType === 'mouse') return;
          startYRef.current = e.clientY;
          startValRef.current = value;
          setIsDragging(true);
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onWheel={(e) => {
          e.preventDefault();
          const step = e.shiftKey ? 0.01 : 0.05;
          const next = Math.max(0, Math.min(1, value + (e.deltaY < 0 ? step : -step)));
          onChange(Math.round(next * 100) / 100);
        }}
        onDoubleClick={() => onChange(value > 0.01 ? 0 : defaultValue)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
            e.preventDefault();
            onChange(Math.min(1, Math.round((value + 0.05) * 100) / 100));
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
            e.preventDefault();
            onChange(Math.max(0, Math.round((value - 0.05) * 100) / 100));
          }
        }}
        className={`relative w-20 h-20 select-none touch-none rounded-full focus-visible:outline-none focus-visible:ring-2 ${
          isDragging ? 'cursor-grabbing' : 'cursor-ns-resize'
        }`}
        style={{
          outlineColor: channel.color,
        }}
        title="上下ドラッグ・ホイールで調整（ダブルクリックでON/OFF）"
      >
        <svg viewBox="0 0 80 80" className="w-full h-full">
          <path
            d={arc(START_ANGLE, END_ANGLE)}
            fill="none"
            stroke="#232A38"
            strokeWidth={5}
            strokeLinecap="round"
          />
          {value > 0.005 && (
            <path
              d={arc(START_ANGLE, angle)}
              fill="none"
              stroke={channel.color}
              strokeWidth={5}
              strokeLinecap="round"
            />
          )}
          <circle
            cx={cx}
            cy={cy}
            r={23}
            fill="#151A25"
            stroke={isDragging ? channel.color : '#2A3346'}
            strokeWidth={1.25}
          />
          <circle
            cx={dot.x}
            cy={dot.y}
            r={2.5}
            fill={value > 0.005 ? channel.color : '#475569'}
          />
        </svg>
      </div>

      <div className="mt-1.5 text-center w-full">
        <div
          className="font-mono text-sm font-semibold tabular-nums"
          style={{ color: value > 0.005 ? '#F1F5F9' : '#64748B' }}
        >
          {pct}%
        </div>
        <button
          type="button"
          onClick={handleToggleMute}
          className="mt-1 inline-flex items-center justify-center gap-1 text-xs font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap"
          title="クリックしてミュート切替"
        >
          {value > 0.005 ? (
            <Volume2 className="w-3.5 h-3.5 shrink-0" style={{ color: channel.color }} />
          ) : (
            <VolumeX className="w-3.5 h-3.5 shrink-0 text-slate-500" />
          )}
          <span>{channel.label}</span>
        </button>
        <div className="mt-0.5 text-[11px] font-mono text-slate-500 tabular-nums whitespace-nowrap">
          {channel.subText}
        </div>
      </div>
    </div>
  );
}
