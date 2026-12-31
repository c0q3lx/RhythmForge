import { useMemo, useRef, useState } from 'react';
import {
  Cloud,
  Download,
  Edit3,
  FolderOpen,
  RefreshCw,
  Search,
  Share2,
  Trash2,
  Upload,
} from 'lucide-react';
import type { PresetRecord } from '../types/rhythm';
import { formatRelativeDate } from '../utils/rhythmUtils';
import { isStaticOnlyMode } from '../services/storageService';

interface PresetLibraryProps {
  builtInPresets: PresetRecord[];
  userPresets: PresetRecord[];
  activePresetId: string | null;
  deviceId: string;
  isSyncing: boolean;
  isOffline: boolean;
  pendingSyncCount: number;
  onLoadPreset: (preset: PresetRecord) => void;
  onEditMetadata: (preset: PresetRecord) => void;
  onSharePreset: (preset: PresetRecord) => void;
  onRequestDelete: (presets: PresetRecord[]) => void;
  onSyncNow: () => void;
  onImportById: (id: string) => Promise<void>;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  onResetLocalCache: () => void;
  onOpenSaveNew: () => void;
}

export function PresetLibrary({
  builtInPresets,
  userPresets,
  activePresetId,
  deviceId,
  isSyncing,
  isOffline,
  pendingSyncCount,
  onLoadPreset,
  onEditMetadata,
  onSharePreset,
  onRequestDelete,
  onSyncNow,
  onImportById,
  onExportJson,
  onImportJson,
  onResetLocalCache,
  onOpenSaveNew,
}: PresetLibraryProps) {
  const staticOnly = isStaticOnlyMode();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [shareIdInput, setShareIdInput] = useState('');
  const [isLoadingShareId, setIsLoadingShareId] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const p of [...builtInPresets, ...userPresets]) {
      for (const t of p.tags) set.add(t);
    }
    return Array.from(set);
  }, [builtInPresets, userPresets]);

  const matchesFilter = (p: PresetRecord) => {
    if (selectedTag !== 'all' && !p.tags.includes(selectedTag)) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.note.toLowerCase().includes(q) ||
      p.tags.some((t) => t.toLowerCase().includes(q)) ||
      p.id.toLowerCase().includes(q)
    );
  };

  const filteredBuiltIn = useMemo(() => builtInPresets.filter(matchesFilter), [builtInPresets, searchQuery, selectedTag]);
  const filteredUser = useMemo(() => userPresets.filter(matchesFilter), [userPresets, searchQuery, selectedTag]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkDelete = () => {
    const targets = userPresets.filter((p) => selectedIds.has(p.id) && p.deviceId === deviceId);
    if (targets.length === 0) return;
    onRequestDelete(targets);
    setSelectedIds(new Set());
  };

  const handleFetchShareId = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = shareIdInput.trim();
    if (!cleaned) return;
    setIsLoadingShareId(true);
    try {
      await onImportById(cleaned);
      setShareIdInput('');
    } finally {
      setIsLoadingShareId(false);
    }
  };

  const ownedSelectedCount = userPresets.filter((p) => selectedIds.has(p.id) && p.deviceId === deviceId).length;

  return (
    <div className="space-y-8">
      {/* Cloud sync & Share ID toolbar */}
      <div className="bg-[#131720] border border-[#232A38] rounded-xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-white">
              {staticOnly ? 'プリセット管理（ローカル保存）' : 'プリセット管理 & クラウド同期'}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400">
              <span>ログイン不要</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-300 tabular-nums">
                端末ID {deviceId.slice(0, 8)}
              </span>
              <span aria-hidden="true">·</span>
              <span className={staticOnly ? 'text-sky-400' : isOffline ? 'text-amber-400' : 'text-emerald-400'}>
                {staticOnly
                  ? 'ブラウザ保存 + URL共有 (#set=)'
                  : isOffline
                  ? 'オフライン（キャッシュ利用中）'
                  : 'クラウド接続中'}
              </span>
              {!staticOnly && pendingSyncCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-300 tabular-nums">同期待ち {pendingSyncCount} 件</span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!staticOnly && (
              <button
                type="button"
                onClick={onSyncNow}
                disabled={isSyncing}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#0E1118] border border-[#2A3346] text-slate-200 hover:border-amber-400/60 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                今すぐ同期
              </button>
            )}
            <button
              type="button"
              onClick={onExportJson}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#0E1118] border border-[#2A3346] text-slate-200 hover:border-[#3A455C] transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              JSON書き出し
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#0E1118] border border-[#2A3346] text-slate-200 hover:border-[#3A455C] transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              JSON読み込み
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onImportJson(file);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {/* Search, Share ID input, and Tag filters */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-4 border-t border-[#232A38]">
          <div className={staticOnly ? 'lg:col-span-12 relative' : 'lg:col-span-6 relative'}>
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="プリセット名・メモ・タグ・IDで検索"
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#0E1118] border border-[#2A3346] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          {!staticOnly && (
            <form onSubmit={handleFetchShareId} className="lg:col-span-6 flex items-center gap-2">
              <input
                type="text"
                value={shareIdInput}
                onChange={(e) => setShareIdInput(e.target.value)}
                placeholder="他端末の共有IDを入力して復元"
                className="flex-1 px-3 py-2 rounded-lg bg-[#0E1118] border border-[#2A3346] text-sm font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
              />
              <button
                type="submit"
                disabled={isLoadingShareId || !shareIdInput.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-amber-500 text-[#0B0D12] hover:bg-amber-400 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
              >
                <Cloud className="w-3.5 h-3.5" />
                復元
              </button>
            </form>
          )}
        </div>

        {/* Interactive tag filter buttons */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedTag('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              selectedTag === 'all'
                ? 'bg-slate-200 text-[#0B0D12]'
                : 'bg-[#0E1118] text-slate-400 hover:text-slate-200'
            }`}
          >
            すべて
          </button>
          {allTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setSelectedTag(tag)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                selectedTag === tag
                  ? 'bg-slate-200 text-[#0B0D12]'
                  : 'bg-[#0E1118] text-slate-400 hover:text-slate-200'
              }`}
            >
              {tag}
            </button>
          ))}
        </div>
      </div>

      {/* User Saved Presets */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-200 tabular-nums">
            クラウド / 保存済みプリセット ({filteredUser.length})
          </h3>
          <div className="flex items-center gap-2">
            {ownedSelectedCount > 0 && (
              <button
                type="button"
                onClick={handleBulkDelete}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 hover:bg-rose-500/25 transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                選択した {ownedSelectedCount} 件を削除
              </button>
            )}
            <button
              type="button"
              onClick={onResetLocalCache}
              className="px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              キャッシュを初期化
            </button>
          </div>
        </div>

        {filteredUser.length === 0 ? (
          <div className="bg-[#131720] border border-[#232A38] rounded-xl p-8 text-center">
            <p className="text-sm text-slate-300">保存済みのプリセットはまだありません。</p>
            <p className="text-xs text-slate-500 mt-1">
              現在の設定をクラウドへ保存すると、共有IDで別端末へそのまま引き継げます。
            </p>
            <button
              type="button"
              onClick={onOpenSaveNew}
              className="mt-4 px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-[#0B0D12] hover:bg-amber-400 transition-colors whitespace-nowrap"
            >
              現在の設定を保存
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredUser.map((preset) => {
              const isActive = activePresetId === preset.id;
              const isOwner = preset.deviceId === deviceId;
              const checked = selectedIds.has(preset.id);
              const firstMeasure = preset.state.measures[0];

              return (
                <div
                  key={preset.id}
                  className={`bg-[#131720] border rounded-xl p-4 flex flex-col justify-between gap-4 transition-colors ${
                    isActive
                      ? 'border-amber-400/70'
                      : 'border-[#232A38] hover:border-[#323C4F]'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        {isOwner && (
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelect(preset.id)}
                            aria-label={`${preset.name} を選択`}
                            className="mt-1 accent-amber-500 rounded cursor-pointer"
                          />
                        )}
                        <div className="min-w-0">
                          <h4 className="text-sm font-semibold text-white truncate">
                            {preset.name}
                          </h4>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-slate-400 tabular-nums">
                            <span>{preset.state.bpm} BPM</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {firstMeasure ? `${firstMeasure.numerator}/${firstMeasure.denominator}` : '4/4'}
                              {preset.state.measures.length > 1 ? ` 他${preset.state.measures.length - 1}小節` : ''}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>ID: {preset.id.slice(0, 8)}</span>
                          </div>
                        </div>
                      </div>
                      {preset.isPendingSync ? (
                        <span className="text-[11px] text-amber-400 whitespace-nowrap shrink-0">同期待ち</span>
                      ) : !isOwner ? (
                        <span className="text-[11px] text-sky-400 whitespace-nowrap shrink-0">共有</span>
                      ) : null}
                    </div>

                    {preset.note && (
                      <p className="text-xs text-slate-400 line-clamp-2">{preset.note}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                      {preset.tags.length > 0 && <span>{preset.tags.join(' · ')}</span>}
                      {preset.tags.length > 0 && <span aria-hidden="true">·</span>}
                      <span className="font-mono tabular-nums">{formatRelativeDate(preset.updatedAt)}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#232A38]">
                    <button
                      type="button"
                      onClick={() => onLoadPreset(preset)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-[#0E1118] text-slate-200 border border-[#2A3346] hover:border-amber-400/60'
                      }`}
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      {isActive ? '読み込み中' : '開く'}
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onSharePreset(preset)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#1E2534] transition-colors"
                        title="共有リンク・IDを表示"
                      >
                        <Share2 className="w-4 h-4" />
                      </button>
                      {isOwner && (
                        <>
                          <button
                            type="button"
                            onClick={() => onEditMetadata(preset)}
                            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#1E2534] transition-colors"
                            title="名前・メモ・タグを編集"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRequestDelete([preset])}
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                            title="削除"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Built-in Presets (6 read-only) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-200 tabular-nums">
            内蔵プリセット（読み取り専用） ({filteredBuiltIn.length})
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredBuiltIn.map((preset) => {
            const isActive = activePresetId === preset.id;
            const firstMeasure = preset.state.measures[0];

            return (
              <div
                key={preset.id}
                className={`bg-[#131720] border rounded-xl p-4 flex flex-col justify-between gap-4 transition-colors ${
                  isActive
                    ? 'border-amber-400/70'
                    : 'border-[#232A38] hover:border-[#323C4F]'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-white truncate">{preset.name}</h4>
                    <span className="font-mono text-xs text-amber-300 tabular-nums shrink-0">
                      {preset.state.bpm} BPM
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {firstMeasure ? `${firstMeasure.numerator}/${firstMeasure.denominator}` : '4/4'}
                    {preset.state.measures.length > 1 ? ` · 全${preset.state.measures.length}小節` : ''}
                    {preset.tags.length > 0 ? ` · ${preset.tags.join(' / ')}` : ''}
                  </div>
                  <p className="text-xs text-slate-400 line-clamp-2 pt-1">{preset.note}</p>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[#232A38]">
                  <button
                    type="button"
                    onClick={() => onLoadPreset(preset)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-[#0E1118] text-slate-200 border border-[#2A3346] hover:border-amber-400/60'
                    }`}
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    {isActive ? '読み込み中' : '読み込む'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSharePreset(preset)}
                    className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#1E2534] transition-colors"
                    title="共有URLを作成"
                  >
                    <Share2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
