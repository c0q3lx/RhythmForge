import { useEffect, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import type { PresetRecord } from '../types/rhythm';

interface SavePresetModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialName: string;
  initialNote: string;
  initialTags: string[];
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (data: { name: string; note: string; tags: string[] }) => void;
}

export function SavePresetModal({
  open,
  mode,
  initialName,
  initialNote,
  initialTags,
  isSubmitting,
  onClose,
  onSubmit,
}: SavePresetModalProps) {
  const [name, setName] = useState(initialName);
  const [note, setNote] = useState(initialNote);
  const [tagsText, setTagsText] = useState(initialTags.join(', '));

  useEffect(() => {
    if (open) {
      setName(initialName);
      setNote(initialNote);
      setTagsText(initialTags.join(', '));
    }
  }, [open, initialName, initialNote, initialTags]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = name.trim();
    if (!cleanedName) return;
    const tags = tagsText
      .split(/[,、\s]+/)
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 10);
    onSubmit({ name: cleanedName, note: note.trim(), tags });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md bg-[#131720] border border-[#2A3346] rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-white">
            {mode === 'create' ? 'クラウドへ新規保存' : 'プリセット情報の編集'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#1E2534]"
            aria-label="閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">プリセット名</label>
            <input
              type="text"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例: プログレ変拍子練習"
              className="w-full px-3 py-2 rounded-lg bg-[#0E1118] border border-[#2A3346] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">メモ（任意）</label>
            <textarea
              rows={3}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="例: 7/8の3拍目アクセントを意識して練習"
              className="w-full px-3 py-2 rounded-lg bg-[#0E1118] border border-[#2A3346] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400 resize-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">タグ（カンマ区切り・任意）</label>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="例: 変拍子, バンド, ライブ"
              className="w-full px-3 py-2 rounded-lg bg-[#0E1118] border border-[#2A3346] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg text-slate-300 hover:bg-[#1E2534] transition-colors"
            >
              キャンセル
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !name.trim()}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-[#0B0D12] hover:bg-amber-400 disabled:opacity-40 transition-colors"
            >
              {isSubmitting ? '保存中...' : mode === 'create' ? '保存する' : '更新する'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ShareModalProps {
  open: boolean;
  presetName: string;
  cloudId: string | null;
  cloudUrl: string | null;
  hashUrl: string;
  onClose: () => void;
}

export function ShareModal({
  open,
  presetName,
  cloudId,
  cloudUrl,
  hashUrl,
  onClose,
}: ShareModalProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  if (!open) return null;

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-lg bg-[#131720] border border-[#2A3346] rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-white">共有リンク & 保存ID</h3>
            <p className="text-xs text-slate-400 mt-0.5 truncate max-w-sm">{presetName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#1E2534]"
            aria-label="閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4">
          {cloudId && cloudUrl && (
            <>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">共有ID（他端末で復元）</label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={cloudId}
                    className="flex-1 px-3 py-2 rounded-lg bg-[#0E1118] border border-[#2A3346] font-mono text-sm text-amber-300"
                  />
                  <button
                    type="button"
                    onClick={() => copyText('id', cloudId)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#1E2534] text-slate-200 hover:bg-[#2A3346] whitespace-nowrap shrink-0"
                  >
                    {copiedKey === 'id' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === 'id' ? 'コピー済' : 'コピー'}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">クラウド共有URL（?id=）</label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={cloudUrl}
                    className="flex-1 px-3 py-2 rounded-lg bg-[#0E1118] border border-[#2A3346] font-mono text-xs text-slate-200"
                  />
                  <button
                    type="button"
                    onClick={() => copyText('cloud', cloudUrl)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-amber-500 text-[#0B0D12] hover:bg-amber-400 whitespace-nowrap shrink-0"
                  >
                    {copiedKey === 'cloud' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === 'cloud' ? 'コピー済' : 'コピー'}
                  </button>
                </div>
              </div>
            </>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">
              URLハッシュ共有（サーバー不要・#set=）
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={hashUrl}
                className="flex-1 px-3 py-2 rounded-lg bg-[#0E1118] border border-[#2A3346] font-mono text-xs text-slate-300"
              />
              <button
                type="button"
                onClick={() => copyText('hash', hashUrl)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#1E2534] text-slate-200 hover:bg-[#2A3346] whitespace-nowrap shrink-0"
              >
                {copiedKey === 'hash' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'hash' ? 'コピー済' : 'コピー'}
              </button>
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg text-slate-300 hover:bg-[#1E2534]"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}

interface ConfirmDeleteModalProps {
  targets: PresetRecord[];
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDeleteModal({ targets, onCancel, onConfirm }: ConfirmDeleteModalProps) {
  if (targets.length === 0) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-sm bg-[#131720] border border-[#2A3346] rounded-xl p-6 space-y-4">
        <h3 className="text-base font-semibold text-white">プリセットの削除</h3>
        <p className="text-sm text-slate-300 leading-relaxed">
          {targets.length === 1
            ? `「${targets[0].name}」を削除しますか？クラウド上のデータも論理削除されます。`
            : `選択した ${targets.length} 件のプリセットを削除しますか？`}
        </p>
        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs font-medium rounded-lg text-slate-300 hover:bg-[#1E2534]"
          >
            キャンセル
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-rose-500 text-white hover:bg-rose-400"
          >
            削除する
          </button>
        </div>
      </div>
    </div>
  );
}
