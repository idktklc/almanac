import { useEffect, useState, type FormEvent } from 'react';
import { Globe, Lock, Plus, X } from 'lucide-react';
import { CHECK_INTERVAL_OPTIONS, STARTER_SOURCES } from '../lib/constants';
import { LIMITS, normalizeWebsiteUrl } from '../lib/validation';
import type { CheckIntervalHours, EventSource, SourceAccessMode, SourceStatus } from '../types';

interface SourceModalProps {
  open: boolean;
  editingSource: EventSource | null;
  existingUrls: Set<string>;
  allCategories: string[];
  onClose: () => void;
  onCreate: (input: {
    url: string;
    name: string;
    notes: string;
    accessMode: SourceAccessMode;
    checkIntervalHours: CheckIntervalHours;
    defaultCategory: string;
    scanImmediately: boolean;
  }) => Promise<void>;
  onUpdate: (
    sourceId: string,
    input: {
      url: string;
      name: string;
      notes: string;
      accessMode: SourceAccessMode;
      checkIntervalHours: CheckIntervalHours;
      defaultCategory: string;
      status: SourceStatus;
    },
  ) => Promise<void>;
}

export function SourceModal({
  open,
  editingSource,
  existingUrls,
  allCategories,
  onClose,
  onCreate,
  onUpdate,
}: SourceModalProps) {
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [accessMode, setAccessMode] = useState<SourceAccessMode>('public');
  const [checkIntervalHours, setCheckIntervalHours] = useState<CheckIntervalHours>(24);
  const [defaultCategory, setDefaultCategory] = useState('');
  const [scanImmediately, setScanImmediately] = useState(true);
  const [status, setStatus] = useState<SourceStatus>('active');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingSource) {
      setUrl(editingSource.url);
      setName(editingSource.name);
      setNotes(editingSource.notes);
      setAccessMode(editingSource.accessMode === 'login-required' ? 'login-required' : 'public');
      setCheckIntervalHours(editingSource.checkIntervalHours);
      setDefaultCategory(editingSource.defaultCategory);
      setStatus(editingSource.status);
      setScanImmediately(false);
    } else {
      setUrl('');
      setName('');
      setNotes('');
      setAccessMode('public');
      setCheckIntervalHours(24);
      setDefaultCategory('');
      setStatus('active');
      setScanImmediately(true);
    }
    setError(null);
  }, [open, editingSource]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const parsedPreview = url.trim() ? normalizeWebsiteUrl(url) : null;
  const availableStarters = STARTER_SOURCES.filter(
    (s) => !existingUrls.has(s.url.replace(/\/+$/, '').toLowerCase()),
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const normalized = normalizeWebsiteUrl(url);
    if (!normalized.ok) {
      setError(normalized.error);
      return;
    }

    const cleanKey = normalized.url.replace(/\/+$/, '').toLowerCase();
    const editingKey = editingSource?.url.replace(/\/+$/, '').toLowerCase();
    if ((!editingSource || cleanKey !== editingKey) && existingUrls.has(cleanKey)) {
      setError('You are already monitoring this exact website link.');
      return;
    }

    const hasConnectedSession = Boolean(
      editingSource?.sessionStatus === 'connected' && editingSource?.encryptedSession,
    );

    setSubmitting(true);
    try {
      const resolvedName = name.trim() || normalized.suggestedName;
      if (editingSource) {
        await onUpdate(editingSource.id, {
          url: normalized.url,
          name: resolvedName,
          notes: notes.trim(),
          accessMode,
          checkIntervalHours:
            accessMode === 'login-required' && !hasConnectedSession ? 0 : checkIntervalHours,
          defaultCategory,
          status,
        });
      } else {
        await onCreate({
          url: normalized.url,
          name: resolvedName,
          notes: notes.trim(),
          accessMode,
          checkIntervalHours: accessMode === 'login-required' ? 0 : checkIntervalHours,
          defaultCategory,
          scanImmediately,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save website source.');
    } finally {
      setSubmitting(false);
    }
  };

  const editingHasConnectedSession = Boolean(
    editingSource?.sessionStatus === 'connected' && editingSource?.encryptedSession,
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="source-modal-title"
    >
      <div
        className="fixed inset-0 bg-[#1C1917]/30 backdrop-blur-[1px]"
        onClick={() => !submitting && onClose()}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-lg bg-white border border-[#E3DDD1] rounded-md overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-[#E3DDD1] flex items-center justify-between">
          <h2 id="source-modal-title" className="font-serif text-xl font-medium text-[#1C1917]">
            {editingSource ? 'Edit website source' : 'Add event website'}
          </h2>
          <button
            type="button"
            onClick={() => !submitting && onClose()}
            aria-label="Close modal"
            className="p-1.5 text-[#57534E] hover:text-[#1C1917] rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="overflow-y-auto px-6 py-5 space-y-4">
          <div>
            <label htmlFor="source-url-input" className="block text-xs font-medium text-[#57534E] mb-1.5">
              Website link
            </label>
            <input
              id="source-url-input"
              type="text"
              required
              autoFocus
              maxLength={LIMITS.url}
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                if (error) setError(null);
              }}
              placeholder="https://devpost.com/hackathons"
              className="w-full px-3.5 py-2 text-sm text-[#1C1917] bg-[#F8F6F1] border border-[#E3DDD1] rounded-md placeholder:text-[#78716C] focus:border-[#14532D] focus:bg-white transition-colors"
            />
            <p className="mt-1 text-[11.5px] text-[#78716C]">
              Paste a conference directory, calendar page, hackathon board, or RSS feed.
            </p>
          </div>

          {/* Access type selector: Public vs Behind Login */}
          <div>
            <span className="block text-xs font-medium text-[#57534E] mb-1.5">
              Website access
            </span>
            <div
              role="group"
              aria-label="Website access type"
              className="grid grid-cols-2 gap-2"
            >
              <button
                type="button"
                onClick={() => setAccessMode('public')}
                aria-pressed={accessMode === 'public'}
                className={`flex items-center gap-2 px-3 py-2 text-left text-xs rounded-md border transition-colors cursor-pointer ${
                  accessMode === 'public'
                    ? 'border-[#14532D] bg-[#ECF2EE] text-[#14532D] font-medium'
                    : 'border-[#E3DDD1] bg-[#F8F6F1] text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                <Globe className="w-3.5 h-3.5 shrink-0" />
                <span>Public website</span>
              </button>
              <button
                type="button"
                onClick={() => setAccessMode('login-required')}
                aria-pressed={accessMode === 'login-required'}
                className={`flex items-center gap-2 px-3 py-2 text-left text-xs rounded-md border transition-colors cursor-pointer ${
                  accessMode === 'login-required'
                    ? 'border-[#14532D] bg-[#ECF2EE] text-[#14532D] font-medium'
                    : 'border-[#E3DDD1] bg-[#F8F6F1] text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Requires login (Google, etc.)</span>
              </button>
            </div>
            {accessMode === 'login-required' && (
              <p className="mt-1.5 text-[11.5px] text-[#57534E] leading-relaxed">
                For login-gated sites like Cordy, connect your signed-in session once for automatic daily checks (no daily login needed), or sync manually anytime via 1-Click Clipper, Paste/HTML, or Screenshots.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="source-name-input" className="block text-xs font-medium text-[#57534E] mb-1.5">
                Display name (optional)
              </label>
              <input
                id="source-name-input"
                type="text"
                maxLength={LIMITS.sourceName}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={parsedPreview?.ok ? parsedPreview.suggestedName : 'e.g. Cordy Opportunities'}
                className="w-full px-3.5 py-2 text-sm text-[#1C1917] bg-[#F8F6F1] border border-[#E3DDD1] rounded-md placeholder:text-[#78716C] focus:border-[#14532D] focus:bg-white transition-colors"
              />
            </div>

            {accessMode === 'public' || editingHasConnectedSession ? (
              <div>
                <label htmlFor="source-interval-select" className="block text-xs font-medium text-[#57534E] mb-1.5">
                  Check schedule
                </label>
                <select
                  id="source-interval-select"
                  value={checkIntervalHours}
                  onChange={(e) => setCheckIntervalHours(Number(e.target.value) as CheckIntervalHours)}
                  className="w-full px-3 py-2 text-sm text-[#1C1917] bg-[#F8F6F1] border border-[#E3DDD1] rounded-md focus:border-[#14532D] focus:bg-white"
                >
                  {CHECK_INTERVAL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <span className="block text-xs font-medium text-[#57534E] mb-1.5">
                  Sync cadence
                </span>
                <div className="px-3 py-2 text-xs text-[#57534E] bg-[#F1EDE5] border border-[#E3DDD1] rounded-md">
                  Connect session next for daily auto-sync
                </div>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="source-category-select" className="block text-xs font-medium text-[#57534E] mb-1.5">
              Category hint (optional)
            </label>
            <select
              id="source-category-select"
              value={defaultCategory}
              onChange={(e) => setDefaultCategory(e.target.value)}
              className="w-full px-3 py-2 text-sm text-[#1C1917] bg-[#F8F6F1] border border-[#E3DDD1] rounded-md focus:border-[#14532D] focus:bg-white"
            >
              <option value="">Auto-detect per event (recommended)</option>
              {allCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="source-notes-input" className="block text-xs font-medium text-[#57534E] mb-1.5">
              Notes (optional)
            </label>
            <input
              id="source-notes-input"
              type="text"
              maxLength={LIMITS.notes}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Updated every Monday morning"
              className="w-full px-3.5 py-2 text-sm text-[#1C1917] bg-[#F8F6F1] border border-[#E3DDD1] rounded-md placeholder:text-[#78716C] focus:border-[#14532D] focus:bg-white transition-colors"
            />
          </div>

          {!editingSource && accessMode === 'public' && (
            <label className="flex items-center gap-2.5 text-sm text-[#1C1917] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={scanImmediately}
                onChange={(e) => setScanImmediately(e.target.checked)}
                className="w-4 h-4 accent-[#14532D] rounded"
              />
              <span>Scan with AI right away to pull current events</span>
            </label>
          )}

          {error && (
            <p
              role="alert"
              className="text-xs text-[#991B1B] bg-[#FBEFEF] border border-[#991B1B]/25 px-3 py-2 rounded-md"
            >
              {error}
            </p>
          )}

          {!editingSource && availableStarters.length > 0 && (
            <div className="pt-3 border-t border-[#E3DDD1]">
              <p className="text-xs text-[#78716C] mb-2">Or pick a public directory to try:</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {availableStarters.slice(0, 4).map((starter) => (
                  <button
                    key={starter.url}
                    type="button"
                    onClick={() => {
                      setUrl(starter.url);
                      setName(starter.name);
                      setDefaultCategory(starter.defaultCategory);
                      setError(null);
                    }}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs text-[#57534E] hover:text-[#1C1917] bg-[#F8F6F1] hover:bg-[#F1EDE5] border border-[#E3DDD1] rounded transition-colors cursor-pointer"
                  >
                    <span className="truncate font-medium">{starter.name}</span>
                    <Plus className="w-3 h-3 shrink-0 text-[#14532D]" />
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-[#E3DDD1] flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-[#57534E] hover:text-[#1C1917] rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
            >
              {submitting
                ? 'Saving…'
                : editingSource
                  ? 'Save changes'
                  : accessMode === 'login-required'
                    ? 'Add & sync logged-in page'
                    : scanImmediately
                      ? 'Add & scan'
                      : 'Add website'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
