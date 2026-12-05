import { useEffect, useState } from 'react';
import { ArrowUpRight, Bookmark, Check, Eye, RotateCcw } from 'lucide-react';
import { getCategoryCoverImage } from '../lib/constants';
import {
  formatLabel,
  formatRelativeTime,
  getDeadlineMeta,
  safeHref,
} from '../lib/validation';
import type { AggregatedEvent, ApplicationStatus } from '../types';

interface EventRowProps {
  event: AggregatedEvent;
  isPassedInSession?: boolean;
  isArchiveView?: boolean;
  onSelect: (event: AggregatedEvent) => void;
  onToggleSaved: (event: AggregatedEvent) => void;
  onToggleSeen: (event: AggregatedEvent, markSeen: boolean) => void;
  onQuickStatus: (event: AggregatedEvent, status: ApplicationStatus) => void;
  onKeepUnread?: (eventId: string) => void;
  rowRef?: (el: HTMLElement | null) => void;
}

export function EventRow({
  event,
  isPassedInSession = false,
  isArchiveView = false,
  onSelect,
  onToggleSaved,
  onToggleSeen,
  onQuickStatus,
  onKeepUnread,
  rowRef,
}: EventRowProps) {
  const extractedImg = safeHref(event.imageUrl);
  const categoryFallback = getCategoryCoverImage(event.category);
  const [imgSrc, setImgSrc] = useState<string>(extractedImg || categoryFallback);
  const [allImgsFailed, setAllImgsFailed] = useState(false);

  useEffect(() => {
    setImgSrc(extractedImg || categoryFallback);
    setAllImgsFailed(false);
  }, [extractedImg, categoryFallback]);

  const handleImageError = () => {
    if (imgSrc !== categoryFallback) {
      setImgSrc(categoryFallback);
    } else {
      setAllImgsFailed(true);
    }
  };

  const deadline = getDeadlineMeta(event.applicationDeadline, event.deadlineDisplay);
  const fmt = formatLabel(event.format);
  const externalApplyHref = safeHref(event.applyUrl) || safeHref(event.eventUrl);
  const isApplied = event.applicationStatus === 'applied';

  const kickerParts: string[] = [event.category, event.sourceName || event.sourceDomain];
  if (isArchiveView && event.seenAt) {
    kickerParts.push(`Seen ${formatRelativeTime(event.seenAt)}`);
  } else if (event.createdAt) {
    kickerParts.push(`Added ${formatRelativeTime(event.createdAt)}`);
  }

  const detailParts: string[] = [];
  if (event.dateDisplay) detailParts.push(event.dateDisplay);
  if (event.location && event.location !== 'Location TBA') {
    detailParts.push(event.location);
  }
  if (fmt && !event.location.toLowerCase().includes(fmt.toLowerCase())) {
    detailParts.push(fmt);
  }
  if (event.cost) detailParts.push(event.cost);

  return (
    <article
      ref={rowRef}
      data-event-id={event.id}
      className={`group bg-white border border-[#E3DDD1] rounded-lg p-4 sm:p-5 hover:border-[#CFC7B7] transition-all duration-200 ${
        isPassedInSession ? 'opacity-50 hover:opacity-95' : 'opacity-100'
      }`}
    >
      <div className="flex flex-col sm:flex-row gap-4 sm:gap-5 items-start">
        {/* Compact 4:3 thumbnail picture summary */}
        <button
          type="button"
          onClick={() => onSelect(event)}
          aria-label={`Open full details for ${event.title}`}
          className="relative w-full sm:w-44 aspect-[16/10] sm:aspect-[4/3] rounded-md overflow-hidden bg-[#F1EDE5] border border-[#E3DDD1] shrink-0 cursor-pointer"
        >
          {!allImgsFailed ? (
            <img
              src={imgSrc}
              alt={`${event.title} — ${event.category}`}
              referrerPolicy="no-referrer"
              loading="lazy"
              onError={handleImageError}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#F1EDE5] to-[#DFD6C5] flex items-end p-3">
              <span className="font-serif italic text-xs text-[#14532D]">{event.category}</span>
            </div>
          )}
        </button>

        {/* Details & actions */}
        <div className="flex-1 min-w-0 w-full">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#78716C] mb-1.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
              {kickerParts.map((part, idx) => (
                <span key={`${part}-${idx}`} className="inline-flex items-center gap-2">
                  {idx > 0 && <span aria-hidden="true">·</span>}
                  <span className={idx === 0 ? 'font-medium text-[#14532D]' : 'text-[#57534E]'}>
                    {part}
                  </span>
                </span>
              ))}
              {isApplied && (
                <span className="inline-flex items-center gap-1 text-[#14532D] font-medium">
                  <span aria-hidden="true">·</span>
                  <Check className="w-3 h-3" />
                  <span>Applied</span>
                </span>
              )}
              {isPassedInSession ? (
                <span className="inline-flex items-center gap-2 font-mono text-[11px] text-[#78716C]">
                  <span aria-hidden="true">·</span>
                  <span>Seen on scroll</span>
                </span>
              ) : !isArchiveView && event.seen ? (
                <span className="inline-flex items-center gap-2 font-mono text-[11px] text-[#78716C]">
                  <span aria-hidden="true">·</span>
                  <span>Seen</span>
                </span>
              ) : null}
            </div>

            {deadline && (
              <span
                className={`font-mono text-[11px] tabular-nums shrink-0 whitespace-nowrap ${
                  deadline.isUrgent
                    ? 'text-[#92400E] font-medium'
                    : deadline.isPast
                      ? 'text-[#78716C] line-through'
                      : 'text-[#57534E]'
                }`}
              >
                {deadline.label}
              </span>
            )}
          </div>

          <h3 className="font-serif text-[19px] sm:text-[21px] font-medium leading-[1.24] text-[#1C1917] tracking-[-0.012em]">
            <button
              type="button"
              onClick={() => onSelect(event)}
              className="text-left hover:text-[#14532D] transition-colors cursor-pointer"
            >
              {event.title}
            </button>
          </h3>

          {event.summary && (
            <p className="mt-1.5 text-[14px] leading-[1.58] text-[#57534E] max-w-[70ch] line-clamp-2">
              {event.summary}
            </p>
          )}

          <div className="mt-3 pt-3 border-t border-[#E3DDD1] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#57534E]">
              {detailParts.map((part, idx) => (
                <span key={`${part}-${idx}`} className="inline-flex items-center gap-2">
                  {idx > 0 && (
                    <span aria-hidden="true" className="text-[#CFC7B7]">
                      ·
                    </span>
                  )}
                  <span className={idx === 0 ? 'font-mono text-[11.5px] tabular-nums text-[#1C1917]' : ''}>
                    {part}
                  </span>
                </span>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {isPassedInSession && onKeepUnread ? (
                <button
                  type="button"
                  onClick={() => onKeepUnread(event.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#14532D] hover:bg-[#ECF2EE] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Keep unseen</span>
                </button>
              ) : isArchiveView || event.seen ? (
                <button
                  type="button"
                  onClick={() => onToggleSeen(event, false)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#14532D] hover:bg-[#ECF2EE] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Move to unseen</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onToggleSeen(event, true)}
                  title="Mark as seen"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#78716C] hover:text-[#1C1917] hover:bg-[#F1EDE5] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Mark seen</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onQuickStatus(event, isApplied ? 'none' : 'applied')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isApplied
                    ? 'text-[#14532D] bg-[#ECF2EE]'
                    : 'text-[#57534E] hover:text-[#1C1917] hover:bg-[#F1EDE5]'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isApplied ? 'Applied' : 'Mark applied'}</span>
              </button>

              <button
                type="button"
                onClick={() => onToggleSaved(event)}
                aria-pressed={event.saved}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  event.saved
                    ? 'text-[#14532D] bg-[#ECF2EE]'
                    : 'text-[#57534E] hover:text-[#1C1917] hover:bg-[#F1EDE5]'
                }`}
              >
                <Bookmark className={`w-3.5 h-3.5 ${event.saved ? 'fill-[#14532D]' : ''}`} />
                <span>{event.saved ? 'Saved' : 'Save'}</span>
              </button>

              {externalApplyHref && (
                <a
                  href={externalApplyHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-[#14532D] text-white hover:bg-[#0F3F22] rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <span>{event.applyUrl ? 'Apply' : 'Open'}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
