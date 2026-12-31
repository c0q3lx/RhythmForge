import type { ChannelKey, MeasureConfig, RhythmState, SubdivisionMode } from '../types/rhythm';
import { DEFAULT_STATE } from '../data/builtInPresets';

export interface MeasureStepMeta {
  stepIndex: number;
  beatIndex: number; // 0-based numerator beat
  beatNumber: number; // 1-based numerator beat
  subStepIndex: number; // 0-based within beat
  channel: ChannelKey;
  label: string;
  isGroupStart: boolean;
}

export function getStepsPerBeat(mode: SubdivisionMode): number {
  switch (mode) {
    case 'quarter':
      return 1;
    case 'eighth':
      return 2;
    case 'sixteenth':
      return 4;
    case 'triplet':
      return 3;
    default:
      return 1;
  }
}

export function getDefaultGrouping(numerator: number): number[] {
  if (numerator === 5) return [3, 2];
  if (numerator === 7) return [2, 2, 3];
  if (numerator === 9) return [3, 3, 3];
  return Array.from({ length: Math.max(1, numerator) }, () => 1);
}

export function getGroupingTemplates(numerator: number): number[][] {
  if (numerator === 5) return [[3, 2], [2, 3]];
  if (numerator === 7) return [[2, 2, 3], [3, 2, 2], [2, 3, 2]];
  if (numerator === 9) return [[3, 3, 3], [2, 2, 2, 3]];
  return [];
}

export function formatGrouping(grouping: number[]): string {
  return grouping.join('+');
}

export function parseGroupingInput(input: string, numerator: number): number[] | null {
  const cleaned = input.replace(/\s+/g, '').trim();
  if (!cleaned) return null;
  const parts = cleaned.split('+').map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => !Number.isFinite(n) || n < 1)) return null;
  const sum = parts.reduce((acc, n) => acc + n, 0);
  if (sum !== numerator) return null;
  return parts;
}

export function getGroupStartIndices(grouping: number[], numerator: number): Set<number> {
  const starts = new Set<number>([0]);
  const sum = grouping.reduce((acc, n) => acc + n, 0);
  const validGrouping = grouping.length > 0 && sum === numerator ? grouping : getDefaultGrouping(numerator);
  let cursor = 0;
  for (let i = 0; i < validGrouping.length - 1; i++) {
    cursor += validGrouping[i];
    if (cursor < numerator) {
      starts.add(cursor);
    }
  }
  return starts;
}

export function getSubdivisionLabel(mode: SubdivisionMode, subStepIndex: number): string {
  if (mode === 'eighth') {
    return subStepIndex === 1 ? '&' : '';
  }
  if (mode === 'sixteenth') {
    if (subStepIndex === 1) return 'e';
    if (subStepIndex === 2) return '&';
    if (subStepIndex === 3) return 'a';
    return '';
  }
  if (mode === 'triplet') {
    if (subStepIndex === 1) return 't';
    if (subStepIndex === 2) return 'l';
    return '';
  }
  return '';
}

export function buildMeasureSteps(measure: MeasureConfig, subdivisionMode: SubdivisionMode): MeasureStepMeta[] {
  const stepsPerBeat = getStepsPerBeat(subdivisionMode);
  const groupStarts = getGroupStartIndices(measure.grouping, measure.numerator);
  const isCompoundOrFastDenom = measure.denominator >= 8;
  const hasExplicitGrouping =
    measure.grouping.length > 0 &&
    measure.grouping.length < measure.numerator &&
    measure.grouping.reduce((a, b) => a + b, 0) === measure.numerator;

  const steps: MeasureStepMeta[] = [];
  let stepIndex = 0;

  for (let b = 0; b < measure.numerator; b++) {
    const isGroupStart = groupStarts.has(b);
    for (let s = 0; s < stepsPerBeat; s++) {
      let channel: ChannelKey;
      if (b === 0 && s === 0) {
        channel = 'downbeat';
      } else if (s === 0) {
        if (isCompoundOrFastDenom && hasExplicitGrouping && !isGroupStart) {
          channel = 'eighth';
        } else if (isCompoundOrFastDenom && !hasExplicitGrouping) {
          channel = b % 2 === 0 ? 'beat' : 'eighth';
        } else {
          channel = 'beat';
        }
      } else if (subdivisionMode === 'eighth') {
        channel = 'eighth';
      } else if (subdivisionMode === 'sixteenth') {
        channel = s === 2 ? 'eighth' : 'sixteenth';
      } else if (subdivisionMode === 'triplet') {
        channel = 'triplet';
      } else {
        channel = 'beat';
      }

      const label = s === 0 ? String(b + 1) : getSubdivisionLabel(subdivisionMode, s);

      steps.push({
        stepIndex,
        beatIndex: b,
        beatNumber: b + 1,
        subStepIndex: s,
        channel,
        label,
        isGroupStart,
      });
      stepIndex++;
    }
  }

  return steps;
}

export function getCountInBeatCount(state: RhythmState): number {
  const startMeasure = state.measures[state.startMeasureIndex] || state.measures[0];
  const numerator = startMeasure ? startMeasure.numerator : 4;
  if (state.countIn.mode === 'beats') {
    return Math.max(1, Math.min(16, state.countIn.value));
  }
  return Math.max(1, numerator * Math.max(1, Math.min(4, state.countIn.value)));
}

export function cloneState(state: RhythmState): RhythmState {
  return JSON.parse(JSON.stringify(state)) as RhythmState;
}

export function normalizeState(raw: unknown): RhythmState {
  if (!raw || typeof raw !== 'object') return cloneState(DEFAULT_STATE);
  const obj = raw as Record<string, unknown>;
  const rawCountIn = obj.countIn && typeof obj.countIn === 'object' ? (obj.countIn as Record<string, unknown>) : {};
  const rawVolumes = obj.volumes && typeof obj.volumes === 'object' ? (obj.volumes as Record<string, unknown>) : {};

  const validSounds = new Set(['click', 'woodblock', 'beep', 'drum']);
  const validSubs = new Set(['quarter', 'eighth', 'sixteenth', 'triplet']);
  const validDenoms = new Set([2, 4, 8, 16]);

  const rawMeasures = Array.isArray(obj.measures) ? obj.measures : [];
  const measures: MeasureConfig[] =
    rawMeasures.length > 0
      ? rawMeasures.slice(0, 64).map((m, i) => {
          const item = m && typeof m === 'object' ? (m as Record<string, unknown>) : {};
          const num =
            typeof item.numerator === 'number' && Number.isFinite(item.numerator)
              ? Math.max(1, Math.min(32, Math.round(item.numerator)))
              : 4;
          const denom =
            typeof item.denominator === 'number' && validDenoms.has(item.denominator)
              ? (item.denominator as 2 | 4 | 8 | 16)
              : 4;
          const rawGrp = Array.isArray(item.grouping) ? item.grouping : [];
          const grpClean = rawGrp
            .map((g) => (typeof g === 'number' && Number.isFinite(g) ? Math.round(g) : 0))
            .filter((g) => g >= 1);
          const grouping =
            grpClean.length > 0 && grpClean.reduce((a, b) => a + b, 0) === num ? grpClean : getDefaultGrouping(num);
          const repeat =
            typeof item.repeat === 'number' && Number.isFinite(item.repeat)
              ? Math.max(1, Math.min(32, Math.round(item.repeat)))
              : 1;
          const customMutes: Record<string, boolean> = {};
          if (item.customMutes && typeof item.customMutes === 'object') {
            for (const [k, v] of Object.entries(item.customMutes as Record<string, unknown>)) {
              if (/^\d{1,3}$/.test(k) && v === true) customMutes[k] = true;
            }
          }
          return {
            id: typeof item.id === 'number' && Number.isFinite(item.id) ? item.id : i + 1,
            numerator: num,
            denominator: denom,
            grouping,
            repeat,
            customMutes,
          };
        })
      : cloneState(DEFAULT_STATE).measures;

  const startMeasureIndex =
    typeof obj.startMeasureIndex === 'number' && Number.isFinite(obj.startMeasureIndex)
      ? Math.max(0, Math.min(measures.length - 1, Math.round(obj.startMeasureIndex)))
      : 0;

  return {
    bpm:
      typeof obj.bpm === 'number' && Number.isFinite(obj.bpm)
        ? Math.max(30, Math.min(300, Math.round(obj.bpm)))
        : 120,
    masterVolume:
      typeof obj.masterVolume === 'number' && Number.isFinite(obj.masterVolume)
        ? Math.max(0, Math.min(1, obj.masterVolume))
        : 0.85,
    soundType:
      typeof obj.soundType === 'string' && validSounds.has(obj.soundType)
        ? (obj.soundType as RhythmState['soundType'])
        : 'click',
    subdivisionMode:
      typeof obj.subdivisionMode === 'string' && validSubs.has(obj.subdivisionMode)
        ? (obj.subdivisionMode as RhythmState['subdivisionMode'])
        : 'eighth',
    countIn: {
      enabled: rawCountIn.enabled === true,
      mode: rawCountIn.mode === 'beats' ? 'beats' : 'bars',
      value:
        typeof rawCountIn.value === 'number' && Number.isFinite(rawCountIn.value)
          ? Math.max(1, Math.min(16, Math.round(rawCountIn.value)))
          : 1,
      soundPitch:
        typeof rawCountIn.soundPitch === 'number' && Number.isFinite(rawCountIn.soundPitch)
          ? Math.max(440, Math.min(3520, Math.round(rawCountIn.soundPitch)))
          : 1760,
      followSubdivision: rawCountIn.followSubdivision === true,
    },
    volumes: {
      downbeat:
        typeof rawVolumes.downbeat === 'number' ? Math.max(0, Math.min(1, rawVolumes.downbeat)) : 1.0,
      beat: typeof rawVolumes.beat === 'number' ? Math.max(0, Math.min(1, rawVolumes.beat)) : 0.8,
      eighth: typeof rawVolumes.eighth === 'number' ? Math.max(0, Math.min(1, rawVolumes.eighth)) : 0.45,
      sixteenth: typeof rawVolumes.sixteenth === 'number' ? Math.max(0, Math.min(1, rawVolumes.sixteenth)) : 0.0,
      triplet: typeof rawVolumes.triplet === 'number' ? Math.max(0, Math.min(1, rawVolumes.triplet)) : 0.0,
    },
    measures,
    startMeasureIndex,
    barMuteEnabled: obj.barMuteEnabled === true,
    barMutePlayBars:
      typeof obj.barMutePlayBars === 'number' && Number.isFinite(obj.barMutePlayBars)
        ? Math.max(1, Math.min(32, Math.round(obj.barMutePlayBars)))
        : 3,
    barMuteSilentBars:
      typeof obj.barMuteSilentBars === 'number' && Number.isFinite(obj.barMuteSilentBars)
        ? Math.max(1, Math.min(32, Math.round(obj.barMuteSilentBars)))
        : 1,
  };
}

export function statesAreEqual(a: RhythmState, b: RhythmState): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function encodeStateToHash(state: RhythmState): string {
  const json = JSON.stringify(state);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function decodeStateFromHash(encoded: string): RhythmState | null {
  try {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + '='.repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json);
    return normalizeState(parsed);
  } catch {
    return null;
  }
}

export function formatRelativeDate(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}/${m}/${day} ${hh}:${mm}`;
}

export function getNextMeasureId(measures: MeasureConfig[]): number {
  const max = measures.reduce((acc, m) => Math.max(acc, m.id), 0);
  return max + 1;
}
