import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  GripVertical,
  Play,
  Plus,
  Trash2,
  VolumeX,
} from 'lucide-react';
import type { MeasureConfig, RhythmState } from '../types/rhythm';
import {
  formatGrouping,
  getDefaultGrouping,
  getGroupingTemplates,
  getNextMeasureId,
  parseGroupingInput,
} from '../utils/rhythmUtils';

interface SequenceBuilderProps {
  state: RhythmState;
  isPlaying: boolean;
  activeMeasureIndex: number | null;
  onUpdateMeasures: (measures: MeasureConfig[], nextStartIndex?: number) => void;
  onDeleteMeasure: (index: number) => void;
  onSetStartMeasure: (index: number) => void;
  onPlayFromMeasure: (index: number) => void;
  onUpdateBarMute: (patch: Partial<Pick<RhythmState, 'barMuteEnabled' | 'barMutePlayBars' | 'barMuteSilentBars'>>) => void;
}

const QUICK_ADD_PRESETS: { label: string; numerator: number; denominator: 2 | 4 | 8 | 16; grouping: number[] }[] = [
  { label: '+4/4', numerator: 4, denominator: 4, grouping: [1, 1, 1, 1] },
  { label: '+5/8', numerator: 5, denominator: 8, grouping: [3, 2] },
  { label: '+7/8', numerator: 7, denominator: 8, grouping: [2, 2, 3] },
  { label: '+5/4', numerator: 5, denominator: 4, grouping: [3, 2] },
  { label: '+9/8', numerator: 9, denominator: 8, grouping: [2, 2, 2, 3] },
];

export function SequenceBuilder({
  state,
  isPlaying,
  activeMeasureIndex,
  onUpdateMeasures,
  onDeleteMeasure,
  onSetStartMeasure,
  onPlayFromMeasure,
  onUpdateBarMute,
}: SequenceBuilderProps) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [groupingDrafts, setGroupingDrafts] = useState<Record<number, string>>({});
  const [groupingErrors, setGroupingErrors] = useState<Record<number, string>>({});

  const updateMeasure = (index: number, patch: Partial<MeasureConfig>) => {
    const next = state.measures.map((m, i) => (i === index ? { ...m, ...patch } : m));
    onUpdateMeasures(next);
  };

  const handleNumeratorChange = (index: number, raw: number) => {
    const num = Math.max(1, Math.min(32, Math.round(raw || 1)));
    const nextGrouping = getDefaultGrouping(num);
    const m = state.measures[index];
    setGroupingDrafts((prev) => ({ ...prev, [m.id]: formatGrouping(nextGrouping) }));
    setGroupingErrors((prev) => {
      const copy = { ...prev };
      delete copy[m.id];
      return copy;
    });
    updateMeasure(index, { numerator: num, grouping: nextGrouping, customMutes: {} });
  };

  const handleGroupingBlur = (index: number, measure: MeasureConfig) => {
    const raw = groupingDrafts[measure.id];
    if (raw === undefined) return;
    const parsed = parseGroupingInput(raw, measure.numerator);
    if (!parsed) {
      setGroupingErrors((prev) => ({
        ...prev,
        [measure.id]: `合計が ${measure.numerator} になるように入力してください（例: ${formatGrouping(getDefaultGrouping(measure.numerator))}）`,
      }));
      return;
    }
    setGroupingErrors((prev) => {
      const copy = { ...prev };
      delete copy[measure.id];
      return copy;
    });
    updateMeasure(index, { grouping: parsed });
    setGroupingDrafts((prev) => {
      const copy = { ...prev };
      delete copy[measure.id];
      return copy;
    });
  };

  const applyQuickAdd = (tpl: { numerator: number; denominator: 2 | 4 | 8 | 16; grouping: number[] }) => {
    const nextMeasure: MeasureConfig = {
      id: getNextMeasureId(state.measures),
      numerator: tpl.numerator,
      denominator: tpl.denominator,
      grouping: [...tpl.grouping],
      repeat: 1,
      customMutes: {},
    };
    onUpdateMeasures([...state.measures, nextMeasure]);
  };

  const duplicateMeasure = (index: number) => {
    const src = state.measures[index];
    const copy: MeasureConfig = {
      ...src,
      id: getNextMeasureId(state.measures),
      grouping: [...src.grouping],
      customMutes: { ...src.customMutes },
    };
    const next = [...state.measures];
    next.splice(index + 1, 0, copy);
    const nextStart = state.startMeasureIndex > index ? state.startMeasureIndex + 1 : state.startMeasureIndex;
    onUpdateMeasures(next, nextStart);
  };

  const moveMeasure = (from: number, to: number) => {
    if (from === to || to < 0 || to >= state.measures.length) return;
    const next = [...state.measures];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);

    let nextStart = state.startMeasureIndex;
    if (state.startMeasureIndex === from) {
      nextStart = to;
    } else if (from < state.startMeasureIndex && to >= state.startMeasureIndex) {
      nextStart = state.startMeasureIndex - 1;
    } else if (from > state.startMeasureIndex && to <= state.startMeasureIndex) {
      nextStart = state.startMeasureIndex + 1;
    }
    onUpdateMeasures(next, nextStart);
  };

  return (
    <div className="space-y-6">
      {/* Toolbar: quick add + bar mute */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-7 bg-[#131720] border border-[#232A38] rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-white">小節シーケンス</h2>
            <p className="text-xs text-slate-400 mt-1">
              変拍子小節を組み合わせて連続ループ再生できます。ドラッグ＆ドロップまたは上下ボタンで並び替えが可能です。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {QUICK_ADD_PRESETS.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() => applyQuickAdd(tpl)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-mono font-medium rounded-lg bg-[#0E1118] text-slate-200 border border-[#2A3346] hover:border-amber-400/60 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                {tpl.label.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {/* Bar mute settings */}
        <div className="xl:col-span-5 bg-[#131720] border border-[#232A38] rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <VolumeX className="w-4 h-4 text-rose-400" />
                <h3 className="text-base font-semibold text-white">指定小節ミュート（バーミュート）</h3>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                指定小節ごとに自動で無音区間を挟み、タイムキープ力を鍛えます。
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={state.barMuteEnabled}
              onClick={() => onUpdateBarMute({ barMuteEnabled: !state.barMuteEnabled })}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                state.barMuteEnabled
                  ? 'bg-rose-500/20 text-rose-300 border-rose-500/60'
                  : 'bg-[#0E1118] text-slate-400 border-[#2A3346] hover:text-slate-200'
              }`}
            >
              {state.barMuteEnabled ? '有効' : '無効'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-sm">
            <label className="flex items-center gap-2 text-slate-300">
              <span className="text-xs text-slate-400">再生</span>
              <input
                type="number"
                min={1}
                max={32}
                value={state.barMutePlayBars}
                onChange={(e) =>
                  onUpdateBarMute({
                    barMutePlayBars: Math.max(1, Math.min(32, Number.parseInt(e.target.value, 10) || 1)),
                  })
                }
                className="w-16 px-2.5 py-1.5 rounded-md bg-[#0E1118] border border-[#2A3346] text-center font-mono text-white tabular-nums focus:outline-none focus:border-amber-400"
              />
              <span className="text-xs text-slate-400">小節</span>
            </label>
            <span className="text-slate-600" aria-hidden="true">→</span>
            <label className="flex items-center gap-2 text-slate-300">
              <span className="text-xs text-slate-400">ミュート</span>
              <input
                type="number"
                min={1}
                max={32}
                value={state.barMuteSilentBars}
                onChange={(e) =>
                  onUpdateBarMute({
                    barMuteSilentBars: Math.max(1, Math.min(32, Number.parseInt(e.target.value, 10) || 1)),
                  })
                }
                className="w-16 px-2.5 py-1.5 rounded-md bg-[#0E1118] border border-[#2A3346] text-center font-mono text-white tabular-nums focus:outline-none focus:border-amber-400"
              />
              <span className="text-xs text-slate-400">小節</span>
            </label>
          </div>
        </div>
      </div>

      {/* Measures list */}
      <div className="space-y-3">
        {state.measures.map((measure, index) => {
          const isStart = state.startMeasureIndex === index;
          const isCurrent = isPlaying && activeMeasureIndex === index;
          const templates = getGroupingTemplates(measure.numerator);
          const draftValue =
            groupingDrafts[measure.id] !== undefined
              ? groupingDrafts[measure.id]
              : formatGrouping(measure.grouping);
          const errorMsg = groupingErrors[measure.id];
          const mutedCount = Object.values(measure.customMutes).filter(Boolean).length;

          return (
            <div
              key={measure.id}
              draggable
              onDragStart={() => setDragIndex(index)}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverIndex(index);
              }}
              onDragLeave={() => {
                if (dragOverIndex === index) setDragOverIndex(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIndex !== null && dragIndex !== index) {
                  moveMeasure(dragIndex, index);
                }
                setDragIndex(null);
                setDragOverIndex(null);
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setDragOverIndex(null);
              }}
              className={`bg-[#131720] border rounded-xl p-4 transition-colors ${
                dragOverIndex === index
                  ? 'border-amber-400'
                  : isCurrent
                  ? 'border-amber-400/80'
                  : 'border-[#232A38] hover:border-[#323C4F]'
              }`}
            >
              <div className="flex flex-col lg:flex-row lg:items-center gap-4">
                {/* Index & Drag handle */}
                <div className="flex items-center gap-3 shrink-0">
                  <span
                    className="text-slate-600 hover:text-slate-400 cursor-grab active:cursor-grabbing"
                    title="ドラッグして並び替え"
                  >
                    <GripVertical className="w-4 h-4" />
                  </span>
                  <div className="w-8 font-mono text-sm font-semibold text-slate-300 tabular-nums">
                    #{index + 1}
                  </div>
                  <button
                    type="button"
                    onClick={() => onSetStartMeasure(index)}
                    className={`px-2.5 py-1 text-[11px] font-mono font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                      isStart
                        ? 'bg-amber-500/20 text-amber-300 border-amber-400/70'
                        : 'bg-[#0E1118] text-slate-500 border-[#232A38] hover:text-slate-200 hover:border-[#323C4F]'
                    }`}
                    title="再生開始位置（START小節）に指定"
                  >
                    START
                  </button>
                </div>

                {/* Inline meter controls */}
                <div className="flex-1 flex flex-wrap items-center gap-x-5 gap-y-3">
                  {/* Time Signature */}
                  <div className="flex items-center gap-1.5">
                    <label className="sr-only">拍子 分子</label>
                    <input
                      type="number"
                      min={1}
                      max={32}
                      value={measure.numerator}
                      onChange={(e) => handleNumeratorChange(index, Number.parseInt(e.target.value, 10))}
                      className="w-14 px-2 py-1.5 rounded-md bg-[#0E1118] border border-[#2A3346] text-center font-mono text-sm font-semibold text-white tabular-nums focus:outline-none focus:border-amber-400"
                    />
                    <span className="font-mono text-slate-500">/</span>
                    <label className="sr-only">拍子 分母</label>
                    <select
                      value={measure.denominator}
                      onChange={(e) =>
                        updateMeasure(index, {
                          denominator: Number.parseInt(e.target.value, 10) as 2 | 4 | 8 | 16,
                        })
                      }
                      className="px-2 py-1.5 rounded-md bg-[#0E1118] border border-[#2A3346] font-mono text-sm font-semibold text-white tabular-nums focus:outline-none focus:border-amber-400"
                    >
                      {[2, 4, 8, 16].map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Grouping */}
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-slate-400">アクセント</span>
                      <input
                        type="text"
                        value={draftValue}
                        onChange={(e) =>
                          setGroupingDrafts((prev) => ({ ...prev, [measure.id]: e.target.value }))
                        }
                        onBlur={() => handleGroupingBlur(index, measure)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.currentTarget.blur();
                          }
                        }}
                        aria-label={`小節 ${index + 1} アクセント分割`}
                        className={`w-28 px-2.5 py-1.5 rounded-md bg-[#0E1118] border font-mono text-xs text-white tabular-nums focus:outline-none ${
                          errorMsg ? 'border-rose-500' : 'border-[#2A3346] focus:border-amber-400'
                        }`}
                      />
                      {templates.map((tpl) => {
                        const label = formatGrouping(tpl);
                        const active = formatGrouping(measure.grouping) === label;
                        return (
                          <button
                            key={label}
                            type="button"
                            onClick={() => {
                              setGroupingDrafts((prev) => {
                                const copy = { ...prev };
                                delete copy[measure.id];
                                return copy;
                              });
                              setGroupingErrors((prev) => {
                                const copy = { ...prev };
                                delete copy[measure.id];
                                return copy;
                              });
                              updateMeasure(index, { grouping: [...tpl] });
                            }}
                            className={`px-2 py-1 text-[11px] font-mono rounded border transition-colors whitespace-nowrap shrink-0 ${
                              active
                                ? 'bg-amber-500/20 text-amber-300 border-amber-400/60'
                                : 'bg-[#0E1118] text-slate-400 border-[#232A38] hover:text-slate-200'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                    {errorMsg && <span className="text-[11px] text-rose-400">{errorMsg}</span>}
                  </div>

                  {/* Repeat */}
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400">反復</span>
                    <input
                      type="number"
                      min={1}
                      max={32}
                      value={measure.repeat}
                      onChange={(e) =>
                        updateMeasure(index, {
                          repeat: Math.max(1, Math.min(32, Number.parseInt(e.target.value, 10) || 1)),
                        })
                      }
                      aria-label={`小節 ${index + 1} 繰り返し回数`}
                      className="w-14 px-2 py-1.5 rounded-md bg-[#0E1118] border border-[#2A3346] text-center font-mono text-sm text-white tabular-nums focus:outline-none focus:border-amber-400"
                    />
                    <span className="text-xs text-slate-500">回</span>
                  </div>

                  {mutedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => updateMeasure(index, { customMutes: {} })}
                      className="text-xs text-slate-400 hover:text-amber-300 underline decoration-slate-600 underline-offset-2 whitespace-nowrap"
                      title="この小節の個別ミュートをすべて解除"
                    >
                      ミュート解除 ({mutedCount})
                    </button>
                  )}
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onPlayFromMeasure(index)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-[#0E1118] border border-[#2A3346] text-amber-300 hover:border-amber-400/70 transition-colors whitespace-nowrap shrink-0"
                    title="この小節から再生"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    ここから再生
                  </button>
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => moveMeasure(index, index - 1)}
                    className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-[#1E2534] disabled:opacity-30 disabled:pointer-events-none transition-colors"
                    aria-label="上へ移動"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={index === state.measures.length - 1}
                    onClick={() => moveMeasure(index, index + 1)}
                    className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-[#1E2534] disabled:opacity-30 disabled:pointer-events-none transition-colors"
                    aria-label="下へ移動"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => duplicateMeasure(index)}
                    className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-[#1E2534] transition-colors"
                    aria-label="複製"
                    title="この小節を直後に複製"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteMeasure(index)}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                    aria-label={state.measures.length <= 1 ? '4/4にリセット' : '削除'}
                    title={state.measures.length <= 1 ? '最後の1小節のため4/4にリセット' : 'この小節を削除'}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
