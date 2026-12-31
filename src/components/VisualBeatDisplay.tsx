import { VolumeX } from 'lucide-react';
import type { MeasureConfig, RhythmState, VisualBeatEvent } from '../types/rhythm';
import { CHANNELS } from '../types/rhythm';
import { buildMeasureSteps, formatGrouping, getCountInBeatCount } from '../utils/rhythmUtils';

interface VisualBeatDisplayProps {
  state: RhythmState;
  isPlaying: boolean;
  activeEvent: VisualBeatEvent | null;
  onToggleStepMute: (measureIndex: number, stepIndex: number) => void;
}

const CHANNEL_COLOR_MAP = Object.fromEntries(CHANNELS.map((c) => [c.key, c.color]));

export function VisualBeatDisplay({
  state,
  isPlaying,
  activeEvent,
  onToggleStepMute,
}: VisualBeatDisplayProps) {
  const displayMeasureIndex =
    isPlaying && activeEvent
      ? Math.min(state.measures.length - 1, activeEvent.measureIndex)
      : Math.min(state.measures.length - 1, state.startMeasureIndex);

  const measure: MeasureConfig | undefined = state.measures[displayMeasureIndex] || state.measures[0];
  if (!measure) return null;

  const isCountingIn = isPlaying && activeEvent?.isCountIn === true;
  const countInTotal = isCountingIn ? activeEvent.countInTotal : getCountInBeatCount(state);
  const countInRemaining = isCountingIn ? activeEvent.countInRemaining : countInTotal;
  const currentBeatNumberInCountIn = isCountingIn ? countInTotal - countInRemaining + 1 : 0;

  const steps = buildMeasureSteps(measure, state.subdivisionMode);
  const repeatIndex = isPlaying && activeEvent && !isCountingIn ? activeEvent.repeatIndex : 1;
  const isBarMuted = isPlaying && activeEvent?.isBarMuted === true;

  // Group steps by beatIndex so odd meters look unmistakably clear
  const hasManySteps = steps.length > 16;

  return (
    <section
      aria-label="ビジュアルビートディスプレイ"
      className="bg-[#131720] border border-[#232A38] rounded-xl p-5"
    >
      {/* Top unboxed metadata row */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {isCountingIn ? (
            <span className="font-mono font-semibold text-amber-400 tracking-wide">
              COUNT-IN
            </span>
          ) : (
            <span className="font-semibold text-slate-100 tabular-nums">
              小節 {displayMeasureIndex + 1} / {state.measures.length}
            </span>
          )}
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="font-mono text-slate-200 font-semibold tabular-nums">
            {measure.numerator}/{measure.denominator}
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="text-xs text-slate-400 font-mono tabular-nums">
            アクセント {formatGrouping(measure.grouping)}
          </span>
          {!isCountingIn && (
            <>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="text-xs text-slate-400 tabular-nums">
                {repeatIndex}回目 / {measure.repeat}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-400">
          {isBarMuted && (
            <span className="inline-flex items-center gap-1.5 font-medium text-rose-400">
              <VolumeX className="w-3.5 h-3.5" />
              バーミュート中
            </span>
          )}
          {!isCountingIn && (
            <span className="text-slate-500">
              ブロックをクリックして個別ミュート
            </span>
          )}
        </div>
      </div>

      {/* Main visual stage */}
      {isCountingIn ? (
        <div className="bg-[#0E1118] border border-amber-500/40 rounded-lg px-6 py-7 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-5">
            <div
              key={`ci-${countInRemaining}-${activeEvent?.countInStepIndex}`}
              className="beat-active w-20 h-20 rounded-xl bg-amber-500/15 border border-amber-400/70 flex items-center justify-center font-mono text-5xl font-bold text-amber-300 tabular-nums"
            >
              {countInRemaining}
            </div>
            <div>
              <div className="text-xs font-mono text-amber-400 tracking-wider">
                予備拍カウントダウン
              </div>
              <div className="text-lg font-semibold text-white mt-0.5 tabular-nums">
                本編 小節 {displayMeasureIndex + 1}（{measure.numerator}/{measure.denominator}）へ移行
              </div>
              <div className="text-xs text-slate-400 mt-1 tabular-nums">
                全 {countInTotal} 拍 · 現在 {currentBeatNumberInCountIn} 拍目
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap justify-center">
            {Array.from({ length: countInTotal }, (_, idx) => {
              const beatNum = idx + 1;
              const isActive = beatNum === currentBeatNumberInCountIn;
              const isDone = beatNum < currentBeatNumberInCountIn;
              return (
                <div
                  key={beatNum}
                  className={`w-10 h-10 rounded-lg flex items-center justify-center font-mono text-sm font-semibold tabular-nums border transition-transform ${
                    isActive
                      ? 'beat-active bg-amber-400 text-[#0B0D12] border-amber-300'
                      : isDone
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : 'bg-[#131720] text-slate-500 border-[#232A38]'
                  }`}
                >
                  {countInTotal - idx}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div
          className={`bg-[#0E1118] border rounded-lg p-3.5 transition-colors ${
            isBarMuted ? 'border-rose-500/40 opacity-70' : 'border-[#232A38]'
          }`}
        >
          <div
            className="grid gap-1.5"
            style={{
              gridTemplateColumns: hasManySteps
                ? `repeat(auto-fill, minmax(36px, 1fr))`
                : `repeat(${steps.length}, minmax(0, 1fr))`,
            }}
          >
            {steps.map((step) => {
              const isCurrent =
                isPlaying &&
                activeEvent !== null &&
                !activeEvent.isCountIn &&
                activeEvent.measureIndex === displayMeasureIndex &&
                activeEvent.stepIndex === step.stepIndex;

              const isMuted = Boolean(measure.customMutes[String(step.stepIndex)]);
              const color = CHANNEL_COLOR_MAP[step.channel] || '#fbbf24';
              const isPrimaryBeat = step.subStepIndex === 0;
              const channelVolume = state.volumes[step.channel] ?? 0;

              return (
                <button
                  key={`${measure.id}-${step.stepIndex}`}
                  type="button"
                  onClick={() => onToggleStepMute(displayMeasureIndex, step.stepIndex)}
                  aria-pressed={isMuted}
                  aria-label={`ステップ ${step.stepIndex + 1} (${step.label}) ${isMuted ? 'ミュート中' : '発音'}`}
                  className={`relative flex flex-col items-center justify-between rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
                    isPrimaryBeat ? 'h-20' : 'h-20'
                  } ${
                    step.isGroupStart && step.beatIndex > 0 && step.subStepIndex === 0
                      ? 'ml-1'
                      : ''
                  } ${
                    isCurrent ? 'beat-active z-10' : ''
                  }`}
                  style={{
                    backgroundColor: isMuted
                      ? '#10131A'
                      : isCurrent
                      ? `${color}2E`
                      : isPrimaryBeat
                      ? '#151A25'
                      : '#10141D',
                    borderColor: isCurrent
                      ? color
                      : isMuted
                      ? '#1E2430'
                      : isPrimaryBeat
                      ? `${color}55`
                      : '#232A38',
                    boxShadow: isCurrent && !isMuted ? `0 0 18px ${color}40` : 'none',
                  }}
                >
                  {/* Top indicator bar */}
                  <span
                    className="w-full h-1.5 rounded-t-[5px]"
                    style={{
                      backgroundColor: isMuted
                        ? '#232A38'
                        : channelVolume <= 0.005
                        ? `${color}33`
                        : color,
                      opacity: isCurrent ? 1 : isMuted ? 0.4 : isPrimaryBeat ? 0.85 : 0.5,
                    }}
                  />

                  {/* Center label */}
                  <span
                    className={`font-mono tabular-nums leading-none ${
                      isPrimaryBeat ? 'text-base font-bold' : 'text-xs font-medium'
                    }`}
                    style={{
                      color: isMuted
                        ? '#475569'
                        : isCurrent
                        ? '#FFFFFF'
                        : isPrimaryBeat
                        ? '#E2E8F0'
                        : '#94A3B8',
                      textDecoration: isMuted ? 'line-through' : 'none',
                    }}
                  >
                    {step.label}
                  </span>

                  {/* Bottom tiny affordance */}
                  <span className="pb-1.5 text-[10px] font-mono text-slate-500">
                    {isMuted ? (
                      <VolumeX className="w-3 h-3 text-slate-600" />
                    ) : (
                      isPrimaryBeat && step.isGroupStart ? '強' : ''
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
