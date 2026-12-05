import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Calendar,
  Check,
  Clock,
  Eye,
  Globe,
  MapPin,
  RotateCcw,
  Tag,
} from 'lucide-react';
import { getCategoryCoverImage } from '../lib/constants';
import {
  formatLabel,
  formatRelativeTime,
  getDeadlineMeta,
  safeHref,
} from '../lib/validation';
import type { AggregatedEvent, ApplicationStatus } from '../types';

interface EventCardProps {
  event: AggregatedEvent;
  isPassedInSession?: boolean;
  isArchiveView?: boolean;
  onSelect: (event: AggregatedEvent) => void;
  onToggleSaved: (event: AggregatedEvent) => void;
  onToggleSeen: (event: AggregatedEvent, markSeen: boolean) => void;
  onQuickStatus: (event: AggregatedEvent, status: ApplicationStatus) => void;
  onKeepUnread?: (eventId: string) => void;
  cardRef?: (el: HTMLElement | null) => void;
}

export function EventCard({
  event,
  isPassedInSession = false,
  isArchiveView = false,
  onSelect,
  onToggleSaved,
  onToggleSeen,
  onQuickStatus,
  onKeepUnread,
  cardRef,
}: EventCardProps) {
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
  const applyHref = safeHref(event.applyUrl) || safeHref(event.eventUrl);
  const discoveredLabel =
    isArchiveView && event.seenAt
      ? `Seen ${formatRelativeTime(event.seenAt)}`
      : event.createdAt
        ? `Added ${formatRelativeTime(event.createdAt)}`
        : '';

  const locationLine = (() => {
    const loc = event.location && event.location !== 'Location TBA' ? event.location : '';
    if (loc && fmt && !loc.toLowerCase().includes(fmt.toLowerCase())) {
      return `${loc} · ${fmt}`;
    }
    return loc || fmt || 'Location TBA';
  })();

  const isApplied = event.applicationStatus === 'applied';
  const isInterested = event.applicationStatus === 'interested';

  return (
    <article
      ref={cardRef}
      data-event-id={event.id}
      className={`group flex flex-col bg-white border border-[#E3DDD1] rounded-lg overflow-hidden transition-all duration-200 hover:border-[#CFC7B7] hover:-translate-y-0.5 ${
        isPassedInSession ? 'opacity-50 hover:opacity-95' : 'opacity-100'
      }`}
    >
      {/* Picture Summary Header (16:10) */}
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F1EDE5] shrink-0">
        <button
          type="button"
          onClick={() => onSelect(event)}
          aria-label={`Open full details for ${event.title}`}
          className="block w-full h-full text-left cursor-pointer focus-visible:outline-offset-[-2px]"
        >
          {!allImgsFailed ? (
            <img
              src={imgSrc}
              alt={`${event.title} — ${event.category}`}
              referrerPolicy="no-referrer"
              loading="lazy"
              onError={handleImageError}
              className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#F1EDE5] via-[#EAE3D5] to-[#DFD6C5] flex items-end p-5">
              <span className="font-serif italic text-lg text-[#14532D]">{event.category}</span>
            </div>
          )}

          {/* Measured contrast scrim at bottom of cover photo */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#1C1917]/80 via-[#1C1917]/35 to-transparent pointer-events-none"
          />

          {/* Bottom caption over scrim: source & urgency */}
          <div className="absolute inset-x-0 bottom-0 px-4 py-3 flex items-end justify-between gap-2 text-xs text-white/95">
            <span className="truncate font-medium drop-shadow-xs">
              {event.sourceName || event.sourceDomain}
            </span>
            {deadline && !deadline.isPast && (
              <span
                className={`font-mono text-[11px] tabular-nums whitespace-nowrap shrink-0 ${
                  deadline.isUrgent ? 'text-[#FDE68A] font-medium' : 'text-white/90'
                }`}
              >
                {deadline.label}
              </span>
            )}
          </div>
        </button>

        {/* Top-right floating Save button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleSaved(event);
          }}
          aria-pressed={event.saved}
          aria-label={event.saved ? 'Remove from saved shortlist' : 'Save opportunity'}
          title={event.saved ? 'Saved' : 'Save for later'}
          className={`absolute top-3 right-3 h-8 w-8 rounded-md flex items-center justify-center border transition-all duration-150 cursor-pointer ${
            event.saved
              ? 'bg-[#14532D] text-white border-[#14532D]'
              : 'bg-white/92 text-[#1C1917] border-[#E3DDD1] hover:bg-white hover:border-[#14532D] hover:text-[#14532D]'
          }`}
        >
          <Bookmark className={`w-3.5 h-3.5 ${event.saved ? 'fill-current' : ''}`} />
        </button>

        {/* Top-left subtle status indicator when applicable */}
        {(isPassedInSession || isApplied || isArchiveView || event.seen) && (
          <div className="absolute top-3 left-3 px-2.5 py-1 rounded bg-[#1C1917]/80 text-white text-[11px] font-medium backdrop-blur-xs">
            {isPassedInSession ? 'Seen on scroll' : isApplied ? 'Applied' : 'Seen'}
          </div>
        )}
      </div>

      {/* Card Body: Unboxed Metadata + Title + Summary + Full Key Details */}
      <div className="flex-1 flex flex-col p-5">
        {/* Clean unboxed category / recency kicker */}
        <div className="flex items-center justify-between gap-2 text-xs text-[#78716C] mb-2">
          <span className="font-medium text-[#14532D] truncate">{event.category}</span>
          {discoveredLabel && (
            <span className="font-mono text-[11px] tabular-nums whitespace-nowrap shrink-0">
              {discoveredLabel}
            </span>
          )}
        </div>

        {/* Event Title */}
        <h3 className="font-serif text-[19px] font-medium leading-[1.26] tracking-[-0.012em] text-[#1C1917]">
          <button
            type="button"
            onClick={() => onSelect(event)}
            className="text-left hover:text-[#14532D] transition-colors cursor-pointer line-clamp-2"
          >
            {event.title}
          </button>
        </h3>

        {/* Picture Summary Prose */}
        <p className="mt-2 text-[13.5px] leading-[1.58] text-[#57534E] line-clamp-3">
          {event.summary || 'Click to inspect full program details, eligibility, and application links.'}
        </p>

        {/* Structured At-a-Glance Details Block */}
        <dl className="mt-4 pt-3.5 border-t border-[#E3DDD1] space-y-2 text-xs">
          <div className="flex items-start gap-2.5">
            <Calendar className="w-3.5 h-3.5 text-[#78716C] shrink-0 mt-0.5" aria-hidden="true" />
            <dt className="sr-only">Date</dt>
            <dd className="font-mono text-[11.5px] tabular-nums text-[#1C1917] leading-snug">
              {event.dateDisplay || 'Date TBA'}
            </dd>
          </div>

          <div className="flex items-start gap-2.5">
            <MapPin className="w-3.5 h-3.5 text-[#78716C] shrink-0 mt-0.5" aria-hidden="true" />
            <dt className="sr-only">Location</dt>
            <dd className="text-[#57534E] leading-snug line-clamp-1">{locationLine}</dd>
          </div>

          {deadline && (
            <div className="flex items-start gap-2.5">
              <Clock
                className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                  deadline.isUrgent ? 'text-[#92400E]' : 'text-[#78716C]'
                }`}
                aria-hidden="true"
              />
              <dt className="sr-only">Application deadline</dt>
              <dd
                className={`font-mono text-[11.5px] tabular-nums leading-snug ${
                  deadline.isUrgent
                    ? 'text-[#92400E] font-medium'
                    : deadline.isPast
                      ? 'text-[#78716C] line-through'
                      : 'text-[#57534E]'
                }`}
              >
                {deadline.label}
              </dd>
            </div>
          )}

          {event.cost && (
            <div className="flex items-start gap-2.5">
              <Tag className="w-3.5 h-3.5 text-[#78716C] shrink-0 mt-0.5" aria-hidden="true" />
              <dt className="sr-only">Fee or prize</dt>
              <dd className="text-[#57534E] leading-snug line-clamp-1">{event.cost}</dd>
            </div>
          )}

          {!event.cost && event.tags.length > 0 && (
            <div className="flex items-start gap-2.5">
              <Globe className="w-3.5 h-3.5 text-[#78716C] shrink-0 mt-0.5" aria-hidden="true" />
              <dt className="sr-only">Topics</dt>
              <dd className="text-[#78716C] leading-snug line-clamp-1">
                {event.tags.slice(0, 3).join(' · ')}
              </dd>
            </div>
          )}
        </dl>

        {/* Interactive Footer Action Row */}
        <div className="mt-auto pt-4">
          <div className="pt-3.5 border-t border-[#E3DDD1] flex flex-wrap items-center justify-between gap-x-2 gap-y-2">
            {/* Left secondary controls: seen / restore / applied */}
            <div className="flex flex-wrap items-center gap-1 min-w-0">
              {isPassedInSession && onKeepUnread ? (
                <button
                  type="button"
                  onClick={() => onKeepUnread(event.id)}
                  className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-[#14532D] hover:bg-[#ECF2EE] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Keep unseen</span>
                </button>
              ) : isArchiveView || event.seen ? (
                <button
                  type="button"
                  onClick={() => onToggleSeen(event, false)}
                  title="Move back to Unseen"
                  className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-[#14532D] hover:bg-[#ECF2EE] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Move to unseen</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onToggleSeen(event, true)}
                  title="Mark as seen"
                  className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-[#78716C] hover:text-[#1C1917] hover:bg-[#F1EDE5] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Mark seen</span>
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  onQuickStatus(event, isApplied ? 'none' : 'applied')
                }
                title={isApplied ? 'Unmark applied' : 'Mark as applied'}
                className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isApplied
                    ? 'text-[#14532D] bg-[#ECF2EE]'
                    : isInterested
                      ? 'text-[#1C1917] bg-[#F1EDE5]'
                      : 'text-[#78716C] hover:text-[#1C1917] hover:bg-[#F1EDE5]'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isApplied ? 'Applied' : 'Mark applied'}</span>
              </button>
            </div>

            {/* Right primary CTA: Details + Apply */}
            <div className="flex items-center gap-1.5 ml-auto shrink-0">
              <button
                type="button"
                onClick={() => onSelect(event)}
                className="px-2.5 py-1.5 text-xs font-medium text-[#57534E] hover:text-[#1C1917] hover:bg-[#F1EDE5] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Details
              </button>
              {applyHref && (
                <a
                  href={applyHref}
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
