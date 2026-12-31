import { useEffect, useRef, useState } from 'react';

interface BpmDialProps {
  bpm: number;
  isPlaying: boolean;
  onChange: (nextBpm: number) => void;
}

const MIN_BPM = 30;
const MAX_BPM = 300;
const START_ANGLE = -135;
const END_ANGLE = 135;

export function BpmDial({ bpm, isPlaying, onChange }: BpmDialProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draftValue, setDraftValue] = useState(String(bpm));
  const dragStartYRef = useRef(0);
  const dragStartBpmRef = useRef(bpm);
  const dialRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isEditing) {
      setDraftValue(String(bpm));
    }
  }, [bpm, isEditing]);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.select();
    }
  }, [isEditing]);

  useEffect(() => {
    if (!isDragging) return;

    const handleMove = (e: PointerEvent) => {
      const deltaY = dragStartYRef.current - e.clientY;
      const sensitivity = e.shiftKey ? 0.2 : 0.7;
      const next = Math.round(dragStartBpmRef.current + deltaY * sensitivity);
      onChange(Math.max(MIN_BPM, Math.min(MAX_BPM, next)));
    };

    const handleUp = () => {
      setIsDragging(false);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [isDragging, onChange]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const step = e.shiftKey ? 5 : 1;
    const delta = e.deltaY < 0 ? step : -step;
    onChange(Math.max(MIN_BPM, Math.min(MAX_BPM, bpm + delta)));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isEditing) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragStartYRef.current = e.clientY;
    dragStartBpmRef.current = bpm;
    setIsDragging(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const commitDraft = () => {
    const parsed = Number.parseInt(draftValue, 10);
    if (Number.isFinite(parsed)) {
      onChange(Math.max(MIN_BPM, Math.min(MAX_BPM, parsed)));
    }
    setIsEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (isEditing) return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      e.preventDefault();
      onChange(Math.min(MAX_BPM, bpm + (e.shiftKey ? 5 : 1)));
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      e.preventDefault();
      onChange(Math.max(MIN_BPM, bpm - (e.shiftKey ? 5 : 1)));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      setIsEditing(true);
    }
  };

  const ratio = (bpm - MIN_BPM) / (MAX_BPM - MIN_BPM);
  const angle = START_ANGLE + ratio * (END_ANGLE - START_ANGLE);

  // Arc math for SVG gauge (radius = 86, center = 110,110)
  const r = 86;
  const cx = 110;
  const cy = 110;
  const polarToCartesian = (deg: number, radius = r) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return { x: cx + radius * Math.cos(rad), y: cy + radius * Math.sin(rad) };
  };

  const describeArc = (startDeg: number, endDeg: number, radius = r) => {
    const start = polarToCartesian(endDeg, radius);
    const end = polarToCartesian(startDeg, radius);
    const largeArc = endDeg - startDeg <= 180 ? '0' : '1';
    return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} 0 ${end.x} ${end.y}`;
  };

  const ticks = Array.from({ length: 28 }, (_, i) => {
    const tRatio = i / 27;
    const deg = START_ANGLE + tRatio * (END_ANGLE - START_ANGLE);
    const isMajor = i % 3 === 0;
    const inner = polarToCartesian(deg, isMajor ? 95 : 98);
    const outer = polarToCartesian(deg, 103);
    const active = tRatio <= ratio;
    return { x1: inner.x, y1: inner.y, x2: outer.x, y2: outer.y, isMajor, active };
  });

  const indicatorPoint = polarToCartesian(angle, 66);

  return (
    <div className="flex flex-col items-center select-none">
      <div
        ref={dialRef}
        role="slider"
        tabIndex={0}
        aria-label="テンポ (BPM)"
        aria-valuemin={MIN_BPM}
        aria-valuemax={MAX_BPM}
        aria-valuenow={bpm}
        onPointerDown={handlePointerDown}
        onWheel={handleWheel}
        onKeyDown={handleKeyDown}
        className={`relative w-[220px] h-[220px] touch-none rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
          isDragging ? 'cursor-grabbing' : 'cursor-ns-resize'
        }`}
        title="上下ドラッグまたはホイールでBPMを調整（ダブルクリックで直接入力）"
      >
        <svg viewBox="0 0 220 220" className="w-full h-full">
          {/* Outer tick ring */}
          {ticks.map((t, i) => (
            <line
              key={i}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={t.active ? '#fbbf24' : '#2D3648'}
              strokeWidth={t.isMajor ? 2 : 1}
              strokeLinecap="round"
            />
          ))}

          {/* Track arc */}
          <path
            d={describeArc(START_ANGLE, END_ANGLE)}
            fill="none"
            stroke="#1F2634"
            strokeWidth={8}
            strokeLinecap="round"
          />

          {/* Active arc */}
          {ratio > 0.002 && (
            <path
              d={describeArc(START_ANGLE, angle)}
              fill="none"
              stroke={isPlaying ? '#f59e0b' : '#fbbf24'}
              strokeWidth={8}
              strokeLinecap="round"
            />
          )}

          {/* Knob body */}
          <circle
            cx={cx}
            cy={cy}
            r={74}
            fill="#141923"
            stroke={isDragging ? '#fbbf24' : '#2A3346'}
            strokeWidth={1.5}
          />
          <circle cx={cx} cy={cy} r={68} fill="#0E121A" />

          {/* Position marker dot */}
          <circle cx={indicatorPoint.x} cy={indicatorPoint.y} r={3.5} fill="#fbbf24" />
        </svg>

        {/* Center BPM readout */}
        <div
          className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none"
        >
          <span className="text-[11px] font-medium tracking-wider text-slate-400">
            BPM
          </span>
          {isEditing ? (
            <input
              ref={inputRef}
              type="number"
              min={MIN_BPM}
              max={MAX_BPM}
              value={draftValue}
              onChange={(e) => setDraftValue(e.target.value)}
              onBlur={commitDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitDraft();
                if (e.key === 'Escape') {
                  setDraftValue(String(bpm));
                  setIsEditing(false);
                }
              }}
              className="pointer-events-auto w-24 text-center font-mono text-5xl font-bold tabular-nums bg-transparent text-white border-b-2 border-amber-400 focus:outline-none"
            />
          ) : (
            <button
              type="button"
              onDoubleClick={(e) => {
                e.stopPropagation();
                setIsEditing(true);
              }}
              onClick={(e) => e.stopPropagation()}
              className="pointer-events-auto font-mono text-5xl font-bold tracking-tight text-white tabular-nums leading-none hover:text-amber-300 transition-colors"
              title="ダブルクリックして数値を直接入力"
            >
              {bpm}
            </button>
          )}
          <span className="mt-1.5 text-[11px] font-mono text-slate-500 tabular-nums">
            30 – 300
          </span>
        </div>
      </div>
    </div>
  );
}
