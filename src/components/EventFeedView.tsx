import { useState, type FormEvent } from 'react';
import {
  Bookmark,
  CheckCheck,
  CheckCircle2,
  Eye,
  Inbox,
  Layers,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Star,
  X,
} from 'lucide-react';
import {
  ALL_CATEGORIES_FILTER,
  getCategoryCoverImage,
  MY_INTERESTS_FILTER,
  STARTER_SOURCES,
  type StarterSource,
} from '../lib/constants';
import { formatTodayEdition, normalizeWebsiteUrl } from '../lib/validation';
import type {
  AggregatedEvent,
  ApplicationStatus,
  AppView,
  EventSource,
  FormatFilter,
  SortOption,
  ViewMode,
} from '../types';
import { EventCard } from './EventCard';
import { EventRow } from './EventRow';

export type FeedViewKey = Extract<AppView, 'unseen' | 'archive' | 'all' | 'saved' | 'applied'>;

export interface CategoryFilterItem {
  name: string;
  count: number;
  unseenCount: number;
  seenCount: number;
  totalCount: number;
  isPinned: boolean;
}

export interface ScopedViewCounts {
  unseen: number;
  seen: number;
  all: number;
  saved: number;
  applied: number;
}

interface EventFeedViewProps {
  view: FeedViewKey;
  onSelectView: (view: AppView) => void;
  scopedViewCounts: ScopedViewCounts;
  loading: boolean;
  events: AggregatedEvent[];
  totalInViewCount: number;
  myInterestsInViewCount: number;
  sources: EventSource[];
  selectedCategory: string;
  onSelectCategory: (cat: string) => void;
  categoryFilterItems: CategoryFilterItem[];
  hasPinnedCategories: boolean;
  sourceFilter: string;
  onSourceFilterChange: (sourceId: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  formatFilter: FormatFilter;
  onFormatFilterChange: (fmt: FormatFilter) => void;
  hasDeadlineOnly: boolean;
  onHasDeadlineOnlyChange: (val: boolean) => void;
  sortBy: SortOption;
  onSortByChange: (sort: SortOption) => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  sessionPassedIds: Set<string>;
  autoMarkOnScroll: boolean;
  onClearPassedNow: () => void;
  onUndoAllPassed: () => void;
  onKeepUnread: (eventId: string) => void;
  onMarkAllVisibleSeen: () => Promise<void>;
  onSelectEvent: (event: AggregatedEvent) => void;
  onToggleSaved: (event: AggregatedEvent) => Promise<void>;
  onToggleSeen: (event: AggregatedEvent, seen: boolean) => Promise<void>;
  onQuickStatus: (event: AggregatedEvent, status: ApplicationStatus) => Promise<void>;
  registerRow: (eventId: string, el: HTMLElement | null) => void;
  onQuickAddUrl: (url: string, name?: string, defaultCategory?: string) => Promise<void>;
  onCheckUpdates: () => Promise<void>;
  syncStatusText: string | null;
  isScanning: boolean;
  scanningLabel: string | null;
}

export function EventFeedView({
  view,
  onSelectView,
  scopedViewCounts,
  loading,
  events,
  totalInViewCount,
  myInterestsInViewCount,
  sources,
  selectedCategory,
  onSelectCategory,
  categoryFilterItems,
  hasPinnedCategories,
  sourceFilter,
  onSourceFilterChange,
  searchQuery,
  onSearchChange,
  formatFilter,
  onFormatFilterChange,
  hasDeadlineOnly,
  onHasDeadlineOnlyChange,
  sortBy,
  onSortByChange,
  viewMode,
  onViewModeChange,
  sessionPassedIds,
  autoMarkOnScroll,
  onClearPassedNow,
  onUndoAllPassed,
  onKeepUnread,
  onMarkAllVisibleSeen,
  onSelectEvent,
  onToggleSaved,
  onToggleSeen,
  onQuickStatus,
  registerRow,
  onQuickAddUrl,
  onCheckUpdates,
  syncStatusText,
  isScanning,
  scanningLabel,
}: EventFeedViewProps) {
  const [quickUrl, setQuickUrl] = useState('');
  const [quickError, setQuickError] = useState<string | null>(null);
  const [addingQuick, setAddingQuick] = useState(false);
  const [addingStarterUrl, setAddingStarterUrl] = useState<string | null>(null);

  const hasSecondaryFilters =
    sourceFilter !== 'all' ||
    searchQuery.trim().length > 0 ||
    formatFilter !== 'all' ||
    hasDeadlineOnly;

  const hasActiveFilters =
    selectedCategory !== ALL_CATEGORIES_FILTER || hasSecondaryFilters;

  const passedVisibleCount =
    view === 'unseen'
      ? events.filter((e) => sessionPassedIds.has(e.id)).length
      : 0;
  const remainingUnreadCount =
    view === 'unseen' ? events.length - passedVisibleCount : events.length;

  const activeCategoryLabel =
    selectedCategory === ALL_CATEGORIES_FILTER
      ? null
      : selectedCategory === MY_INTERESTS_FILTER
        ? 'My interests'
        : selectedCategory;

  const resetFilters = () => {
    onSelectCategory(ALL_CATEGORIES_FILTER);
    onSourceFilterChange('all');
    onSearchChange('');
    onFormatFilterChange('all');
    onHasDeadlineOnlyChange(false);
  };

  const handleQuickSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setQuickError(null);
    const parsed = normalizeWebsiteUrl(quickUrl);
    if (!parsed.ok) {
      setQuickError(parsed.error);
      return;
    }
    setAddingQuick(true);
    try {
      await onQuickAddUrl(parsed.url, parsed.suggestedName);
      setQuickUrl('');
    } catch (err) {
      setQuickError(err instanceof Error ? err.message : 'Unable to add website.');
    } finally {
      setAddingQuick(false);
    }
  };

  const handleStarterClick = async (starter: StarterSource) => {
    setAddingStarterUrl(starter.url);
    try {
      await onQuickAddUrl(starter.url, starter.name, starter.defaultCategory);
    } finally {
      setAddingStarterUrl(null);
    }
  };

  const viewPrefix = (() => {
    if (view === 'unseen') return 'Unseen';
    if (view === 'archive') return 'Seen';
    if (view === 'all') return 'All';
    if (view === 'saved') return 'Saved';
    return 'Applied';
  })();

  const headingText = (() => {
    if (activeCategoryLabel) {
      return `${viewPrefix} · ${activeCategoryLabel}`;
    }
    if (view === 'unseen') return 'Unseen opportunities';
    if (view === 'archive') return 'Seen opportunities';
    if (view === 'all') return 'All opportunities';
    if (view === 'saved') return 'Saved shortlist';
    return 'Applied opportunities';
  })();

  const subtitleText = (() => {
    if (view === 'unseen') {
      const sourceCount = sources.length;
      if (sourceCount === 0) return 'Add a website below to begin collecting events.';
      const unseenLabel = `${remainingUnreadCount} new opportunit${remainingUnreadCount === 1 ? 'y' : 'ies'} to review`;
      const srcLabel = `${sourceCount} website${sourceCount === 1 ? '' : 's'}`;
      return `${unseenLabel} · ${srcLabel}${autoMarkOnScroll ? ' · Auto-marks seen as you scroll' : ''}`;
    }
    if (view === 'archive') {
      return `${events.length} previously seen opportunit${events.length === 1 ? 'y' : 'ies'} · hidden from Unseen, click Move to unseen to restore`;
    }
    if (view === 'all') {
      return `${events.length} total opportunit${events.length === 1 ? 'y' : 'ies'} · ${scopedViewCounts.unseen} unseen · ${scopedViewCounts.seen} seen`;
    }
    if (view === 'saved') {
      return `${events.length} bookmarked opportunit${events.length === 1 ? 'y' : 'ies'}`;
    }
    return `${events.length} application${events.length === 1 ? '' : 's'} tracked`;
  })();

  const showZeroStateOnboarding = !loading && (view === 'unseen' || view === 'all') && sources.length === 0;

  const statusTabs: Array<{
    id: FeedViewKey;
    label: string;
    count: number;
    icon: typeof Inbox;
  }> = [
    { id: 'unseen', label: 'Unseen', count: scopedViewCounts.unseen, icon: Inbox },
    { id: 'archive', label: 'Seen', count: scopedViewCounts.seen, icon: Eye },
    { id: 'all', label: 'All', count: scopedViewCounts.all, icon: Layers },
    { id: 'saved', label: 'Saved', count: scopedViewCounts.saved, icon: Bookmark },
    { id: 'applied', label: 'Applied', count: scopedViewCounts.applied, icon: CheckCircle2 },
  ];

  return (
    <div className="max-w-[1180px] mx-auto px-5 sm:px-8 py-7 sm:py-9">
      {/* Masthead block */}
      <header className="pb-5 border-b border-[#E3DDD1]">
        {view === 'unseen' && (
          <p className="text-xs font-mono text-[#78716C] tabular-nums mb-1.5">
            {formatTodayEdition()}
          </p>
        )}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-[28px] sm:text-[36px] font-medium leading-[1.12] tracking-[-0.02em] text-[#1C1917] text-balance">
              {headingText}
            </h1>
            <p className="mt-1.5 text-xs sm:text-[13px] text-[#57534E] font-mono tabular-nums">
              {subtitleText}
            </p>
          </div>

          {view === 'unseen' && remainingUnreadCount > 0 && (
            <button
              type="button"
              onClick={() => void onMarkAllVisibleSeen()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#57534E] hover:text-[#1C1917] bg-white hover:bg-[#F1EDE5] border border-[#E3DDD1] rounded-md transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Mark all visible seen</span>
            </button>
          )}
        </div>

        {/* Live AI scan or latest sync digest line */}
        {(isScanning || syncStatusText) && (
          <div className="mt-4 pt-3 border-t border-[#E3DDD1]/80 flex items-center gap-2 text-xs text-[#14532D]">
            {isScanning && <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />}
            <span>{isScanning ? scanningLabel || 'Checking websites for updates…' : syncStatusText}</span>
          </div>
        )}
      </header>

      {/* First-run visual onboarding when no sources are configured */}
      {showZeroStateOnboarding ? (
        <section className="py-8 space-y-10">
          <div className="bg-white border border-[#E3DDD1] rounded-lg p-6 sm:p-8">
            <h2 className="font-serif text-2xl sm:text-[26px] font-medium text-[#1C1917]">
              Add your first event website
            </h2>
            <p className="mt-2 text-sm text-[#57534E] max-w-[60ch] leading-relaxed">
              Paste the URL of any conference directory, hackathon hub, fellowship board, or museum
              calendar. AI extracts each event with full details and tracks new postings for you daily.
            </p>

            <form
              onSubmit={(e) => void handleQuickSubmit(e)}
              className="mt-5 flex flex-col sm:flex-row gap-2.5 max-w-2xl"
            >
              <input
                type="text"
                value={quickUrl}
                onChange={(e) => {
                  setQuickUrl(e.target.value);
                  if (quickError) setQuickError(null);
                }}
                placeholder="https://devpost.com/hackathons"
                aria-label="Event website URL"
                className="flex-1 px-4 py-2.5 text-sm bg-[#F8F6F1] border border-[#CFC7B7] rounded-md text-[#1C1917] placeholder:text-[#78716C] focus:border-[#14532D] focus:bg-white transition-colors"
              />
              <button
                type="submit"
                disabled={addingQuick}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{addingQuick ? 'Adding & scanning…' : 'Add & scan'}</span>
              </button>
            </form>
            {quickError && (
              <p role="alert" className="mt-2 text-xs text-[#991B1B]">
                {quickError}
              </p>
            )}
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-4 mb-4">
              <h3 className="font-serif text-xl font-medium text-[#1C1917]">
                Popular public directories
              </h3>
              <span className="text-xs text-[#78716C]">
                Click any card to add &amp; run a live AI scan
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {STARTER_SOURCES.map((starter) => {
                const busy = addingStarterUrl === starter.url;
                const cover = getCategoryCoverImage(starter.defaultCategory);
                return (
                  <article
                    key={starter.url}
                    className="group flex flex-col bg-white border border-[#E3DDD1] rounded-lg overflow-hidden hover:border-[#CFC7B7] hover:-translate-y-0.5 transition-all duration-200"
                  >
                    <div className="relative aspect-[16/9] bg-[#F1EDE5] overflow-hidden">
                      <img
                        src={cover}
                        alt={starter.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                      <div
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#1C1917]/75 to-transparent"
                      />
                      <span className="absolute bottom-2.5 left-3.5 text-xs font-mono text-white/95">
                        {starter.domain}
                      </span>
                    </div>

                    <div className="p-4 flex-1 flex flex-col">
                      <p className="text-xs font-medium text-[#14532D] mb-1">
                        {starter.defaultCategory}
                      </p>
                      <h4 className="font-serif text-lg font-medium text-[#1C1917]">
                        {starter.name}
                      </h4>
                      <p className="mt-1.5 text-xs text-[#57534E] leading-relaxed flex-1">
                        {starter.description}
                      </p>
                      <div className="mt-4 pt-3 border-t border-[#E3DDD1] flex justify-end">
                        <button
                          type="button"
                          onClick={() => void handleStarterClick(starter)}
                          disabled={Boolean(addingStarterUrl) || addingQuick}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-[#14532D] text-white hover:bg-[#0F3F22] rounded-md disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                        >
                          {busy ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              <span>Scanning…</span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-3.5 h-3.5" />
                              <span>Add &amp; scan</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      ) : (
        <>
          {/* Clear Two-Axis Navigation: Status (Unseen / Seen / Saved / Applied) + Unified Categories */}
          <div className="py-5 border-b border-[#E3DDD1] space-y-4">
            {/* Axis 1: Unseen vs Seen vs Saved vs Applied Switcher (counts reflect selected category) */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Filter by status"
                className="inline-flex items-center p-1 bg-[#F1EDE5] border border-[#E3DDD1] rounded-lg overflow-x-auto max-w-full"
              >
                {statusTabs.map((tab) => {
                  const Icon = tab.icon;
                  const active = view === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => onSelectView(tab.id)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-white text-[#1C1917] shadow-xs'
                          : 'text-[#57534E] hover:text-[#1C1917]'
                      }`}
                    >
                      <Icon
                        className={`w-3.5 h-3.5 shrink-0 ${
                          active ? 'text-[#14532D]' : 'text-[#78716C]'
                        }`}
                      />
                      <span>{tab.label}</span>
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          active
                            ? tab.id === 'unseen' && tab.count > 0
                              ? 'text-[#14532D] font-semibold'
                              : 'text-[#57534E]'
                            : 'text-[#78716C]'
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {activeCategoryLabel ? (
                <div className="flex items-center gap-2 text-xs text-[#57534E]">
                  <span>
                    Showing counts for <strong className="text-[#1C1917] font-medium">{activeCategoryLabel}</strong>
                  </span>
                  <span aria-hidden="true" className="text-[#CFC7B7]">·</span>
                  <button
                    type="button"
                    onClick={() => onSelectCategory(ALL_CATEGORIES_FILTER)}
                    className="text-[#14532D] font-medium hover:underline whitespace-nowrap cursor-pointer"
                  >
                    All categories
                  </button>
                </div>
              ) : (
                <span className="text-xs text-[#78716C]">
                  {view === 'unseen'
                    ? 'Switch to Seen or All anytime to browse past events'
                    : view === 'archive'
                      ? 'Previously viewed events stay separate from Unseen'
                      : view === 'all'
                        ? 'Showing both unseen and seen events together'
                        : 'Counts across all categories'}
                </span>
              )}
            </div>

            {/* Axis 2: Single Unified Category Filter Row (stable order, counts match active tab) */}
            {categoryFilterItems.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#78716C]">
                    Categories ({viewPrefix.toLowerCase()} counts)
                  </span>
                  {!hasPinnedCategories && (
                    <button
                      type="button"
                      onClick={() => onSelectView('preferences')}
                      className="text-xs text-[#14532D] hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Pin favorite interests
                    </button>
                  )}
                </div>

                <div
                  role="tablist"
                  aria-label="Filter by category"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={selectedCategory === ALL_CATEGORIES_FILTER}
                    onClick={() => onSelectCategory(ALL_CATEGORIES_FILTER)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedCategory === ALL_CATEGORIES_FILTER
                        ? 'bg-[#14532D] text-white border-[#14532D]'
                        : 'bg-white text-[#57534E] border-[#E3DDD1] hover:border-[#CFC7B7] hover:text-[#1C1917]'
                    }`}
                  >
                    <span>All categories</span>
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        selectedCategory === ALL_CATEGORIES_FILTER
                          ? 'text-white/85'
                          : 'text-[#78716C]'
                      }`}
                    >
                      {totalInViewCount}
                    </span>
                  </button>

                  {hasPinnedCategories && (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={selectedCategory === MY_INTERESTS_FILTER}
                      onClick={() => onSelectCategory(MY_INTERESTS_FILTER)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        selectedCategory === MY_INTERESTS_FILTER
                          ? 'bg-[#14532D] text-white border-[#14532D]'
                          : 'bg-white text-[#1C1917] border-[#E3DDD1] hover:border-[#CFC7B7]'
                      }`}
                    >
                      <Star
                        className={`w-3 h-3 shrink-0 ${
                          selectedCategory === MY_INTERESTS_FILTER
                            ? 'text-white fill-white'
                            : 'text-[#14532D]'
                        }`}
                      />
                      <span>My interests</span>
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          selectedCategory === MY_INTERESTS_FILTER
                            ? 'text-white/85'
                            : 'text-[#78716C]'
                        }`}
                      >
                        {myInterestsInViewCount}
                      </span>
                    </button>
                  )}

                  {categoryFilterItems.map((cat) => {
                    const active = selectedCategory === cat.name;
                    const isEmptyInCurrentView = cat.count === 0;
                    const tooltip =
                      view === 'unseen' && cat.unseenCount === 0 && cat.seenCount > 0
                        ? `0 unseen · ${cat.seenCount} in Seen`
                        : view === 'archive' && cat.seenCount === 0 && cat.unseenCount > 0
                          ? `0 seen · ${cat.unseenCount} in Unseen`
                          : `${cat.unseenCount} unseen · ${cat.seenCount} seen`;
                    return (
                      <button
                        key={cat.name}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        title={tooltip}
                        onClick={() => onSelectCategory(cat.name)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-[#14532D] text-white border-[#14532D]'
                            : isEmptyInCurrentView
                              ? 'bg-[#F8F6F1] text-[#78716C] border-[#E3DDD1]/80 hover:border-[#CFC7B7] hover:text-[#1C1917]'
                              : 'bg-white text-[#1C1917] border-[#E3DDD1] hover:border-[#CFC7B7]'
                        }`}
                      >
                        <span>{cat.name}</span>
                        <span
                          className={`font-mono text-[11px] tabular-nums ${
                            active
                              ? 'text-white/85'
                              : isEmptyInCurrentView
                                ? 'text-[#A8A29E]'
                                : 'text-[#57534E]'
                          }`}
                        >
                          {cat.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Row 3: Search, Format, Website Source, Deadline, Sort, and Grid/List Toggle */}
            <div className="pt-1 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              {/* Search input */}
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder={`Search ${viewPrefix.toLowerCase()} opportunities, locations, or topics…`}
                  aria-label="Search opportunities"
                  className="w-full pl-9 pr-8 py-2 text-xs sm:text-[13px] bg-white border border-[#E3DDD1] rounded-md text-[#1C1917] placeholder:text-[#78716C] focus:border-[#14532D] transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => onSearchChange('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-[#78716C] hover:text-[#1C1917] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Format segmented buttons */}
                <div
                  role="group"
                  aria-label="Filter by format"
                  className="inline-flex items-center p-0.5 bg-[#F1EDE5] border border-[#E3DDD1] rounded-md text-xs"
                >
                  {(
                    [
                      ['all', 'All'],
                      ['in-person', 'In-person'],
                      ['online', 'Online'],
                      ['hybrid', 'Hybrid'],
                    ] as Array<[FormatFilter, string]>
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => onFormatFilterChange(value)}
                      className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        formatFilter === value
                          ? 'bg-white text-[#1C1917] shadow-xs'
                          : 'text-[#57534E] hover:text-[#1C1917]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Filter by specific monitored website */}
                {sources.length > 1 && (
                  <select
                    aria-label="Filter by website source"
                    value={sourceFilter}
                    onChange={(e) => onSourceFilterChange(e.target.value)}
                    className="px-2.5 py-1.5 text-xs font-medium bg-white border border-[#E3DDD1] rounded-md text-[#1C1917] focus:border-[#14532D] max-w-[165px] truncate cursor-pointer"
                  >
                    <option value="all">All websites</option>
                    {sources.map((src) => (
                      <option key={src.id} value={src.id}>
                        {src.name}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={() => onHasDeadlineOnlyChange(!hasDeadlineOnly)}
                  aria-pressed={hasDeadlineOnly}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    hasDeadlineOnly
                      ? 'border-[#92400E]/45 bg-[#FBF4E8] text-[#92400E]'
                      : 'border-[#E3DDD1] bg-white text-[#57534E] hover:text-[#1C1917]'
                  }`}
                >
                  Has deadline
                </button>

                <select
                  aria-label="Sort opportunities"
                  value={sortBy}
                  onChange={(e) => onSortByChange(e.target.value as SortOption)}
                  className="px-2.5 py-1.5 text-xs font-medium bg-white border border-[#E3DDD1] rounded-md text-[#1C1917] focus:border-[#14532D] cursor-pointer"
                >
                  <option value="newest">Newest found</option>
                  <option value="soonest">Soonest date</option>
                  <option value="deadline">Closing soon</option>
                </select>

                {/* Grid / List Layout Switcher */}
                <div
                  role="group"
                  aria-label="Layout view mode"
                  className="inline-flex items-center p-0.5 bg-[#F1EDE5] border border-[#E3DDD1] rounded-md"
                >
                  <button
                    type="button"
                    onClick={() => onViewModeChange('grid')}
                    aria-pressed={viewMode === 'grid'}
                    title="Card grid view"
                    className={`p-1.5 rounded transition-colors cursor-pointer ${
                      viewMode === 'grid'
                        ? 'bg-white text-[#14532D] shadow-xs'
                        : 'text-[#57534E] hover:text-[#1C1917]'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onViewModeChange('list')}
                    aria-pressed={viewMode === 'list'}
                    title="Compact list view"
                    className={`p-1.5 rounded transition-colors cursor-pointer ${
                      viewMode === 'list'
                        ? 'bg-white text-[#14532D] shadow-xs'
                        : 'text-[#57534E] hover:text-[#1C1917]'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                </div>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="text-xs font-medium text-[#14532D] hover:underline whitespace-nowrap shrink-0 px-1 cursor-pointer"
                  >
                    Clear filters
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Inline session scrolled-past status bar */}
          {view === 'unseen' && passedVisibleCount > 0 && (
            <div className="sticky top-[60px] z-20 bg-[#F8F6F1]/95 backdrop-blur-xs border-b border-[#E3DDD1] py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <span className="text-[#57534E] font-mono tabular-nums">
                {passedVisibleCount} opportunit{passedVisibleCount === 1 ? 'y' : 'ies'} marked seen as you scrolled
              </span>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={onUndoAllPassed}
                  className="inline-flex items-center gap-1 text-[#57534E] hover:text-[#1C1917] font-medium whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Keep unseen</span>
                </button>
                <button
                  type="button"
                  onClick={onClearPassedNow}
                  className="text-[#14532D] hover:underline font-semibold whitespace-nowrap cursor-pointer"
                >
                  Hide seen now
                </button>
              </div>
            </div>
          )}

          {/* Loading skeleton matching Grid or List geometry */}
          {loading ? (
            viewMode === 'grid' ? (
              <div
                className="pt-6 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6"
                aria-label="Loading opportunities"
              >
                {[0, 1, 2, 3, 4, 5].map((idx) => (
                  <div
                    key={idx}
                    className="bg-white border border-[#E3DDD1] rounded-lg overflow-hidden animate-pulse"
                  >
                    <div className="aspect-[16/10] bg-[#E8E2D6]" />
                    <div className="p-5 space-y-3">
                      <div className="h-3 w-28 bg-[#EDE8DD] rounded" />
                      <div className="h-5 w-4/5 bg-[#E3DDD1] rounded" />
                      <div className="space-y-1.5">
                        <div className="h-3.5 w-full bg-[#EDE8DD] rounded" />
                        <div className="h-3.5 w-5/6 bg-[#EDE8DD] rounded" />
                      </div>
                      <div className="pt-3 border-t border-[#E3DDD1] space-y-2">
                        <div className="h-3 w-36 bg-[#EDE8DD] rounded" />
                        <div className="h-3 w-44 bg-[#EDE8DD] rounded" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="pt-6 space-y-4" aria-label="Loading opportunities">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="bg-white border border-[#E3DDD1] rounded-lg p-5 flex flex-col sm:flex-row gap-5 animate-pulse"
                  >
                    <div className="w-full sm:w-44 aspect-[4/3] bg-[#E8E2D6] rounded-md shrink-0" />
                    <div className="flex-1 space-y-2.5">
                      <div className="h-3 w-48 bg-[#EDE8DD] rounded" />
                      <div className="h-5 w-2/3 bg-[#E3DDD1] rounded" />
                      <div className="h-3.5 w-full max-w-xl bg-[#EDE8DD] rounded" />
                      <div className="h-3 w-56 bg-[#EDE8DD] rounded" />
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : events.length === 0 ? (
            <div className="py-16 text-center">
              {/* Smart cross-view empty states so switching between Unseen & Seen in any category is 1 click */}
              {!hasSecondaryFilters && activeCategoryLabel && view === 'unseen' && scopedViewCounts.seen > 0 ? (
                <>
                  <p className="font-serif italic text-2xl text-[#1C1917]">
                    You&apos;re all caught up in {activeCategoryLabel}.
                  </p>
                  <p className="mt-2 text-sm text-[#57534E]">
                    There {scopedViewCounts.seen === 1 ? 'is' : 'are'} {scopedViewCounts.seen} previously seen opportunit
                    {scopedViewCounts.seen === 1 ? 'y' : 'ies'} in {activeCategoryLabel}.
                  </p>
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => onSelectView('archive')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>
                        View {scopedViewCounts.seen} seen in {activeCategoryLabel}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectCategory(ALL_CATEGORIES_FILTER)}
                      className="px-4 py-2 text-xs font-medium text-[#1C1917] border border-[#CFC7B7] bg-white hover:border-[#14532D] rounded-md cursor-pointer"
                    >
                      Show all unseen categories
                    </button>
                  </div>
                </>
              ) : !hasSecondaryFilters && activeCategoryLabel && view === 'archive' && scopedViewCounts.unseen > 0 ? (
                <>
                  <p className="font-serif italic text-2xl text-[#1C1917]">
                    No seen opportunities in {activeCategoryLabel} yet.
                  </p>
                  <p className="mt-2 text-sm text-[#57534E]">
                    You have {scopedViewCounts.unseen} unseen opportunit
                    {scopedViewCounts.unseen === 1 ? 'y' : 'ies'} waiting in {activeCategoryLabel}.
                  </p>
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => onSelectView('unseen')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] cursor-pointer"
                    >
                      <Inbox className="w-3.5 h-3.5" />
                      <span>
                        View {scopedViewCounts.unseen} unseen in {activeCategoryLabel}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectCategory(ALL_CATEGORIES_FILTER)}
                      className="px-4 py-2 text-xs font-medium text-[#1C1917] border border-[#CFC7B7] bg-white hover:border-[#14532D] rounded-md cursor-pointer"
                    >
                      Show all seen categories
                    </button>
                  </div>
                </>
              ) : hasActiveFilters ? (
                <>
                  <p className="font-serif italic text-2xl text-[#1C1917]">
                    No {viewPrefix.toLowerCase()} opportunities match these filters.
                  </p>
                  <p className="mt-2 text-sm text-[#57534E]">
                    Try clearing your search or switching back to all categories.
                  </p>
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="px-4 py-2 text-xs font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] cursor-pointer"
                    >
                      Reset filters
                    </button>
                    {view === 'unseen' && scopedViewCounts.seen > 0 && (
                      <button
                        type="button"
                        onClick={() => onSelectView('archive')}
                        className="px-4 py-2 text-xs font-medium text-[#1C1917] border border-[#CFC7B7] bg-white hover:border-[#14532D] rounded-md cursor-pointer"
                      >
                        Check Seen ({scopedViewCounts.seen})
                      </button>
                    )}
                  </div>
                </>
              ) : view === 'unseen' ? (
                <>
                  <p className="font-serif italic text-[28px] text-[#1C1917]">
                    You are caught up for today.
                  </p>
                  <p className="mt-2.5 text-sm text-[#57534E] max-w-md mx-auto leading-relaxed">
                    {isScanning
                      ? 'Scanning your websites now — newly extracted events will appear right here.'
                      : 'Every opportunity collected from your monitored websites has already been seen.'}
                  </p>
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => void onCheckUpdates()}
                      disabled={isScanning}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] disabled:opacity-60 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
                      <span>{isScanning ? 'Checking…' : 'Check websites now'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectView('archive')}
                      className="px-4 py-2 text-xs font-medium text-[#1C1917] border border-[#CFC7B7] bg-white hover:border-[#14532D] rounded-md cursor-pointer"
                    >
                      Browse seen ({scopedViewCounts.seen})
                    </button>
                  </div>
                </>
              ) : view === 'all' ? (
                <>
                  <p className="font-serif italic text-2xl text-[#1C1917]">
                    No opportunities collected yet.
                  </p>
                  <p className="mt-2 text-sm text-[#57534E]">
                    Run a check on your monitored websites or sync a signed-in page to populate your feed.
                  </p>
                  <button
                    type="button"
                    onClick={() => void onCheckUpdates()}
                    disabled={isScanning}
                    className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] disabled:opacity-60 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
                    <span>{isScanning ? 'Checking…' : 'Check websites now'}</span>
                  </button>
                </>
              ) : view === 'saved' ? (
                <>
                  <p className="font-serif italic text-2xl text-[#1C1917]">
                    Your shortlist is empty.
                  </p>
                  <p className="mt-2 text-sm text-[#57534E]">
                    Click the bookmark icon on any opportunity card to keep it here while deciding whether to apply.
                  </p>
                </>
              ) : view === 'applied' ? (
                <>
                  <p className="font-serif italic text-2xl text-[#1C1917]">
                    No applications recorded yet.
                  </p>
                  <p className="mt-2 text-sm text-[#57534E]">
                    Click Mark applied on any card or open its details drawer to track your submission and notes.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-serif italic text-2xl text-[#1C1917]">
                    No seen opportunities yet.
                  </p>
                  <p className="mt-2 text-sm text-[#57534E]">
                    Opportunities you scroll past or mark as seen appear here so you can revisit them anytime without cluttering Unseen.
                  </p>
                  {scopedViewCounts.unseen > 0 && (
                    <button
                      type="button"
                      onClick={() => onSelectView('unseen')}
                      className="mt-5 px-4 py-2 text-xs font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] cursor-pointer"
                    >
                      Go to Unseen ({scopedViewCounts.unseen})
                    </button>
                  )}
                </>
              )}
            </div>
          ) : (
            <>
              {viewMode === 'grid' ? (
                <div className="pt-6 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                  {events.map((event) => {
                    const isPassed = view === 'unseen' && sessionPassedIds.has(event.id);
                    return (
                      <EventCard
                        key={event.id}
                        event={event}
                        isPassedInSession={isPassed}
                        isArchiveView={view === 'archive'}
                        onSelect={onSelectEvent}
                        onToggleSaved={(ev) => void onToggleSaved(ev)}
                        onToggleSeen={(ev, seen) => void onToggleSeen(ev, seen)}
                        onQuickStatus={(ev, status) => void onQuickStatus(ev, status)}
                        onKeepUnread={view === 'unseen' ? onKeepUnread : undefined}
                        cardRef={
                          view === 'unseen' ? (el) => registerRow(event.id, el) : undefined
                        }
                      />
                    );
                  })}
                </div>
              ) : (
                <div className="pt-6 space-y-4">
                  {events.map((event) => {
                    const isPassed = view === 'unseen' && sessionPassedIds.has(event.id);
                    return (
                      <EventRow
                        key={event.id}
                        event={event}
                        isPassedInSession={isPassed}
                        isArchiveView={view === 'archive'}
                        onSelect={onSelectEvent}
                        onToggleSaved={(ev) => void onToggleSaved(ev)}
                        onToggleSeen={(ev, seen) => void onToggleSeen(ev, seen)}
                        onQuickStatus={(ev, status) => void onQuickStatus(ev, status)}
                        onKeepUnread={view === 'unseen' ? onKeepUnread : undefined}
                        rowRef={
                          view === 'unseen' ? (el) => registerRow(event.id, el) : undefined
                        }
                      />
                    );
                  })}
                </div>
              )}

              {/* End-of-feed catch-up control */}
              {view === 'unseen' && remainingUnreadCount > 0 && (
                <div className="mt-8 pt-6 border-t border-[#E3DDD1] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-sm text-[#57534E]">
                  <p className="font-serif italic text-base text-[#57534E]">
                    End of current dispatch · {remainingUnreadCount} opportunit
                    {remainingUnreadCount === 1 ? 'y' : 'ies'} still unseen on screen.
                  </p>
                  <button
                    type="button"
                    onClick={() => void onMarkAllVisibleSeen()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>Mark remaining {remainingUnreadCount} seen</span>
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
