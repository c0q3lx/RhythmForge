import type { ChannelKey, RhythmState, SoundType, VisualBeatEvent } from '../types/rhythm';
import { CHANNELS } from '../types/rhythm';
import { buildMeasureSteps, getCountInBeatCount, getStepsPerBeat } from '../utils/rhythmUtils';

const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD_TIME = 0.12;

export class MetronomeEngine {
  private audioCtx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private schedulerTimer: number | null = null;
  private rafId: number | null = null;
  private isPlaying = false;

  private getState: () => RhythmState;
  private onVisualEvent: (event: VisualBeatEvent) => void;
  private onStop?: () => void;

  // Scheduler cursor
  private nextNoteTime = 0;
  private currentMeasureIndex = 0;
  private currentRepeatIndex = 0; // 0-based
  private currentStepIndex = 0;
  private barCounterInCycle = 0; // counts completed/current bars for bar mute

  // Count-in phase state
  private isCountingIn = false;
  private countInTotalSteps = 0;
  private countInRemainingSteps = 0;
  private countInStepCursor = 0;
  private countInStepsPerBeat = 1;

  // Timestamped visual events queue
  private visualQueue: VisualBeatEvent[] = [];

  constructor(
    getState: () => RhythmState,
    onVisualEvent: (event: VisualBeatEvent) => void,
    onStop?: () => void
  ) {
    this.getState = getState;
    this.onVisualEvent = onVisualEvent;
    this.onStop = onStop;
  }

  private ensureAudioContext(): AudioContext {
    if (!this.audioCtx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new AudioCtx();
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume();
    }
    if (!this.noiseBuffer && this.audioCtx) {
      const sampleRate = this.audioCtx.sampleRate;
      const bufferSize = Math.floor(sampleRate * 0.1);
      const buffer = this.audioCtx.createBuffer(1, bufferSize, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    return this.audioCtx;
  }

  public start(overrideStartMeasureIndex?: number): void {
    const state = this.getState();
    const ctx = this.ensureAudioContext();

    this.stopInternal(false);

    this.isPlaying = true;
    const safeStartIdx =
      overrideStartMeasureIndex !== undefined
        ? Math.max(0, Math.min(state.measures.length - 1, overrideStartMeasureIndex))
        : Math.max(0, Math.min(state.measures.length - 1, state.startMeasureIndex));

    this.currentMeasureIndex = safeStartIdx;
    this.currentRepeatIndex = 0;
    this.currentStepIndex = 0;
    this.barCounterInCycle = 0;
    this.visualQueue = [];

    if (state.countIn.enabled) {
      const totalBeats = getCountInBeatCount(state);
      const stepsPerBeat = state.countIn.followSubdivision ? getStepsPerBeat(state.subdivisionMode) : 1;
      this.isCountingIn = true;
      this.countInStepsPerBeat = stepsPerBeat;
      this.countInTotalSteps = totalBeats * stepsPerBeat;
      this.countInRemainingSteps = this.countInTotalSteps;
      this.countInStepCursor = 0;
    } else {
      this.isCountingIn = false;
      this.countInTotalSteps = 0;
      this.countInRemainingSteps = 0;
      this.countInStepCursor = 0;
    }

    this.nextNoteTime = ctx.currentTime + 0.04;

    this.schedulerTimer = window.setInterval(() => {
      this.scheduler();
    }, LOOKAHEAD_MS);

    const drawLoop = () => {
      if (!this.isPlaying || !this.audioCtx) return;
      const now = this.audioCtx.currentTime;
      while (this.visualQueue.length > 0 && this.visualQueue[0].time <= now + 0.01) {
        const evt = this.visualQueue.shift()!;
        this.onVisualEvent(evt);
      }
      this.rafId = window.requestAnimationFrame(drawLoop);
    };
    this.rafId = window.requestAnimationFrame(drawLoop);
  }

  public stop(): void {
    this.stopInternal(true);
  }

  private stopInternal(notify: boolean): void {
    this.isPlaying = false;
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.visualQueue = [];
    this.isCountingIn = false;
    this.countInRemainingSteps = 0;
    this.countInStepCursor = 0;
    if (notify && this.onStop) {
      this.onStop();
    }
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  private scheduler(): void {
    if (!this.isPlaying || !this.audioCtx) return;
    const state = this.getState();
    const currentTime = this.audioCtx.currentTime;

    // Prevent catch-up storms if tab was backgrounded
    if (this.nextNoteTime < currentTime - 0.15) {
      this.nextNoteTime = currentTime + 0.04;
    }

    while (this.nextNoteTime < currentTime + SCHEDULE_AHEAD_TIME) {
      if (this.isCountingIn) {
        this.scheduleCountInStep(state, this.nextNoteTime);
      } else {
        this.scheduleMeasureStep(state, this.nextNoteTime);
      }
    }
  }

  private getBeatDurationSec(bpm: number, denominator: number): number {
    const safeBpm = Math.max(30, Math.min(300, bpm));
    // Quarter-note reference adjusted cleanly so denominator 8/16 feel musical and accurate
    const quarterDur = 60.0 / safeBpm;
    if (denominator === 2) return quarterDur * 2;
    if (denominator === 8) return quarterDur * 0.5;
    if (denominator === 16) return quarterDur * 0.25;
    return quarterDur;
  }

  private scheduleCountInStep(state: RhythmState, time: number): void {
    const startMeasure = state.measures[this.currentMeasureIndex] || state.measures[0];
    const denominator = startMeasure ? startMeasure.denominator : 4;
    const beatDur = this.getBeatDurationSec(state.bpm, denominator);
    const stepDur = beatDur / this.countInStepsPerBeat;

    const isBeatHead = this.countInStepCursor % this.countInStepsPerBeat === 0;
    const beatIndex = Math.floor(this.countInStepCursor / this.countInStepsPerBeat);
    const totalBeats = Math.round(this.countInTotalSteps / this.countInStepsPerBeat);
    const remainingBeats = totalBeats - beatIndex;
    const subStep = this.countInStepCursor % this.countInStepsPerBeat;

    const pitchBase = state.countIn.soundPitch || 1760;
    if (isBeatHead) {
      const vol = state.masterVolume * (beatIndex === 0 ? 1.0 : 0.85);
      if (vol > 0.001) {
        this.playVoice(time, state.soundType, beatIndex === 0 ? pitchBase * 1.12 : pitchBase, vol, 'downbeat', true);
      }
    } else if (state.countIn.followSubdivision) {
      const vol = state.masterVolume * 0.38;
      if (vol > 0.001) {
        this.playVoice(time, state.soundType, pitchBase * 0.65, vol, 'eighth', true);
      }
    }

    this.visualQueue.push({
      time,
      isCountIn: true,
      countInRemaining: remainingBeats,
      countInTotal: totalBeats,
      countInStepIndex: this.countInStepCursor,
      measureIndex: this.currentMeasureIndex,
      repeatIndex: 1,
      repeatTotal: startMeasure ? startMeasure.repeat : 1,
      stepIndex: beatIndex,
      stepsInMeasure: totalBeats,
      beatNumber: beatIndex + 1,
      subStepIndex: subStep,
      channel: beatIndex === 0 ? 'downbeat' : 'beat',
      isMuted: false,
      isBarMuted: false,
      label: String(remainingBeats),
    });

    this.nextNoteTime += stepDur;
    this.countInStepCursor++;
    this.countInRemainingSteps--;

    if (this.countInRemainingSteps <= 0) {
      this.isCountingIn = false;
      this.currentRepeatIndex = 0;
      this.currentStepIndex = 0;
      this.barCounterInCycle = 0;
    }
  }

  private scheduleMeasureStep(state: RhythmState, time: number): void {
    if (state.measures.length === 0) return;

    if (this.currentMeasureIndex >= state.measures.length) {
      this.currentMeasureIndex = 0;
    }
    const measure = state.measures[this.currentMeasureIndex];
    const steps = buildMeasureSteps(measure, state.subdivisionMode);
    if (steps.length === 0) return;

    if (this.currentStepIndex >= steps.length) {
      this.currentStepIndex = 0;
    }

    const stepMeta = steps[this.currentStepIndex];
    const stepsPerBeat = getStepsPerBeat(state.subdivisionMode);
    const beatDur = this.getBeatDurationSec(state.bpm, measure.denominator);
    const stepDur = beatDur / stepsPerBeat;

    // Bar mute check: N bars play -> M bars silent
    let isBarMuted = false;
    if (state.barMuteEnabled) {
      const playBars = Math.max(1, state.barMutePlayBars);
      const silentBars = Math.max(1, state.barMuteSilentBars);
      const cycleLen = playBars + silentBars;
      const posInCycle = this.barCounterInCycle % cycleLen;
      isBarMuted = posInCycle >= playBars;
    }

    const isCustomMuted = Boolean(measure.customMutes[String(stepMeta.stepIndex)]);
    const channelVol = state.volumes[stepMeta.channel] ?? 0;
    const totalVol = state.masterVolume * channelVol;

    if (!isBarMuted && !isCustomMuted && totalVol > 0.001) {
      const channelDef = CHANNELS.find((c) => c.key === stepMeta.channel);
      const freq = channelDef ? channelDef.pitchHz : 880;
      this.playVoice(time, state.soundType, freq, totalVol, stepMeta.channel, false);
    }

    this.visualQueue.push({
      time,
      isCountIn: false,
      countInRemaining: 0,
      countInTotal: 0,
      countInStepIndex: 0,
      measureIndex: this.currentMeasureIndex,
      repeatIndex: this.currentRepeatIndex + 1,
      repeatTotal: measure.repeat,
      stepIndex: stepMeta.stepIndex,
      stepsInMeasure: steps.length,
      beatNumber: stepMeta.beatNumber,
      subStepIndex: stepMeta.subStepIndex,
      channel: stepMeta.channel,
      isMuted: isCustomMuted,
      isBarMuted,
      label: stepMeta.label,
    });

    this.nextNoteTime += stepDur;
    this.currentStepIndex++;

    if (this.currentStepIndex >= steps.length) {
      this.currentStepIndex = 0;
      this.barCounterInCycle++;
      this.currentRepeatIndex++;
      if (this.currentRepeatIndex >= Math.max(1, measure.repeat)) {
        this.currentRepeatIndex = 0;
        this.currentMeasureIndex = (this.currentMeasureIndex + 1) % state.measures.length;
      }
    }
  }

  private playVoice(
    time: number,
    soundType: SoundType,
    freq: number,
    volume: number,
    channel: ChannelKey,
    isCountIn: boolean
  ): void {
    const ctx = this.audioCtx;
    if (!ctx) return;

    const gain = ctx.createGain();
    gain.connect(ctx.destination);
    const safeVol = Math.max(0.0001, Math.min(1, volume));

    if (soundType === 'beep') {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, time);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(safeVol * 0.45, time + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + (isCountIn ? 0.075 : 0.065));
      osc.connect(gain);
      osc.start(time);
      osc.stop(time + 0.09);
      return;
    }

    if (soundType === 'woodblock') {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      osc.type = 'triangle';
      const base = freq * 0.85;
      osc.frequency.setValueAtTime(base * 1.18, time);
      osc.frequency.exponentialRampToValueAtTime(base * 0.92, time + 0.032);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(base * 1.25, time);
      filter.Q.setValueAtTime(5.5, time);

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(safeVol * 0.85, time + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);

      osc.connect(filter);
      filter.connect(gain);
      osc.start(time);
      osc.stop(time + 0.065);
      return;
    }

    if (soundType === 'drum') {
      if (isCountIn) {
        // Crisp rim/stick count-in
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq * 0.95, time);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.45, time + 0.025);
        gain.gain.setValueAtTime(safeVol * 0.55, time);
        gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);
        osc.connect(gain);
        osc.start(time);
        osc.stop(time + 0.055);
        return;
      }

      if (channel === 'downbeat') {
        // Punchy kick drum
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(160, time);
        osc.frequency.exponentialRampToValueAtTime(48, time + 0.085);
        gain.gain.setValueAtTime(safeVol * 0.85, time);
        gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);
        osc.connect(gain);
        osc.start(time);
        osc.stop(time + 0.16);
        return;
      }

      if (channel === 'beat') {
        // Crisp snare / rimshot
        if (this.noiseBuffer) {
          const noise = ctx.createBufferSource();
          noise.buffer = this.noiseBuffer;
          const filter = ctx.createBiquadFilter();
          filter.type = 'highpass';
          filter.frequency.setValueAtTime(1400, time);
          const nGain = ctx.createGain();
          nGain.gain.setValueAtTime(safeVol * 0.35, time);
          nGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.065);
          noise.connect(filter);
          filter.connect(nGain);
          nGain.connect(ctx.destination);
          noise.start(time);
          noise.stop(time + 0.075);
        }
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(240, time);
        osc.frequency.exponentialRampToValueAtTime(110, time + 0.04);
        gain.gain.setValueAtTime(safeVol * 0.45, time);
        gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
        osc.connect(gain);
        osc.start(time);
        osc.stop(time + 0.06);
        return;
      }

      // Hi-hat tick for subdivisions
      if (this.noiseBuffer) {
        const noise = ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.setValueAtTime(channel === 'eighth' ? 6500 : 8200, time);
        gain.gain.setValueAtTime(safeVol * 0.42, time);
        gain.gain.exponentialRampToValueAtTime(0.0001, time + (channel === 'eighth' ? 0.045 : 0.028));
        noise.connect(filter);
        filter.connect(gain);
        noise.start(time);
        noise.stop(time + 0.055);
      }
      return;
    }

    // Default: Digital Click
    const osc = ctx.createOscillator();
    osc.type = isCountIn || channel === 'downbeat' ? 'triangle' : 'square';
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.72, time + 0.02);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(12000, freq * 3.2), time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(safeVol * 0.62, time + 0.0015);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + (isCountIn ? 0.036 : 0.028));

    osc.connect(filter);
    filter.connect(gain);
    osc.start(time);
    osc.stop(time + 0.045);
  }

  public dispose(): void {
    this.stopInternal(false);
    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
    }
  }
}
