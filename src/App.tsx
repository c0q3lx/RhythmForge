import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Plus,
  RotateCcw,
  Save,
  Share2,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { MetronomeEngine } from './audio/metronomeEngine';
import { BpmDial } from './components/BpmDial';
import { ConfirmDeleteModal, SavePresetModal, ShareModal } from './components/PresetModals';
import { PresetLibrary } from './components/PresetLibrary';
import { RotaryKnob } from './components/RotaryKnob';
import { SequenceBuilder } from './components/SequenceBuilder';
import { VisualBeatDisplay } from './components/VisualBeatDisplay';
import { BUILT_IN_PRESETS, DEFAULT_STATE } from './data/builtInPresets';
import {
  apiCreatePreset,
  apiDeletePreset,
  apiFetchPresetById,
  apiUpdatePreset,
  clearLocalCache,
  enqueueSyncOp,
  getOrCreateDeviceId,
  isStaticOnlyMode,
  loadCachedPresets,
  loadSyncQueue,
  loadWorkingState,
  saveCachedPresets,
  saveWorkingState,
  syncWithCloud,
} from './services/storageService';
import type {
  ChannelKey,
  MeasureConfig,
  PresetRecord,
  RhythmState,
  SoundType,
  SubdivisionMode,
  VisualBeatEvent,
} from './types/rhythm';
import {
  CHANNELS,
  COUNT_IN_PRESETS,
  QUICK_VOLUME_PRESETS,
  SOUND_OPTIONS,
  SUBDIVISION_OPTIONS,
} from './types/rhythm';
import {
  cloneState,
  decodeStateFromHash,
  encodeStateToHash,
  formatGrouping,
  normalizeState,
  statesAreEqual,
} from './utils/rhythmUtils';

type TabView = 'studio' | 'sequence' | 'presets';

interface ToastMessage {
  id: number;
  text: string;
  tone?: 'neutral' | 'success' | 'error';
  undoAction?: () => void;
}

export default function App() {
  const [deviceId] = useState<string>(() => getOrCreateDeviceId());
  const [activeTab, setActiveTab] = useState<TabView>('studio');

  const [state, setState] = useState<RhythmState>(() => loadWorkingState() || cloneState(DEFAULT_STATE));
  const stateRef = useRef<RhythmState>(state);
  useEffect(() => {
    stateRef.current = state;
    saveWorkingState(state);
  }, [state]);

  const [isPlaying, setIsPlaying] = useState(false);
  const [activeEvent, setActiveEvent] = useState<VisualBeatEvent | null>(null);
  const engineRef = useRef<MetronomeEngine | null>(null);

  // Tap tempo state
  const tapTimesRef = useRef<number[]>([]);
  const [tapCount, setTapCount] = useState(0);

  // Presets & cloud sync state
  const [userPresets, setUserPresets] = useState<PresetRecord[]>(() => loadCachedPresets());
  const [activePreset, setActivePreset] = useState<PresetRecord | null>(null);
  const [baselineState, setBaselineState] = useState<RhythmState>(() => cloneState(DEFAULT_STATE));
  const [isSyncing, setIsSyncing] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(() => loadSyncQueue().length);

  // Modals & Toasts
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveModalMode, setSaveModalMode] = useState<'create' | 'edit'>('create');
  const [editingPreset, setEditingPreset] = useState<PresetRecord | null>(null);
  const [isSavingPreset, setIsSavingPreset] = useState(false);

  const [shareModalTarget, setShareModalTarget] = useState<{
    name: string;
    cloudId: string | null;
    state: RhythmState;
  } | null>(null);

  const [deleteTargets, setDeleteTargets] = useState<PresetRecord[]>([]);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (text: string, options?: { tone?: 'neutral' | 'success' | 'error'; duration?: number; undoAction?: () => void }) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      const id = Date.now();
      setToast({ id, text, tone: options?.tone || 'neutral', undoAction: options?.undoAction });
      toastTimerRef.current = window.setTimeout(() => {
        setToast((prev) => (prev && prev.id === id ? null : prev));
      }, options?.duration ?? 3000);
    },
    []
  );

  // Initialize audio engine once
  useEffect(() => {
    const engine = new MetronomeEngine(
      () => stateRef.current,
      (evt) => setActiveEvent(evt),
      () => {
        setIsPlaying(false);
        setActiveEvent(null);
      }
    );
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleTogglePlay = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.getIsPlaying()) {
      engine.stop();
    } else {
      setIsPlaying(true);
      engine.start();
    }
  }, []);

  const handlePlayFromMeasure = useCallback((index: number) => {
    setState((prev) => ({
      ...prev,
      startMeasureIndex: Math.max(0, Math.min(prev.measures.length - 1, index)),
    }));
    const engine = engineRef.current;
    if (!engine) return;
    setIsPlaying(true);
    engine.start(index);
  }, []);

  // Keyboard shortcut: Space to toggle play/stop (except when typing in form controls)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const tag = target.tagName.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable) {
        return;
      }
      if (saveModalOpen || shareModalTarget !== null || deleteTargets.length > 0) {
        return;
      }
      e.preventDefault();
      handleTogglePlay();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay, saveModalOpen, shareModalTarget, deleteTargets.length]);

  // Initial cloud sync + URL restore (?id=... or #set=...)
  const performSync = useCallback(async (silent = false) => {
    setIsSyncing(true);
    try {
      const result = await syncWithCloud(deviceId);
      setUserPresets(result.presets);
      setPendingSyncCount(result.pendingCount);
      setIsOffline(result.offline);
      if (!silent) {
        if (result.staticOnly) {
          showToast('ローカル保存モードで動作中です（URLハッシュ #set= で共有可能）', { tone: 'neutral' });
        } else {
          showToast(result.offline ? 'オフラインのためローカルキャッシュを表示しています' : 'クラウドと同期しました', {
            tone: result.offline ? 'neutral' : 'success',
          });
        }
      }
    } finally {
      setIsSyncing(false);
    }
  }, [deviceId, showToast]);

  useEffect(() => {
    void performSync(true);

    const handleOnline = () => {
      void performSync(true);
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [performSync]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sharedId = params.get('id');
    const hash = window.location.hash;

    if (sharedId && /^[a-zA-Z0-9_-]{4,80}$/.test(sharedId)) {
      apiFetchPresetById(sharedId)
        .then((preset) => {
          setState(cloneState(preset.state));
          setBaselineState(cloneState(preset.state));
          setActivePreset(preset);
          showToast(`共有プリセット「${preset.name}」を読み込みました`, { tone: 'success' });
        })
        .catch(() => {
          showToast('共有IDのプリセットを読み込めませんでした', { tone: 'error' });
        });
    } else if (hash.startsWith('#set=')) {
      const decoded = decodeStateFromHash(hash.slice(5));
      if (decoded) {
        setState(cloneState(decoded));
        setBaselineState(cloneState(decoded));
        setActivePreset(null);
        showToast('共有URLから設定を復元しました', { tone: 'success' });
      }
    }
  }, [showToast]);

  // Derived dirty status
  const isDirty = useMemo(() => !statesAreEqual(state, baselineState), [state, baselineState]);
  const canOverwriteActive = activePreset !== null && activePreset.source !== 'builtin' && activePreset.deviceId === deviceId;

  // Tempo controls
  const setBpm = useCallback((nextBpm: number) => {
    const clamped = Math.max(30, Math.min(300, Math.round(nextBpm)));
    setState((prev) => ({ ...prev, bpm: clamped }));
  }, []);

  const handleTapTempo = () => {
    const now = performance.now();
    const prevTaps = tapTimesRef.current;
    if (prevTaps.length > 0 && now - prevTaps[prevTaps.length - 1] > 2000) {
      tapTimesRef.current = [now];
      setTapCount(1);
      return;
    }
    const nextTaps = [...prevTaps, now].slice(-5);
    tapTimesRef.current = nextTaps;
    setTapCount(nextTaps.length);

    if (nextTaps.length >= 2) {
      let sum = 0;
      for (let i = 1; i < nextTaps.length; i++) {
        sum += nextTaps[i] - nextTaps[i - 1];
      }
      const avgMs = sum / (nextTaps.length - 1);
      const calculated = Math.round(60000 / avgMs);
      setBpm(calculated);
    }
  };

  // Subdivision mode change with auto volume assist
  const handleSelectSubdivision = (mode: SubdivisionMode) => {
    setState((prev) => {
      const nextVolumes = { ...prev.volumes };
      if (mode === 'eighth' && nextVolumes.eighth <= 0.01) {
        nextVolumes.eighth = 0.45;
      } else if (mode === 'sixteenth') {
        if (nextVolumes.eighth <= 0.01) nextVolumes.eighth = 0.45;
        if (nextVolumes.sixteenth <= 0.01) nextVolumes.sixteenth = 0.38;
      } else if (mode === 'triplet' && nextVolumes.triplet <= 0.01) {
        nextVolumes.triplet = 0.55;
      }
      return {
        ...prev,
        subdivisionMode: mode,
        volumes: nextVolumes,
      };
    });
  };

  const handleChannelVolumeChange = (key: ChannelKey, val: number) => {
    setState((prev) => ({
      ...prev,
      volumes: { ...prev.volumes, [key]: val },
    }));
  };

  const handleToggleStepMute = (measureIndex: number, stepIndex: number) => {
    setState((prev) => {
      const nextMeasures = prev.measures.map((m, idx) => {
        if (idx !== measureIndex) return m;
        const nextMutes = { ...m.customMutes };
        const key = String(stepIndex);
        if (nextMutes[key]) {
          delete nextMutes[key];
        } else {
          nextMutes[key] = true;
        }
        return { ...m, customMutes: nextMutes };
      });
      return { ...prev, measures: nextMeasures };
    });
  };

  // Sequence builder handlers
  const handleUpdateMeasures = (measures: MeasureConfig[], nextStartIndex?: number) => {
    setState((prev) => ({
      ...prev,
      measures,
      startMeasureIndex:
        nextStartIndex !== undefined
          ? Math.max(0, Math.min(measures.length - 1, nextStartIndex))
          : Math.max(0, Math.min(measures.length - 1, prev.startMeasureIndex)),
    }));
  };

  const handleDeleteMeasure = (index: number) => {
    const prevMeasures = stateRef.current.measures;
    const prevStart = stateRef.current.startMeasureIndex;

    if (prevMeasures.length <= 1) {
      const resetMeasure: MeasureConfig = {
        id: 1,
        numerator: 4,
        denominator: 4,
        grouping: [1, 1, 1, 1],
        repeat: 1,
        customMutes: {},
      };
      setState((prev) => ({
        ...prev,
        measures: [resetMeasure],
        startMeasureIndex: 0,
      }));
      showToast('最後の小節を 4/4 にリセットしました', {
        duration: 3000,
        undoAction: () => {
          setState((p) => ({ ...p, measures: prevMeasures, startMeasureIndex: prevStart }));
        },
      });
      return;
    }

    const nextMeasures = prevMeasures.filter((_, i) => i !== index);
    let nextStart = prevStart;
    if (index < prevStart) {
      nextStart = Math.max(0, prevStart - 1);
    } else if (prevStart >= nextMeasures.length) {
      nextStart = nextMeasures.length - 1;
    }

    setState((prev) => ({
      ...prev,
      measures: nextMeasures,
      startMeasureIndex: nextStart,
    }));

    showToast(`小節 #${index + 1} を削除しました`, {
      duration: 3000,
      undoAction: () => {
        setState((p) => ({ ...p, measures: prevMeasures, startMeasureIndex: prevStart }));
      },
    });
  };

  // Preset Save / Edit / Overwrite / Delete / Share
  const openSaveNewModal = () => {
    setSaveModalMode('create');
    setEditingPreset(null);
    setSaveModalOpen(true);
  };

  const openEditMetadataModal = (preset: PresetRecord) => {
    setSaveModalMode('edit');
    setEditingPreset(preset);
    setSaveModalOpen(true);
  };

  const handleOverwriteActive = async () => {
    if (!canOverwriteActive || !activePreset) return;
    setIsSavingPreset(true);
    const now = new Date().toISOString();
    const optimistic: PresetRecord = {
      ...activePreset,
      state: cloneState(state),
      updatedAt: now,
    };

    if (isStaticOnlyMode()) {
      const nextList = [optimistic, ...userPresets.filter((p) => p.id !== optimistic.id)];
      setUserPresets(nextList);
      saveCachedPresets(nextList);
      setActivePreset(optimistic);
      setBaselineState(cloneState(optimistic.state));
      setIsSavingPreset(false);
      showToast('ローカルに上書き保存しました', { tone: 'success' });
      return;
    }

    try {
      const updated = await apiUpdatePreset(activePreset.id, {
        deviceId,
        name: activePreset.name,
        note: activePreset.note,
        tags: activePreset.tags,
        state: cloneState(state),
      });
      const nextList = [updated, ...userPresets.filter((p) => p.id !== updated.id)];
      setUserPresets(nextList);
      saveCachedPresets(nextList);
      setActivePreset(updated);
      setBaselineState(cloneState(updated.state));
      setIsOffline(false);
      showToast('変更を上書き保存しました', { tone: 'success' });
    } catch {
      optimistic.isPendingSync = true;
      enqueueSyncOp({ type: 'update', presetId: optimistic.id, payload: optimistic });
      const nextList = [optimistic, ...userPresets.filter((p) => p.id !== optimistic.id)];
      setUserPresets(nextList);
      saveCachedPresets(nextList);
      setActivePreset(optimistic);
      setBaselineState(cloneState(optimistic.state));
      setPendingSyncCount(loadSyncQueue().length);
      setIsOffline(true);
      showToast('オフラインのためローカル保存し、同期待ちに追加しました');
    } finally {
      setIsSavingPreset(false);
    }
  };

  const handleSubmitSaveModal = async (data: { name: string; note: string; tags: string[] }) => {
    setIsSavingPreset(true);
    const now = new Date().toISOString();

    if (saveModalMode === 'edit' && editingPreset) {
      const optimistic: PresetRecord = {
        ...editingPreset,
        name: data.name,
        note: data.note,
        tags: data.tags,
        updatedAt: now,
      };
      if (isStaticOnlyMode()) {
        const nextList = [optimistic, ...userPresets.filter((p) => p.id !== optimistic.id)];
        setUserPresets(nextList);
        saveCachedPresets(nextList);
        if (activePreset?.id === optimistic.id) setActivePreset(optimistic);
        setSaveModalOpen(false);
        setIsSavingPreset(false);
        showToast('プリセット情報を更新しました', { tone: 'success' });
        return;
      }
      try {
        const updated = await apiUpdatePreset(editingPreset.id, {
          deviceId,
          name: data.name,
          note: data.note,
          tags: data.tags,
        });
        const nextList = [updated, ...userPresets.filter((p) => p.id !== updated.id)];
        setUserPresets(nextList);
        saveCachedPresets(nextList);
        if (activePreset?.id === updated.id) setActivePreset(updated);
        setSaveModalOpen(false);
        showToast('プリセット情報を更新しました', { tone: 'success' });
      } catch {
        optimistic.isPendingSync = true;
        enqueueSyncOp({ type: 'update', presetId: optimistic.id, payload: optimistic });
        const nextList = [optimistic, ...userPresets.filter((p) => p.id !== optimistic.id)];
        setUserPresets(nextList);
        saveCachedPresets(nextList);
        if (activePreset?.id === optimistic.id) setActivePreset(optimistic);
        setPendingSyncCount(loadSyncQueue().length);
        setIsOffline(true);
        setSaveModalOpen(false);
        showToast('オフラインで更新しました（オンライン復帰時に同期）');
      } finally {
        setIsSavingPreset(false);
      }
      return;
    }

    if (isStaticOnlyMode()) {
      const localId = crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : `loc_${Date.now()}`;
      const localRecord: PresetRecord = {
        id: localId,
        deviceId,
        name: data.name,
        note: data.note,
        tags: data.tags,
        state: cloneState(state),
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        source: 'local',
        isPendingSync: false,
      };
      const nextList = [localRecord, ...userPresets];
      setUserPresets(nextList);
      saveCachedPresets(nextList);
      setActivePreset(localRecord);
      setBaselineState(cloneState(localRecord.state));
      setSaveModalOpen(false);
      setIsSavingPreset(false);
      showToast('ブラウザに保存しました', { tone: 'success' });
      return;
    }

    // Create new preset in cloud
    try {
      const created = await apiCreatePreset({
        deviceId,
        name: data.name,
        note: data.note,
        tags: data.tags,
        state: cloneState(state),
      });
      const nextList = [created, ...userPresets];
      setUserPresets(nextList);
      saveCachedPresets(nextList);
      setActivePreset(created);
      setBaselineState(cloneState(created.state));
      setIsOffline(false);
      setSaveModalOpen(false);
      showToast(`クラウドに保存しました（共有ID: ${created.id}）`, { tone: 'success' });
    } catch {
      const tempId = crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : `loc_${Date.now()}`;
      const localRecord: PresetRecord = {
        id: tempId,
        deviceId,
        name: data.name,
        note: data.note,
        tags: data.tags,
        state: cloneState(state),
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        source: 'local',
        isPendingSync: true,
      };
      enqueueSyncOp({ type: 'create', presetId: localRecord.id, payload: localRecord });
      const nextList = [localRecord, ...userPresets];
      setUserPresets(nextList);
      saveCachedPresets(nextList);
      setActivePreset(localRecord);
      setBaselineState(cloneState(localRecord.state));
      setPendingSyncCount(loadSyncQueue().length);
      setIsOffline(true);
      setSaveModalOpen(false);
      showToast('オフラインのためローカルに保存しました（復帰時に同期）');
    } finally {
      setIsSavingPreset(false);
    }
  };

  const handleConfirmDelete = async () => {
    const targets = deleteTargets;
    setDeleteTargets([]);
    const targetIds = new Set(targets.map((t) => t.id));
    const nextList = userPresets.filter((p) => !targetIds.has(p.id));
    setUserPresets(nextList);
    saveCachedPresets(nextList);
    if (activePreset && targetIds.has(activePreset.id)) {
      setActivePreset(null);
    }

    if (isStaticOnlyMode()) {
      showToast(`${targets.length} 件のプリセットを削除しました`, { tone: 'success' });
      return;
    }

    let failed = 0;
    for (const preset of targets) {
      try {
        await apiDeletePreset(preset.id, deviceId);
      } catch {
        failed++;
        enqueueSyncOp({ type: 'delete', presetId: preset.id });
      }
    }
    if (failed > 0) {
      setPendingSyncCount(loadSyncQueue().length);
      setIsOffline(true);
      showToast(`${targets.length} 件を削除しました（${failed} 件は同期待ち）`);
    } else {
      showToast(`${targets.length} 件のプリセットを削除しました`, { tone: 'success' });
    }
  };

  const handleLoadPreset = (preset: PresetRecord) => {
    const normalized = normalizeState(preset.state);
    setState(cloneState(normalized));
    setBaselineState(cloneState(normalized));
    setActivePreset(preset);
    setActiveTab('studio');
    showToast(`「${preset.name}」を読み込みました`, { tone: 'success' });
  };

  const handleImportById = async (id: string) => {
    try {
      const preset = await apiFetchPresetById(id);
      setState(cloneState(preset.state));
      setBaselineState(cloneState(preset.state));
      setActivePreset(preset);
      // Save to cached list if not already present
      setUserPresets((prev) => {
        if (prev.some((p) => p.id === preset.id)) return prev;
        const next = [preset, ...prev];
        saveCachedPresets(next);
        return next;
      });
      setActiveTab('studio');
      showToast(`共有プリセット「${preset.name}」を復元しました`, { tone: 'success' });
    } catch (err) {
      showToast(err instanceof Error ? err.message : '共有IDの取得に失敗しました', { tone: 'error' });
    }
  };

  const handleExportJson = () => {
    const payload = {
      app: 'RhythmForge Pro',
      version: 1,
      exportedAt: new Date().toISOString(),
      name: activePreset?.name || 'RhythmForge Preset',
      state,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rhythmforge-preset-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('JSONファイルを書き出しました', { tone: 'success' });
  };

  const handleImportJson = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const rawState = parsed && typeof parsed === 'object' && 'state' in parsed ? parsed.state : parsed;
        const normalized = normalizeState(rawState);
        setState(cloneState(normalized));
        setBaselineState(cloneState(normalized));
        setActivePreset(null);
        setActiveTab('studio');
        showToast('JSONから設定を読み込みました', { tone: 'success' });
      } catch {
        showToast('JSONファイルの形式が正しくありません', { tone: 'error' });
      }
    };
    reader.readAsText(file);
  };

  const handleResetLocalCache = () => {
    clearLocalCache();
    setUserPresets([]);
    setPendingSyncCount(0);
    void performSync(true);
    showToast('ローカルキャッシュを初期化し、再同期を開始しました');
  };

  const openShareCurrent = () => {
    setShareModalTarget({
      name: activePreset?.name || '現在のリズム設定',
      cloudId: activePreset && activePreset.source !== 'builtin' ? activePreset.id : null,
      state,
    });
  };

  const shareUrls = useMemo(() => {
    if (!shareModalTarget) return { cloudUrl: null, hashUrl: '' };
    const base = `${window.location.origin}${window.location.pathname}`;
    const cloudUrl = shareModalTarget.cloudId ? `${base}?id=${encodeURIComponent(shareModalTarget.cloudId)}` : null;
    const hashUrl = `${base}#set=${encodeStateToHash(shareModalTarget.state)}`;
    return { cloudUrl, hashUrl };
  }, [shareModalTarget]);

  const currentCountInPresetKey =
    state.countIn.mode === 'bars' && state.countIn.value === 1
      ? '1bar'
      : state.countIn.mode === 'bars' && state.countIn.value === 2
      ? '2bar'
      : state.countIn.mode === 'beats' && state.countIn.value === 4
      ? '4beat'
      : state.countIn.mode === 'beats' && state.countIn.value === 8
      ? '8beat'
      : '';

  const activeMeasureIdxForDisplay =
    isPlaying && activeEvent && !activeEvent.isCountIn
      ? activeEvent.measureIndex
      : null;

  return (
    <div className="min-h-screen bg-[#0B0D12] text-[#F1F5F9] flex flex-col">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#0B0D12]/95 backdrop-blur border-b border-[#232A38]">
        <div className="max-w-[1360px] mx-auto px-5 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 hover:text-amber-300 transition-colors"
          >
            RhythmForge Pro
          </button>

          <nav className="flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('studio')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'studio'
                  ? 'text-white border-amber-400'
                  : 'text-slate-400 border-transparent hover:text-slate-200'
              }`}
            >
              メトロノーム
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('sequence')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'sequence'
                  ? 'text-white border-amber-400'
                  : 'text-slate-400 border-transparent hover:text-slate-200'
              }`}
            >
              シーケンス
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('presets')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'presets'
                  ? 'text-white border-amber-400'
                  : 'text-slate-400 border-transparent hover:text-slate-200'
              }`}
            >
              プリセット
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={openSaveNewModal}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-[#0B0D12] hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
            >
              {isStaticOnlyMode() ? '保存' : 'クラウド保存'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1360px] w-full mx-auto px-5 py-6 space-y-6">
        {/* Quiet unboxed active preset bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#1E2430]">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
            <span className="font-medium text-slate-200">
              {activePreset ? activePreset.name : 'カスタム設定'}
              {isDirty && (
                <span className="ml-1 text-amber-400 font-bold" title="未保存の変更があります">
                  *
                </span>
              )}
            </span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {state.bpm} BPM
            </span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {state.measures.length}小節ループ
            </span>
            {state.barMuteEnabled && (
              <>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="text-xs text-rose-400 tabular-nums">
                  バーミュート {state.barMutePlayBars}/{state.barMuteSilentBars}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            {canOverwriteActive && isDirty && (
              <button
                type="button"
                onClick={handleOverwriteActive}
                disabled={isSavingPreset}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#131720] border border-amber-400/60 text-amber-300 hover:bg-amber-500/10 transition-colors whitespace-nowrap shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                上書き保存
              </button>
            )}
            <button
              type="button"
              onClick={openShareCurrent}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#131720] border border-[#232A38] text-slate-300 hover:text-white hover:border-[#323C4F] transition-colors whitespace-nowrap shrink-0"
            >
              <Share2 className="w-3.5 h-3.5" />
              共有
            </button>
          </div>
        </div>

        {activeTab === 'studio' && (
          <div className="space-y-6">
            {/* Visual Beat Display */}
            <VisualBeatDisplay
              state={state}
              isPlaying={isPlaying}
              activeEvent={activeEvent}
              onToggleStepMute={handleToggleStepMute}
            />

            {/* Two-column Studio Deck */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Left Column: Transport, BPM Dial, Count-In, Sound, Master */}
              <section
                aria-label="テンポと再生コントロール"
                className="lg:col-span-4 bg-[#131720] border border-[#232A38] rounded-xl p-5 flex flex-col justify-between gap-5"
              >
                <div className="flex flex-col items-center gap-3">
                  <BpmDial bpm={state.bpm} isPlaying={isPlaying} onChange={setBpm} />

                  {/* Step buttons + Tap Tempo */}
                  <div className="w-full grid grid-cols-5 gap-1.5">
                    {[-5, -1].map((delta) => (
                      <button
                        key={delta}
                        type="button"
                        onClick={() => setBpm(state.bpm + delta)}
                        className="py-2 rounded-lg bg-[#0E1118] border border-[#232A38] font-mono text-xs font-semibold text-slate-200 hover:border-amber-400/60 hover:text-amber-300 transition-colors tabular-nums"
                      >
                        {delta}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={handleTapTempo}
                      className="py-2 rounded-lg bg-[#1A202C] border border-[#323C4F] text-xs font-semibold text-white hover:border-amber-400/70 active:scale-[0.98] transition-all whitespace-nowrap"
                      title="連続タップでテンポを測定（2秒以上でリセット）"
                    >
                      TAP{tapCount > 1 ? ` ${tapCount}` : ''}
                    </button>
                    {[1, 5].map((delta) => (
                      <button
                        key={delta}
                        type="button"
                        onClick={() => setBpm(state.bpm + delta)}
                        className="py-2 rounded-lg bg-[#0E1118] border border-[#232A38] font-mono text-xs font-semibold text-slate-200 hover:border-amber-400/60 hover:text-amber-300 transition-colors tabular-nums"
                      >
                        +{delta}
                      </button>
                    ))}
                  </div>

                  {/* Primary START / STOP */}
                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    className={`w-full mt-1 py-3.5 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.99] ${
                      isPlaying
                        ? 'bg-rose-500 text-white hover:bg-rose-400'
                        : 'bg-amber-500 text-[#0B0D12] hover:bg-amber-400'
                    }`}
                  >
                    {isPlaying ? (
                      <>
                        <Square className="w-4 h-4 fill-current" />
                        STOP（Space）
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4 fill-current" />
                        START（Space）
                      </>
                    )}
                  </button>
                </div>

                {/* Count-In controls */}
                <div className="pt-4 border-t border-[#232A38] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-200">予備拍（COUNT-IN）</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={state.countIn.enabled}
                      onClick={() =>
                        setState((prev) => ({
                          ...prev,
                          countIn: { ...prev.countIn, enabled: !prev.countIn.enabled },
                        }))
                      }
                      className={`px-3 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                        state.countIn.enabled
                          ? 'bg-amber-500/20 text-amber-300 border-amber-400/60'
                          : 'bg-[#0E1118] text-slate-500 border-[#232A38] hover:text-slate-300'
                      }`}
                    >
                      {state.countIn.enabled ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    {COUNT_IN_PRESETS.map((preset) => {
                      const active = currentCountInPresetKey === preset.key;
                      return (
                        <button
                          key={preset.key}
                          type="button"
                          onClick={() =>
                            setState((prev) => ({
                              ...prev,
                              countIn: { ...prev.countIn, mode: preset.mode, value: preset.value },
                            }))
                          }
                          className={`py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-[#1E2534] text-amber-300 border-amber-400/60'
                              : 'bg-[#0E1118] text-slate-400 border-[#232A38] hover:text-slate-200'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Sound Voice & Master Volume */}
                <div className="pt-4 border-t border-[#232A38] space-y-4">
                  <div className="space-y-1.5">
                    <label htmlFor="sound-select" className="text-xs font-semibold text-slate-200">
                      音色
                    </label>
                    <select
                      id="sound-select"
                      value={state.soundType}
                      onChange={(e) =>
                        setState((prev) => ({ ...prev, soundType: e.target.value as SoundType }))
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#0E1118] border border-[#2A3346] text-sm text-white focus:outline-none focus:border-amber-400"
                    >
                      {SOUND_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
                        {state.masterVolume > 0.005 ? (
                          <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                        ) : (
                          <VolumeX className="w-3.5 h-3.5 text-slate-500" />
                        )}
                        マスター音量
                      </span>
                      <span className="font-mono text-slate-300 tabular-nums">
                        {Math.round(state.masterVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={state.masterVolume}
                      onChange={(e) =>
                        setState((prev) => ({ ...prev, masterVolume: Number.parseFloat(e.target.value) }))
                      }
                      aria-label="マスター音量"
                      className="studio-slider w-full"
                    />
                  </div>
                </div>
              </section>

              {/* Right Column: Subdivision + 5ch Mixer + Compact Sequence Strip */}
              <div className="lg:col-span-8 flex flex-col gap-6">
                <section
                  aria-label="サブディビジョンと5チャンネル音価ミキサー"
                  className="bg-[#131720] border border-[#232A38] rounded-xl p-5 flex-1 flex flex-col justify-between gap-6"
                >
                  {/* Subdivision selector */}
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-sm font-semibold text-white">細分化（サブディビジョン）</h2>
                      <label className="inline-flex items-center gap-2 text-xs text-slate-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(state.countIn.followSubdivision)}
                          onChange={(e) =>
                            setState((prev) => ({
                              ...prev,
                              countIn: { ...prev.countIn, followSubdivision: e.target.checked },
                            }))
                          }
                          className="accent-amber-500 rounded"
                        />
                        予備拍にも細分化を適用
                      </label>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {SUBDIVISION_OPTIONS.map((opt) => {
                        const active = state.subdivisionMode === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => handleSelectSubdivision(opt.value)}
                            className={`px-3 py-2.5 rounded-lg border text-left transition-colors ${
                              active
                                ? 'bg-amber-500/15 border-amber-400/70 text-white'
                                : 'bg-[#0E1118] border-[#232A38] text-slate-300 hover:border-[#323C4F]'
                            }`}
                          >
                            <div className="text-sm font-semibold">{opt.label}</div>
                            <div className="text-[11px] font-mono text-slate-400 tabular-nums mt-0.5">
                              {opt.hint}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 5-Channel Mixer */}
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-sm font-semibold text-white">音価別ミキサー（5チャンネル）</h2>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {QUICK_VOLUME_PRESETS.map((qp) => (
                          <button
                            key={qp.id}
                            type="button"
                            onClick={() => {
                              setState((prev) => ({
                                ...prev,
                                subdivisionMode:
                                  qp.id === 'triplet'
                                    ? 'triplet'
                                    : qp.id === 'sixteenth'
                                    ? 'sixteenth'
                                    : qp.id === 'offbeat'
                                    ? 'eighth'
                                    : prev.subdivisionMode,
                                volumes: { ...qp.volumes },
                              }));
                            }}
                            className="px-2.5 py-1 text-xs font-medium rounded-md bg-[#0E1118] border border-[#232A38] text-slate-300 hover:text-amber-300 hover:border-amber-400/60 transition-colors whitespace-nowrap shrink-0"
                          >
                            {qp.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
                      {CHANNELS.map((ch) => (
                        <RotaryKnob
                          key={ch.key}
                          channel={ch}
                          value={state.volumes[ch.key]}
                          defaultValue={ch.key === 'downbeat' ? 1.0 : ch.key === 'beat' ? 0.8 : 0.5}
                          isHighlighted={isPlaying && !activeEvent?.isCountIn && activeEvent?.channel === ch.key}
                          onChange={(val) => handleChannelVolumeChange(ch.key, val)}
                        />
                      ))}
                    </div>
                  </div>
                </section>

                {/* Compact Measure Strip */}
                <section
                  aria-label="小節シーケンス概要"
                  className="bg-[#131720] border border-[#232A38] rounded-xl p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <h2 className="text-sm font-semibold text-white">小節シーケンス</h2>
                      <span className="text-xs text-slate-500 tabular-nums">
                        {state.measures.length}小節
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setState((prev) => ({
                            ...prev,
                            measures: [
                              ...prev.measures,
                              {
                                id: prev.measures.reduce((m, x) => Math.max(m, x.id), 0) + 1,
                                numerator: 7,
                                denominator: 8,
                                grouping: [2, 2, 3],
                                repeat: 1,
                                customMutes: {},
                              },
                            ],
                          }));
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono rounded-md bg-[#0E1118] border border-[#232A38] text-slate-300 hover:text-amber-300 hover:border-amber-400/60 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Plus className="w-3 h-3" />
                        7/8
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('sequence')}
                        className="text-xs font-medium text-amber-400 hover:text-amber-300 whitespace-nowrap shrink-0"
                      >
                        詳細を編集 →
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {state.measures.map((m, idx) => {
                      const isStart = state.startMeasureIndex === idx;
                      const isCurrent = activeMeasureIdxForDisplay === idx;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handlePlayFromMeasure(idx)}
                          className={`min-w-[106px] p-2.5 rounded-lg border text-left transition-colors shrink-0 ${
                            isCurrent
                              ? 'bg-amber-500/15 border-amber-400 text-white'
                              : isStart
                              ? 'bg-[#171C28] border-amber-500/50 text-slate-100'
                              : 'bg-[#0E1118] border-[#232A38] text-slate-300 hover:border-[#323C4F]'
                          }`}
                          title="クリックしてこの小節から再生"
                        >
                          <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 tabular-nums">
                            <span>#{idx + 1}</span>
                            {isStart && <span className="text-amber-400">START</span>}
                          </div>
                          <div className="mt-0.5 font-mono text-base font-bold tabular-nums">
                            {m.numerator}/{m.denominator}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                            {formatGrouping(m.grouping)} ×{m.repeat}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'sequence' && (
          <SequenceBuilder
            state={state}
            isPlaying={isPlaying}
            activeMeasureIndex={activeMeasureIdxForDisplay}
            onUpdateMeasures={handleUpdateMeasures}
            onDeleteMeasure={handleDeleteMeasure}
            onSetStartMeasure={(idx) =>
              setState((prev) => ({ ...prev, startMeasureIndex: idx }))
            }
            onPlayFromMeasure={handlePlayFromMeasure}
            onUpdateBarMute={(patch) => setState((prev) => ({ ...prev, ...patch }))}
          />
        )}

        {activeTab === 'presets' && (
          <PresetLibrary
            builtInPresets={BUILT_IN_PRESETS}
            userPresets={userPresets}
            activePresetId={activePreset?.id || null}
            deviceId={deviceId}
            isSyncing={isSyncing}
            isOffline={isOffline}
            pendingSyncCount={pendingSyncCount}
            onLoadPreset={handleLoadPreset}
            onEditMetadata={openEditMetadataModal}
            onSharePreset={(preset) =>
              setShareModalTarget({
                name: preset.name,
                cloudId: !isStaticOnlyMode() && preset.source !== 'builtin' && preset.source !== 'local' ? preset.id : null,
                state: preset.state,
              })
            }
            onRequestDelete={(targets) => setDeleteTargets(targets)}
            onSyncNow={() => void performSync(false)}
            onImportById={handleImportById}
            onExportJson={handleExportJson}
            onImportJson={handleImportJson}
            onResetLocalCache={handleResetLocalCache}
            onOpenSaveNew={openSaveNewModal}
          />
        )}
      </main>

      {/* Modals */}
      <SavePresetModal
        open={saveModalOpen}
        mode={saveModalMode}
        initialName={saveModalMode === 'edit' && editingPreset ? editingPreset.name : activePreset && activePreset.source !== 'builtin' ? `${activePreset.name} コピー` : ''}
        initialNote={saveModalMode === 'edit' && editingPreset ? editingPreset.note : ''}
        initialTags={saveModalMode === 'edit' && editingPreset ? editingPreset.tags : []}
        isSubmitting={isSavingPreset}
        onClose={() => setSaveModalOpen(false)}
        onSubmit={handleSubmitSaveModal}
      />

      <ShareModal
        open={shareModalTarget !== null}
        presetName={shareModalTarget?.name || ''}
        cloudId={shareModalTarget?.cloudId || null}
        cloudUrl={shareUrls.cloudUrl}
        hashUrl={shareUrls.hashUrl}
        onClose={() => setShareModalTarget(null)}
      />

      <ConfirmDeleteModal
        targets={deleteTargets}
        onCancel={() => setDeleteTargets([])}
        onConfirm={() => void handleConfirmDelete()}
      />

      {/* Toast with Undo */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2.5 rounded-xl bg-[#1A202C] border border-[#323C4F] text-sm text-white shadow-xl"
        >
          <span
            className={
              toast.tone === 'error'
                ? 'text-rose-300'
                : toast.tone === 'success'
                ? 'text-emerald-300'
                : 'text-slate-100'
            }
          >
            {toast.text}
          </span>
          {toast.undoAction && (
            <button
              type="button"
              onClick={() => {
                toast.undoAction?.();
                setToast(null);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md bg-amber-500 text-[#0B0D12] hover:bg-amber-400 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              元に戻す
            </button>
          )}
        </div>
      )}
    </div>
  );
}
