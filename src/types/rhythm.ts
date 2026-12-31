export type SoundType = 'click' | 'woodblock' | 'beep' | 'drum';
export type SubdivisionMode = 'quarter' | 'eighth' | 'sixteenth' | 'triplet';
export type CountInMode = 'bars' | 'beats';
export type ChannelKey = 'downbeat' | 'beat' | 'eighth' | 'sixteenth' | 'triplet';

export interface CountInConfig {
  enabled: boolean;
  mode: CountInMode;
  value: number;
  soundPitch: number;
  followSubdivision?: boolean;
}

export interface ChannelVolumes {
  downbeat: number;
  beat: number;
  eighth: number;
  sixteenth: number;
  triplet: number;
}

export interface MeasureConfig {
  id: number;
  numerator: number;
  denominator: 2 | 4 | 8 | 16;
  grouping: number[];
  repeat: number;
  customMutes: Record<string, boolean>;
}

export interface RhythmState {
  bpm: number;
  masterVolume: number;
  soundType: SoundType;
  subdivisionMode: SubdivisionMode;
  countIn: CountInConfig;
  volumes: ChannelVolumes;
  measures: MeasureConfig[];
  startMeasureIndex: number;
  barMuteEnabled: boolean;
  barMutePlayBars: number;
  barMuteSilentBars: number;
}

export interface PresetRecord {
  id: string;
  deviceId: string;
  name: string;
  note: string;
  tags: string[];
  state: RhythmState;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  source?: 'builtin' | 'cloud' | 'local';
  isPendingSync?: boolean;
}

export interface SyncQueueItem {
  opId: string;
  type: 'create' | 'update' | 'delete';
  presetId: string;
  payload?: PresetRecord;
  createdAt: string;
}

export interface VisualBeatEvent {
  time: number;
  isCountIn: boolean;
  countInRemaining: number; // beats remaining including this one (e.g. 4, 3, 2, 1)
  countInTotal: number;
  countInStepIndex: number;
  measureIndex: number;
  repeatIndex: number; // 1-based current repeat
  repeatTotal: number;
  stepIndex: number;
  stepsInMeasure: number;
  beatNumber: number; // 1-based numerator unit
  subStepIndex: number; // 0-based within beat
  channel: ChannelKey;
  isMuted: boolean; // custom step mute
  isBarMuted: boolean; // bar mute silent cycle
  label: string;
}

export interface ChannelMeta {
  key: ChannelKey;
  label: string;
  shortLabel: string;
  subText: string;
  pitchHz: number;
  color: string;
}

export const CHANNELS: ChannelMeta[] = [
  {
    key: 'downbeat',
    label: '小節頭',
    shortLabel: '1拍目',
    subText: '1320 Hz',
    pitchHz: 1320,
    color: '#f43f5e',
  },
  {
    key: 'beat',
    label: '拍頭 / 強拍',
    shortLabel: '強拍',
    subText: '880 Hz',
    pitchHz: 880,
    color: '#fbbf24',
  },
  {
    key: 'eighth',
    label: '8分裏',
    shortLabel: '&',
    subText: '660 Hz',
    pitchHz: 660,
    color: '#38bdf8',
  },
  {
    key: 'sixteenth',
    label: '16分音符',
    shortLabel: 'e / a',
    subText: '528 Hz',
    pitchHz: 528,
    color: '#818cf8',
  },
  {
    key: 'triplet',
    label: '3連符',
    shortLabel: 'trip / let',
    subText: '587.33 Hz',
    pitchHz: 587.33,
    color: '#34d399',
  },
];

export const SOUND_OPTIONS: { value: SoundType; label: string }[] = [
  { value: 'click', label: 'デジタルクリック' },
  { value: 'woodblock', label: 'ウッドブロック' },
  { value: 'beep', label: 'サイン波ビープ' },
  { value: 'drum', label: 'ドラムキット風' },
];

export const SUBDIVISION_OPTIONS: { value: SubdivisionMode; label: string; steps: number; hint: string }[] = [
  { value: 'quarter', label: '基本拍', steps: 1, hint: '1分割' },
  { value: 'eighth', label: '8分音符', steps: 2, hint: '2分割' },
  { value: 'sixteenth', label: '16分音符', steps: 4, hint: '4分割' },
  { value: 'triplet', label: '3連符', steps: 3, hint: '3分割' },
];

export const QUICK_VOLUME_PRESETS: { id: string; label: string; volumes: ChannelVolumes }[] = [
  {
    id: 'standard',
    label: '標準拍',
    volumes: { downbeat: 1.0, beat: 0.8, eighth: 0.0, sixteenth: 0.0, triplet: 0.0 },
  },
  {
    id: 'offbeat',
    label: '裏拍強調',
    volumes: { downbeat: 0.75, beat: 0.45, eighth: 1.0, sixteenth: 0.0, triplet: 0.0 },
  },
  {
    id: 'sixteenth',
    label: '16分刻み',
    volumes: { downbeat: 1.0, beat: 0.75, eighth: 0.55, sixteenth: 0.42, triplet: 0.0 },
  },
  {
    id: 'triplet',
    label: '3連符',
    volumes: { downbeat: 1.0, beat: 0.8, eighth: 0.0, sixteenth: 0.0, triplet: 0.58 },
  },
];

export const COUNT_IN_PRESETS: { key: string; label: string; mode: CountInMode; value: number }[] = [
  { key: '1bar', label: '1小節', mode: 'bars', value: 1 },
  { key: '2bar', label: '2小節', mode: 'bars', value: 2 },
  { key: '4beat', label: '4拍', mode: 'beats', value: 4 },
  { key: '8beat', label: '8拍', mode: 'beats', value: 8 },
];
