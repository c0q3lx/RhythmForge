import type { PresetRecord, RhythmState, SyncQueueItem } from '../types/rhythm';
import { normalizeState } from '../utils/rhythmUtils';

const STORAGE_KEYS = {
  deviceId: 'rhythmforge_device_id_v1',
  presets: 'rhythmforge_presets_cache_v1',
  syncQueue: 'rhythmforge_sync_queue_v1',
  lastSync: 'rhythmforge_last_sync_v1',
  workingState: 'rhythmforge_working_state_v1',
};

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export function isStaticOnlyMode(): boolean {
  if (API_BASE_URL) return false;
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return host.endsWith('.github.io');
}

function buildApiUrl(path: string): string {
  return API_BASE_URL ? `${API_BASE_URL}${path}` : path;
}

function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(STORAGE_KEYS.deviceId);
    if (existing && /^[a-zA-Z0-9_-]{4,80}$/.test(existing)) {
      return existing;
    }
    const created = generateUUID();
    localStorage.setItem(STORAGE_KEYS.deviceId, created);
    return created;
  } catch {
    return generateUUID();
  }
}

export function loadWorkingState(): RhythmState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.workingState);
    if (!raw) return null;
    return normalizeState(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveWorkingState(state: RhythmState): void {
  try {
    localStorage.setItem(STORAGE_KEYS.workingState, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCachedPresets(): PresetRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.presets);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((p) => p && typeof p.id === 'string' && !p.deletedAt);
  } catch {
    return [];
  }
}

export function saveCachedPresets(presets: PresetRecord[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.presets, JSON.stringify(presets));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearLocalCache(): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.presets);
    localStorage.removeItem(STORAGE_KEYS.syncQueue);
    localStorage.removeItem(STORAGE_KEYS.lastSync);
  } catch {
    // Ignore
  }
}

export function loadSyncQueue(): SyncQueueItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.syncQueue);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveSyncQueue(queue: SyncQueueItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.syncQueue, JSON.stringify(queue));
  } catch {
    // Ignore
  }
}

export function enqueueSyncOp(item: Omit<SyncQueueItem, 'opId' | 'createdAt'>): void {
  const queue = loadSyncQueue();
  // Compact duplicate ops for the same presetId where sensible
  const filtered = queue.filter((existing) => {
    if (existing.presetId !== item.presetId) return true;
    if (item.type === 'delete') return false;
    if (item.type === 'update' && existing.type === 'update') return false;
    return true;
  });
  filtered.push({
    ...item,
    opId: generateUUID(),
    createdAt: new Date().toISOString(),
  });
  saveSyncQueue(filtered);
}

export function getLastSyncTime(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEYS.lastSync);
  } catch {
    return null;
  }
}

function setLastSyncTime(iso: string): void {
  try {
    localStorage.setItem(STORAGE_KEYS.lastSync, iso);
  } catch {
    // Ignore
  }
}

// REST API Helpers
export async function apiFetchPresets(deviceId: string, updatedSince?: string | null): Promise<{
  presets: PresetRecord[];
  serverTime: string;
}> {
  const params = new URLSearchParams({ deviceId });
  if (updatedSince) {
    params.set('updated_since', updatedSince);
  }
  const res = await fetch(buildApiUrl(`/api/presets?${params.toString()}`));
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'クラウド同期に失敗しました。' }));
    throw new Error(err.error || 'クラウド同期に失敗しました。');
  }
  return res.json();
}

export async function apiFetchPresetById(id: string): Promise<PresetRecord> {
  if (isStaticOnlyMode()) {
    throw new Error('静的ホスティング（GitHub Pages）モードでは共有ID復元は外部API設定時のみ利用できます。URLハッシュ（#set=）共有をご利用ください。');
  }
  const res = await fetch(buildApiUrl(`/api/presets/${encodeURIComponent(id)}`));
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'プリセットの取得に失敗しました。' }));
    throw new Error(err.error || 'プリセットが見つかりません。');
  }
  const data = await res.json();
  return {
    ...data.preset,
    state: normalizeState(data.preset.state),
    source: 'cloud',
  };
}

export async function apiCreatePreset(preset: {
  id?: string;
  deviceId: string;
  name: string;
  note: string;
  tags: string[];
  state: RhythmState;
}): Promise<PresetRecord> {
  const res = await fetch(buildApiUrl('/api/presets'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(preset),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: '保存に失敗しました。' }));
    throw new Error(err.error || '保存に失敗しました。');
  }
  const data = await res.json();
  return {
    ...data.preset,
    state: normalizeState(data.preset.state),
    source: 'cloud',
    isPendingSync: false,
  };
}

export async function apiUpdatePreset(
  id: string,
  payload: { deviceId: string; name?: string; note?: string; tags?: string[]; state?: RhythmState }
): Promise<PresetRecord> {
  const res = await fetch(buildApiUrl(`/api/presets/${encodeURIComponent(id)}`), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: '更新に失敗しました。' }));
    throw new Error(err.error || '更新に失敗しました。');
  }
  const data = await res.json();
  return {
    ...data.preset,
    state: normalizeState(data.preset.state),
    source: 'cloud',
    isPendingSync: false,
  };
}

export async function apiDeletePreset(id: string, deviceId: string): Promise<void> {
  const res = await fetch(buildApiUrl(`/api/presets/${encodeURIComponent(id)}?deviceId=${encodeURIComponent(deviceId)}`), {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceId }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: '削除に失敗しました。' }));
    throw new Error(err.error || '削除に失敗しました。');
  }
}

export async function flushSyncQueue(deviceId: string): Promise<{ processed: number; remaining: number }> {
  if (isStaticOnlyMode()) return { processed: 0, remaining: 0 };
  const queue = loadSyncQueue();
  if (queue.length === 0) return { processed: 0, remaining: 0 };

  const remaining: SyncQueueItem[] = [];
  let processed = 0;

  for (const item of queue) {
    try {
      if (item.type === 'create' && item.payload) {
        await apiCreatePreset({
          id: item.presetId,
          deviceId,
          name: item.payload.name,
          note: item.payload.note,
          tags: item.payload.tags,
          state: item.payload.state,
        });
        processed++;
      } else if (item.type === 'update' && item.payload) {
        await apiUpdatePreset(item.presetId, {
          deviceId,
          name: item.payload.name,
          note: item.payload.note,
          tags: item.payload.tags,
          state: item.payload.state,
        });
        processed++;
      } else if (item.type === 'delete') {
        await apiDeletePreset(item.presetId, deviceId);
        processed++;
      }
    } catch {
      remaining.push(item);
    }
  }

  saveSyncQueue(remaining);
  return { processed, remaining: remaining.length };
}

export async function syncWithCloud(deviceId: string): Promise<{
  presets: PresetRecord[];
  pendingCount: number;
  offline: boolean;
  staticOnly?: boolean;
}> {
  const cached = loadCachedPresets();
  if (isStaticOnlyMode()) {
    return { presets: cached, pendingCount: 0, offline: false, staticOnly: true };
  }
  try {
    await flushSyncQueue(deviceId);
    const pendingIds = new Set(loadSyncQueue().map((q) => q.presetId));

    const lastSync = getLastSyncTime();
    const { presets: remoteDelta, serverTime } = await apiFetchPresets(deviceId, lastSync);

    const mergedMap = new Map<string, PresetRecord>();
    for (const item of cached) {
      mergedMap.set(item.id, item);
    }

    for (const remote of remoteDelta) {
      if (remote.deletedAt !== null) {
        mergedMap.delete(remote.id);
        continue;
      }
      const existing = mergedMap.get(remote.id);
      if (!existing || Date.parse(remote.updatedAt) >= Date.parse(existing.updatedAt)) {
        mergedMap.set(remote.id, {
          ...remote,
          state: normalizeState(remote.state),
          source: 'cloud',
          isPendingSync: pendingIds.has(remote.id),
        });
      }
    }

    const merged = Array.from(mergedMap.values())
      .filter((p) => p.deletedAt === null)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

    saveCachedPresets(merged);
    setLastSyncTime(serverTime);
    return { presets: merged, pendingCount: pendingIds.size, offline: false, staticOnly: false };
  } catch {
    return { presets: cached, pendingCount: loadSyncQueue().length, offline: true, staticOnly: false };
  }
}
