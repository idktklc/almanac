import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Check,
  Eye,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { getCategoryCoverImage } from '../lib/constants';
import {
  formatLabel,
  formatShortDateTime,
  getDeadlineMeta,
  LIMITS,
  safeHref,
} from '../lib/validation';
import type { AggregatedEvent, ApplicationStatus } from '../types';

interface EventDetailDrawerProps {
  event: AggregatedEvent | null;
  allCategories: string[];
  onClose: () => void;
  onToggleSaved: (event: AggregatedEvent) => Promise<void>;
  onToggleSeen: (event: AggregatedEvent, seen: boolean) => Promise<void>;
  onChangeStatus: (event: AggregatedEvent, status: ApplicationStatus) => Promise<void>;
  onSaveNote: (event: AggregatedEvent, note: string) => Promise<void>;
  onChangeCategory: (event: AggregatedEvent, category: string) => Promise<void>;
  onDelete: (event: AggregatedEvent) => Promise<void>;
}

const STATUS_OPTIONS: Array<{ value: ApplicationStatus; label: string }> = [
  { value: 'none', label: 'Not started' },
  { value: 'interested', label: 'Interested' },
  { value: 'applied', label: 'Applied' },
  { value: 'archived', label: 'Passed' },
];

export function EventDetailDrawer({
  event,
  allCategories,
  onClose,
  onToggleSaved,
  onToggleSeen,
  onChangeStatus,
  onSaveNote,
  onChangeCategory,
  onDelete,
}: EventDetailDrawerProps) {
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [noteSavedHint, setNoteSavedHint] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [coverSrc, setCoverSrc] = useState('');
  const [coverFailed, setCoverFailed] = useState(false);

  const fallbackCover = event ? getCategoryCoverImage(event.category) : '';
  const extractedCover = event ? safeHref(event.imageUrl) : undefined;

  useEffect(() => {
    if (event) {
      setNoteDraft(event.userNote || '');
      setConfirmDelete(false);
      setNoteSavedHint(false);
      setCoverSrc(extractedCover || fallbackCover);
      setCoverFailed(false);
    }
  }, [event?.id, event?.userNote, extractedCover, fallbackCover]);

  useEffect(() => {
    if (!event) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [event, onClose]);

  if (!event) return null;

  const eventHref = safeHref(event.eventUrl);
  const applyHref = safeHref(event.applyUrl) || eventHref;
  const sourceHref = safeHref(event.sourceUrl);
  const groundingHref = safeHref(event.groundingUrl);
  const deadline = getDeadlineMeta(event.applicationDeadline, event.deadlineDisplay);
  const fmt = formatLabel(event.format);
  const noteDirty = noteDraft.trim() !== (event.userNote || '').trim();

  const handlePersistNote = async () => {
    if (!noteDirty || savingNote) return;
    setSavingNote(true);
    try {
      await onSaveNote(event, noteDraft);
      setNoteSavedHint(true);
      setTimeout(() => setNoteSavedHint(false), 1800);
    } finally {
      setSavingNote(false);
    }
  };

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await onDelete(event);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  const categoryChoices = Array.from(new Set([event.category, ...allCategories]));

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-drawer-title"
    >
      <div
        className="fixed inset-0 bg-[#1C1917]/25 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-[620px] h-full bg-white border-l border-[#E3DDD1] flex flex-col">
        {/* Top bar */}
        <div className="h-[60px] px-6 border-b border-[#E3DDD1] flex items-center justify-between gap-4 shrink-0">
          <span className="text-xs font-mono text-[#78716C] truncate">
            {event.sourceDomain} · {event.seen ? 'Seen' : 'Unseen'}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void onToggleSeen(event, !event.seen)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#57534E] hover:text-[#1C1917] hover:bg-[#F1EDE5] rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              {event.seen ? (
                <>
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Mark unseen</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  <span>Mark seen</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close event details"
              className="p-1.5 text-[#57534E] hover:text-[#1C1917] hover:bg-[#F1EDE5] rounded-md transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable reading body */}
        <div className="flex-1 overflow-y-auto">
          {/* Editorial cover picture banner */}
          <div className="relative aspect-[16/9] w-full bg-[#F1EDE5] border-b border-[#E3DDD1] overflow-hidden">
            {!coverFailed && coverSrc ? (
              <img
                src={coverSrc}
                alt={`${event.title} cover`}
                referrerPolicy="no-referrer"
                onError={() => {
                  if (coverSrc !== fallbackCover) {
                    setCoverSrc(fallbackCover);
                  } else {
                    setCoverFailed(true);
                  }
                }}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-[#F1EDE5] to-[#DFD6C5] flex items-end p-6">
                <span className="font-serif italic text-xl text-[#14532D]">{event.category}</span>
              </div>
            )}
            <div
              aria-hidden="true"
              className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#1C1917]/65 to-transparent pointer-events-none"
            />
            <div className="absolute inset-x-0 bottom-0 px-6 py-3 flex items-center justify-between text-xs text-white/95">
              <span className="font-medium truncate">{event.sourceName}</span>
              {deadline && (
                <span
                  className={`font-mono text-[11px] tabular-nums whitespace-nowrap shrink-0 ${
                    deadline.isUrgent ? 'text-[#FDE68A] font-medium' : 'text-white/90'
                  }`}
                >
                  {deadline.label}
                </span>
              )}
            </div>
          </div>

          <div className="px-6 sm:px-8 py-7 space-y-7">
          <div>
            <p className="text-xs text-[#57534E] mb-3 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-medium text-[#14532D]">{event.category}</span>
              <span aria-hidden="true">·</span>
              <span>{event.sourceName}</span>
              {deadline && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`font-mono tabular-nums ${
                      deadline.isUrgent ? 'text-[#92400E] font-medium' : 'text-[#57534E]'
                    }`}
                  >
                    {deadline.label}
                  </span>
                </>
              )}
            </p>

            <h2
              id="event-drawer-title"
              className="font-serif text-[26px] sm:text-[31px] font-medium leading-[1.18] tracking-[-0.015em] text-[#1C1917]"
            >
              {event.title}
            </h2>

            {/* Primary actions row */}
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              {applyHref && (
                <a
                  href={applyHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] transition-colors whitespace-nowrap"
                >
                  <span>{event.applyUrl ? 'Open application' : 'Visit event page'}</span>
                  <ArrowUpRight className="w-4 h-4" />
                </a>
              )}
              {eventHref && applyHref && eventHref !== applyHref && (
                <a
                  href={eventHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#1C1917] border border-[#CFC7B7] rounded-md hover:border-[#14532D] transition-colors whitespace-nowrap"
                >
                  <span>Details page</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={() => void onToggleSaved(event)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium border rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  event.saved
                    ? 'border-[#14532D] bg-[#ECF2EE] text-[#14532D]'
                    : 'border-[#CFC7B7] text-[#1C1917] hover:bg-[#F8F6F1]'
                }`}
              >
                <Bookmark className={`w-4 h-4 ${event.saved ? 'fill-[#14532D]' : ''}`} />
                <span>{event.saved ? 'Saved' : 'Save'}</span>
              </button>
            </div>
          </div>

          {/* Summary prose */}
          {event.summary && (
            <div className="pt-6 border-t border-[#E3DDD1]">
              <p className="text-[15px] leading-[1.72] text-[#292524] max-w-prose">
                {event.summary}
              </p>
            </div>
          )}

          {/* Application status segmented control */}
          <div className="pt-6 border-t border-[#E3DDD1]">
            <p className="text-xs font-medium text-[#78716C] mb-2.5">Application status</p>
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#F1EDE5] rounded-md">
              {STATUS_OPTIONS.map((opt) => {
                const active = event.applicationStatus === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => void onChangeStatus(event, opt.value)}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-white text-[#14532D] shadow-xs'
                        : 'text-[#57534E] hover:text-[#1C1917]'
                    }`}
                  >
                    {active && opt.value === 'applied' && <Check className="w-3 h-3" />}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
            {event.applicationStatus === 'applied' && event.appliedAt && (
              <p className="text-xs font-mono text-[#78716C] mt-2 tabular-nums">
                Marked applied {formatShortDateTime(event.appliedAt)}
              </p>
            )}
          </div>

          {/* Accession-style metadata table */}
          <dl className="pt-2 border-t border-[#E3DDD1] divide-y divide-[#E3DDD1] text-sm">
            <div className="py-3 grid grid-cols-3 gap-4">
              <dt className="text-[#78716C]">Date</dt>
              <dd className="col-span-2 text-[#1C1917] font-mono text-[13px] tabular-nums">
                {event.dateDisplay || 'Date TBA'}
                {event.endDate && event.startDate && event.endDate !== event.startDate
                  ? ` (${event.startDate} to ${event.endDate})`
                  : ''}
              </dd>
            </div>

            {deadline && (
              <div className="py-3 grid grid-cols-3 gap-4">
                <dt className="text-[#78716C]">Deadline</dt>
                <dd
                  className={`col-span-2 font-mono text-[13px] tabular-nums ${
                    deadline.isUrgent ? 'text-[#92400E] font-medium' : 'text-[#1C1917]'
                  }`}
                >
                  {deadline.label}
                </dd>
              </div>
            )}

            <div className="py-3 grid grid-cols-3 gap-4">
              <dt className="text-[#78716C]">Location</dt>
              <dd className="col-span-2 text-[#1C1917]">
                {event.location || 'TBA'}
                {fmt && !event.location.toLowerCase().includes(fmt.toLowerCase()) ? ` · ${fmt}` : ''}
              </dd>
            </div>

            {event.cost && (
              <div className="py-3 grid grid-cols-3 gap-4">
                <dt className="text-[#78716C]">Fee / Prize</dt>
                <dd className="col-span-2 text-[#1C1917]">{event.cost}</dd>
              </div>
            )}

            <div className="py-3 grid grid-cols-3 gap-4 items-center">
              <dt className="text-[#78716C]">Category</dt>
              <dd className="col-span-2">
                <select
                  aria-label="Event category"
                  value={event.category}
                  onChange={(e) => void onChangeCategory(event, e.target.value)}
                  className="text-sm text-[#1C1917] bg-[#F8F6F1] border border-[#E3DDD1] rounded-md px-2.5 py-1.5 focus:border-[#14532D] max-w-full"
                >
                  {categoryChoices.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </dd>
            </div>

            {event.tags.length > 0 && (
              <div className="py-3 grid grid-cols-3 gap-4">
                <dt className="text-[#78716C]">Topics</dt>
                <dd className="col-span-2 text-[#57534E] text-[13px]">
                  {event.tags.join(' · ')}
                </dd>
              </div>
            )}

            <div className="py-3 grid grid-cols-3 gap-4">
              <dt className="text-[#78716C]">Source</dt>
              <dd className="col-span-2 min-w-0">
                {sourceHref ? (
                  <a
                    href={sourceHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#14532D] hover:underline break-all"
                  >
                    {event.sourceName}
                  </a>
                ) : (
                  <span className="text-[#1C1917]">{event.sourceName}</span>
                )}
              </dd>
            </div>

            {groundingHref && groundingHref !== sourceHref && (
              <div className="py-3 grid grid-cols-3 gap-4">
                <dt className="text-[#78716C]">Reference</dt>
                <dd className="col-span-2 min-w-0">
                  <a
                    href={groundingHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#57534E] hover:text-[#14532D] underline text-xs break-all"
                  >
                    {groundingHref}
                  </a>
                </dd>
              </div>
            )}

            <div className="py-3 grid grid-cols-3 gap-4">
              <dt className="text-[#78716C]">Discovered</dt>
              <dd className="col-span-2 font-mono text-xs text-[#78716C] tabular-nums">
                {formatShortDateTime(event.createdAt)}
              </dd>
            </div>
          </dl>

          {/* Personal note */}
          <div className="pt-4 border-t border-[#E3DDD1]">
            <div className="flex items-center justify-between mb-2">
              <label htmlFor="event-personal-note" className="text-xs font-medium text-[#78716C]">
                Personal note
              </label>
              <span className="text-[11px] font-mono text-[#78716C] tabular-nums">
                {savingNote
                  ? 'Saving…'
                  : noteSavedHint
                    ? 'Saved'
                    : `${noteDraft.length}/${LIMITS.userNote}`}
              </span>
            </div>
            <textarea
              id="event-personal-note"
              rows={3}
              maxLength={LIMITS.userNote}
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              onBlur={() => void handlePersistNote()}
              placeholder="Track essay requirements, referral contacts, or submission links…"
              className="w-full text-sm text-[#1C1917] bg-[#F8F6F1] border border-[#E3DDD1] rounded-md px-3.5 py-2.5 leading-relaxed placeholder:text-[#78716C] focus:border-[#14532D] focus:bg-white transition-colors resize-y"
            />
            {noteDirty && (
              <div className="mt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => void handlePersistNote()}
                  disabled={savingNote}
                  className="px-3 py-1.5 text-xs font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] disabled:opacity-60 cursor-pointer"
                >
                  Save note
                </button>
              </div>
            )}
          </div>

          {/* Delete control */}
          <div className="pt-4 border-t border-[#E3DDD1] flex items-center justify-between">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 text-xs text-[#78716C] hover:text-[#991B1B] transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove event from Almanac</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="text-[#991B1B] font-medium">Permanently remove this event?</span>
                <button
                  type="button"
                  onClick={() => void handleConfirmDelete()}
                  disabled={deleting}
                  className="px-2.5 py-1 bg-[#991B1B] text-white rounded hover:bg-[#7F1D1D] disabled:opacity-60 cursor-pointer"
                >
                  {deleting ? 'Removing…' : 'Remove'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="text-[#57534E] hover:text-[#1C1917] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
          </div>
        </div>
      </div>
    </div>
  );
}
