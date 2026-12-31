import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = process.cwd();
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const DATA_FILE = path.resolve(DATA_DIR, 'presets.json');
const DIST_DIR = path.resolve(ROOT_DIR, 'dist');

// Ensure data file stays strictly inside DATA_DIR
if (!DATA_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid storage path configuration.');
}

const VALID_SOUND_TYPES = new Set(['click', 'woodblock', 'beep', 'drum']);
const VALID_SUBDIVISIONS = new Set(['quarter', 'eighth', 'sixteenth', 'triplet']);
const VALID_DENOMINATORS = new Set([2, 4, 8, 16]);
const VALID_COUNT_IN_MODES = new Set(['bars', 'beats']);
const UUID_OR_ID_PATTERN = /^[a-zA-Z0-9_-]{4,80}$/;

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, '[]', 'utf8');
  }
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function sanitizeNumber(value: unknown, fallback: number, min: number, max: number, integer = false): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  const clamped = clamp(num, min, max);
  return integer ? Math.round(clamped) : clamped;
}

function sanitizeString(value: unknown, fallback: string, maxLen: number): string {
  if (typeof value !== 'string') return fallback;
  return value.trim().slice(0, maxLen);
}

function sanitizeGrouping(raw: unknown, numerator: number): number[] {
  if (Array.isArray(raw)) {
    const cleaned = raw
      .map((n) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : 0))
      .filter((n) => n >= 1 && n <= 32);
    const sum = cleaned.reduce((acc, n) => acc + n, 0);
    if (cleaned.length > 0 && sum === numerator) {
      return cleaned;
    }
  }
  if (numerator === 5) return [3, 2];
  if (numerator === 7) return [2, 2, 3];
  if (numerator === 9) return [3, 3, 3];
  return Array.from({ length: numerator }, () => 1);
}

function sanitizeMeasure(raw: unknown, index: number) {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const numerator = sanitizeNumber(obj.numerator, 4, 1, 32, true);
  const rawDenom = typeof obj.denominator === 'number' ? obj.denominator : 4;
  const denominator = VALID_DENOMINATORS.has(rawDenom) ? rawDenom : 4;
  const grouping = sanitizeGrouping(obj.grouping, numerator);
  const repeat = sanitizeNumber(obj.repeat, 1, 1, 32, true);
  const id = sanitizeNumber(obj.id, index + 1, 1, 999999999, true);

  const customMutes: Record<string, boolean> = {};
  if (obj.customMutes && typeof obj.customMutes === 'object' && !Array.isArray(obj.customMutes)) {
    const entries = Object.entries(obj.customMutes as Record<string, unknown>).slice(0, 256);
    for (const [k, v] of entries) {
      if (/^\d{1,3}$/.test(k) && v === true) {
        customMutes[k] = true;
      }
    }
  }

  return {
    id,
    numerator,
    denominator,
    grouping,
    repeat,
    customMutes,
  };
}

function sanitizeState(raw: unknown) {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawCountIn = obj.countIn && typeof obj.countIn === 'object' ? (obj.countIn as Record<string, unknown>) : {};
  const rawVolumes = obj.volumes && typeof obj.volumes === 'object' ? (obj.volumes as Record<string, unknown>) : {};

  const soundType = typeof obj.soundType === 'string' && VALID_SOUND_TYPES.has(obj.soundType) ? obj.soundType : 'click';
  const subdivisionMode =
    typeof obj.subdivisionMode === 'string' && VALID_SUBDIVISIONS.has(obj.subdivisionMode)
      ? obj.subdivisionMode
      : 'eighth';

  const countInMode =
    typeof rawCountIn.mode === 'string' && VALID_COUNT_IN_MODES.has(rawCountIn.mode) ? rawCountIn.mode : 'bars';
  const countInValue = sanitizeNumber(rawCountIn.value, 1, 1, 16, true);

  const rawMeasures = Array.isArray(obj.measures) ? obj.measures.slice(0, 64) : [];
  const measures = rawMeasures.length > 0 ? rawMeasures.map((m, i) => sanitizeMeasure(m, i)) : [sanitizeMeasure({}, 0)];
  const startMeasureIndex = sanitizeNumber(obj.startMeasureIndex, 0, 0, measures.length - 1, true);

  return {
    bpm: sanitizeNumber(obj.bpm, 120, 30, 300, true),
    masterVolume: sanitizeNumber(obj.masterVolume, 0.85, 0, 1),
    soundType,
    subdivisionMode,
    countIn: {
      enabled: rawCountIn.enabled === true,
      mode: countInMode,
      value: countInValue,
      soundPitch: sanitizeNumber(rawCountIn.soundPitch, 1760, 440, 3520, true),
      followSubdivision: rawCountIn.followSubdivision === true,
    },
    volumes: {
      downbeat: sanitizeNumber(rawVolumes.downbeat, 1.0, 0, 1),
      beat: sanitizeNumber(rawVolumes.beat, 0.8, 0, 1),
      eighth: sanitizeNumber(rawVolumes.eighth, 0.45, 0, 1),
      sixteenth: sanitizeNumber(rawVolumes.sixteenth, 0.0, 0, 1),
      triplet: sanitizeNumber(rawVolumes.triplet, 0.0, 0, 1),
    },
    measures,
    startMeasureIndex,
    barMuteEnabled: obj.barMuteEnabled === true,
    barMutePlayBars: sanitizeNumber(obj.barMutePlayBars, 3, 1, 32, true),
    barMuteSilentBars: sanitizeNumber(obj.barMuteSilentBars, 1, 1, 32, true),
  };
}

function sanitizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const tag = item.trim().slice(0, 24);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
    if (out.length >= 10) break;
  }
  return out;
}

type PresetRecord = {
  id: string;
  deviceId: string;
  name: string;
  note: string;
  tags: string[];
  state: ReturnType<typeof sanitizeState>;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
};

let cache: PresetRecord[] | null = null;

function readPresets(): PresetRecord[] {
  if (cache !== null) return cache;
  ensureStore();
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    cache = Array.isArray(parsed) ? parsed : [];
  } catch {
    cache = [];
  }
  return cache;
}

function writePresets(records: PresetRecord[]) {
  ensureStore();
  cache = records;
  const tmpFile = path.resolve(DATA_DIR, `.presets.${process.pid}.${Date.now()}.tmp`);
  if (!tmpFile.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid temp file path.');
  }
  fs.writeFileSync(tmpFile, JSON.stringify(records, null, 2), 'utf8');
  fs.renameSync(tmpFile, DATA_FILE);
}

function isValidId(id: string): boolean {
  return UUID_OR_ID_PATTERN.test(id);
}

function makeShortShareId(): string {
  // Clean 10-char URL-safe unique ID easy to share across devices
  return crypto.randomBytes(6).toString('base64url').slice(0, 8);
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  // Basic security headers appropriate for iframe preview
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // GET /api/presets?deviceId=...&updated_since=...
  app.get('/api/presets', (req, res) => {
    const deviceId = typeof req.query.deviceId === 'string' ? req.query.deviceId.trim() : '';
    const updatedSinceRaw = typeof req.query.updated_since === 'string' ? req.query.updated_since.trim() : '';

    if (!isValidId(deviceId)) {
      res.status(400).json({ error: '有効な deviceId が必要です。' });
      return;
    }

    let sinceMs = 0;
    if (updatedSinceRaw) {
      const parsed = Date.parse(updatedSinceRaw);
      if (Number.isFinite(parsed)) {
        sinceMs = parsed;
      }
    }

    const all = readPresets();
    const matched = all.filter((p) => {
      if (p.deviceId !== deviceId) return false;
      if (sinceMs > 0) {
        const updatedMs = Date.parse(p.updatedAt);
        if (!Number.isFinite(updatedMs) || updatedMs <= sinceMs) return false;
      }
      // If incremental sync, include tombstones so client can remove deleted records;
      // otherwise return only active records.
      if (sinceMs === 0 && p.deletedAt !== null) return false;
      return true;
    });

    matched.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    res.json({ presets: matched, serverTime: new Date().toISOString() });
  });

  // GET /api/presets/:id
  app.get('/api/presets/:id', (req, res) => {
    const id = req.params.id.trim();
    if (!isValidId(id)) {
      res.status(400).json({ error: '無効なプリセットIDです。' });
      return;
    }

    const found = readPresets().find((p) => p.id === id && p.deletedAt === null);
    if (!found) {
      res.status(404).json({ error: '指定されたIDのプリセットが見つかりません。' });
      return;
    }

    res.json({ preset: found });
  });

  // POST /api/presets
  app.post('/api/presets', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const deviceId = sanitizeString(body.deviceId, '', 80);
    const name = sanitizeString(body.name, '', 80);

    if (!isValidId(deviceId)) {
      res.status(400).json({ error: '有効な deviceId が必要です。' });
      return;
    }
    if (!name) {
      res.status(400).json({ error: 'プリセット名を入力してください。' });
      return;
    }

    const all = readPresets();
    // Cap per-device storage reasonably to prevent abuse
    const activeForDevice = all.filter((p) => p.deviceId === deviceId && p.deletedAt === null);
    if (activeForDevice.length >= 200) {
      res.status(400).json({ error: 'この端末で保存できるクラウドプリセット上限（200件）に達しています。' });
      return;
    }

    let id = typeof body.id === 'string' && isValidId(body.id) ? body.id : makeShortShareId();
    // Avoid colliding with an existing record owned by another device
    if (all.some((p) => p.id === id)) {
      id = crypto.randomUUID();
    }

    const now = new Date().toISOString();
    const record: PresetRecord = {
      id,
      deviceId,
      name,
      note: sanitizeString(body.note, '', 500),
      tags: sanitizeTags(body.tags),
      state: sanitizeState(body.state),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };

    all.push(record);
    writePresets(all);
    res.status(201).json({ preset: record });
  });

  // PUT /api/presets/:id
  app.put('/api/presets/:id', (req, res) => {
    const id = req.params.id.trim();
    if (!isValidId(id)) {
      res.status(400).json({ error: '無効なプリセットIDです。' });
      return;
    }

    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const deviceId = sanitizeString(body.deviceId, '', 80);
    if (!isValidId(deviceId)) {
      res.status(400).json({ error: '有効な deviceId が必要です。' });
      return;
    }

    const all = readPresets();
    const idx = all.findIndex((p) => p.id === id && p.deletedAt === null);
    if (idx === -1) {
      res.status(404).json({ error: '更新対象のプリセットが見つかりません。' });
      return;
    }

    const existing = all[idx];
    if (existing.deviceId !== deviceId) {
      res.status(403).json({ error: '他の端末で作成されたプリセットは上書きできません。コピーして新規保存してください。' });
      return;
    }

    const nextName = body.name !== undefined ? sanitizeString(body.name, '', 80) : existing.name;
    if (!nextName) {
      res.status(400).json({ error: 'プリセット名を入力してください。' });
      return;
    }

    const updated: PresetRecord = {
      ...existing,
      name: nextName,
      note: body.note !== undefined ? sanitizeString(body.note, '', 500) : existing.note,
      tags: body.tags !== undefined ? sanitizeTags(body.tags) : existing.tags,
      state: body.state !== undefined ? sanitizeState(body.state) : existing.state,
      updatedAt: new Date().toISOString(),
    };

    all[idx] = updated;
    writePresets(all);
    res.json({ preset: updated });
  });

  // DELETE /api/presets/:id (soft delete with deletedAt)
  app.delete('/api/presets/:id', (req, res) => {
    const id = req.params.id.trim();
    if (!isValidId(id)) {
      res.status(400).json({ error: '無効なプリセットIDです。' });
      return;
    }

    const bodyDeviceId =
      req.body && typeof req.body === 'object' ? sanitizeString((req.body as Record<string, unknown>).deviceId, '', 80) : '';
    const queryDeviceId = typeof req.query.deviceId === 'string' ? req.query.deviceId.trim() : '';
    const headerDeviceId = typeof req.headers['x-device-id'] === 'string' ? req.headers['x-device-id'].trim() : '';
    const deviceId = bodyDeviceId || queryDeviceId || headerDeviceId;

    if (!isValidId(deviceId)) {
      res.status(400).json({ error: '有効な deviceId が必要です。' });
      return;
    }

    const all = readPresets();
    const idx = all.findIndex((p) => p.id === id);
    if (idx === -1) {
      res.status(404).json({ error: '削除対象のプリセットが見つかりません。' });
      return;
    }

    const existing = all[idx];
    if (existing.deviceId !== deviceId) {
      res.status(403).json({ error: '他の端末で作成されたプリセットは削除できません。' });
      return;
    }

    const now = new Date().toISOString();
    if (existing.deletedAt === null) {
      all[idx] = {
        ...existing,
        updatedAt: now,
        deletedAt: now,
      };
      writePresets(all);
    }

    res.json({ ok: true, id, deletedAt: all[idx].deletedAt });
  });

  // Unknown API route handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'APIエンドポイントが見つかりません。' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code.replace(
          'await wsTransport.connect(handlers);',
          'return;'
        ).replace(
          'await wsTransport.disconnect();',
          'return;'
        ).replace(
          'wsTransport.send(data);',
          'return;'
        );
        res.type('application/javascript').send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(DIST_DIR));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(DIST_DIR, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RhythmForge Pro server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
