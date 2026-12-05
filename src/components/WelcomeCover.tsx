import { useMemo, useState } from 'react';
import { Timestamp } from 'firebase/firestore';
import {
  ArrowRight,
  Bookmark,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Globe,
  Inbox,
  Layers,
  LayoutGrid,
  List,
  Lock,
  MapPin,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Share,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { CATEGORY_COVER_IMAGES, getCategoryCoverImage } from '../lib/constants';
import { formatTodayEdition } from '../lib/validation';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { AggregatedEvent, ApplicationStatus } from '../types';
import { AlmanacDemoPlayer } from './AlmanacDemoPlayer';
import { EventCard } from './EventCard';
import { EventRow } from './EventRow';

interface WelcomeCoverProps {
  onSignIn: () => Promise<void>;
  signingIn: boolean;
  authError: string | null;
}

type PreviewView = 'unseen' | 'seen' | 'all' | 'saved' | 'applied';

function buildInitialSampleEvents(): AggregatedEvent[] {
  const now = new Date();
  const inDaysIso = (days: number) =>
    new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const hoursAgoTs = (hrs: number) =>
    Timestamp.fromDate(new Date(now.getTime() - hrs * 60 * 60 * 1000));

  return [
    {
      id: 'preview-1',
      ownerId: 'preview',
      sourceId: 'src-cordy',
      sourceName: 'Cordy (login-synced)',
      sourceDomain: 'app.cordy.sg',
      sourceUrl: 'https://app.cordy.sg',
      contentFingerprint: 'fp-1',
      title: 'Applied AI Systems & Product Engineering Summit',
      summary:
        'Hands-on lightning talks and architecture clinics with engineers shipping production language models, evaluation pipelines, and developer tools.',
      category: 'AI & Data',
      tags: ['AI Systems', 'Engineering', 'Singapore'],
      startDate: inDaysIso(12),
      endDate: inDaysIso(12),
      dateDisplay: 'May 18, 2026 · 6:30 PM',
      applicationDeadline: inDaysIso(4),
      deadlineDisplay: 'Closes in 4 days',
      location: 'Singapore',
      format: 'in-person',
      cost: 'Free for members',
      eventUrl: '',
      applyUrl: '',
      groundingUrl: '',
      imageUrl: CATEGORY_COVER_IMAGES.tech,
      seen: false,
      seenAt: null,
      saved: false,
      savedAt: null,
      applicationStatus: 'none',
      appliedAt: null,
      userNote: '',
      createdAt: hoursAgoTs(2),
      updatedAt: hoursAgoTs(2),
    },
    {
      id: 'preview-2',
      ownerId: 'preview',
      sourceId: 'src-oppdesk',
      sourceName: 'Opportunity Desk',
      sourceDomain: 'opportunitydesk.org',
      sourceUrl: 'https://opportunitydesk.org/',
      contentFingerprint: 'fp-2',
      title: 'Autumn Independent Research & Policy Fellowship 2026',
      summary:
        'Funded twelve-week cohort supporting independent technologists, researchers, and writers publishing open public research briefs.',
      category: 'Fellowships & Grants',
      tags: ['Fellowship', 'Research', 'Stipend'],
      startDate: inDaysIso(28),
      endDate: inDaysIso(112),
      dateDisplay: 'Jun 2 – Aug 28, 2026',
      applicationDeadline: inDaysIso(9),
      deadlineDisplay: 'May 25, 2026',
      location: 'Remote',
      format: 'online',
      cost: '$6,000 stipend',
      eventUrl: '',
      applyUrl: '',
      groundingUrl: '',
      imageUrl: CATEGORY_COVER_IMAGES.research,
      seen: false,
      seenAt: null,
      saved: true,
      savedAt: hoursAgoTs(4),
      applicationStatus: 'interested',
      appliedAt: null,
      userNote: 'Draft 2-page proposal before deadline.',
      createdAt: hoursAgoTs(5),
      updatedAt: hoursAgoTs(5),
    },
    {
      id: 'preview-3',
      ownerId: 'preview',
      sourceId: 'src-design',
      sourceName: 'Design Museum Calendar',
      sourceDomain: 'designmuseum.org',
      sourceUrl: 'https://designmuseum.org/events',
      contentFingerprint: 'fp-3',
      title: 'Curatorial Talks: Timber Architecture & Civic Space',
      summary:
        'Evening lecture and live Q&A exploring low-carbon timber public halls, acoustic joinery, and contemporary civic exhibition design.',
      category: 'Workshops & Talks',
      tags: ['Architecture', 'Talks', 'Design'],
      startDate: inDaysIso(16),
      endDate: inDaysIso(16),
      dateDisplay: 'May 23, 2026 · 7:00 PM',
      applicationDeadline: inDaysIso(6),
      deadlineDisplay: 'Closes in 6 days',
      location: 'London',
      format: 'hybrid',
      cost: 'Free registration',
      eventUrl: '',
      applyUrl: '',
      groundingUrl: '',
      imageUrl: CATEGORY_COVER_IMAGES.workshops,
      seen: false,
      seenAt: null,
      saved: false,
      savedAt: null,
      applicationStatus: 'none',
      appliedAt: null,
      userNote: '',
      createdAt: hoursAgoTs(8),
      updatedAt: hoursAgoTs(8),
    },
    {
      id: 'preview-4',
      ownerId: 'preview',
      sourceId: 'src-sfmoma',
      sourceName: 'SFMOMA Events',
      sourceDomain: 'sfmoma.org',
      sourceUrl: 'https://www.sfmoma.org/events/',
      contentFingerprint: 'fp-4',
      title: 'Quiet Forms: Ceramic Sculpture & Printmaking Gallery Talk',
      summary:
        'Late-afternoon walkthrough with featured ceramicists and studio printmakers, followed by an open studio sketching hour.',
      category: 'Arts & Exhibitions',
      tags: ['Design', 'Ceramics', 'Museum'],
      startDate: inDaysIso(22),
      endDate: inDaysIso(22),
      dateDisplay: 'May 29, 2026 · 5:00 PM',
      applicationDeadline: '',
      deadlineDisplay: '',
      location: 'San Francisco',
      format: 'in-person',
      cost: 'Free admission',
      eventUrl: '',
      applyUrl: '',
      groundingUrl: '',
      imageUrl: CATEGORY_COVER_IMAGES.arts,
      seen: true,
      seenAt: hoursAgoTs(20),
      saved: false,
      savedAt: null,
      applicationStatus: 'applied',
      appliedAt: hoursAgoTs(18),
      userNote: 'Reserved two passes.',
      createdAt: hoursAgoTs(26),
      updatedAt: hoursAgoTs(20),
    },
  ];
}

const PREVIEW_CATEGORIES = [
  'All',
  'AI & Data',
  'Fellowships & Grants',
  'Workshops & Talks',
  'Arts & Exhibitions',
];

function GoogleMark({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function WelcomeCover({ onSignIn, signingIn, authError }: WelcomeCoverProps) {
  const [sampleEvents, setSampleEvents] = useState<AggregatedEvent[]>(() =>
    buildInitialSampleEvents(),
  );
  const [previewView, setPreviewView] = useState<PreviewView>('unseen');
  const [previewCategory, setPreviewCategory] = useState<string>('All');
  const [previewMode, setPreviewMode] = useState<'cards' | 'list'>('cards');
  const [selectedDetailId, setSelectedDetailId] = useState<string | null>(null);
  const [isModified, setIsModified] = useState(false);

  const {
    isInstalled,
    canInstallNative,
    isIOS,
    canPrompt,
    showIOSGuide,
    setShowIOSGuide,
    promptInstall,
  } = usePWAInstall();

  const heroEvents = useMemo(() => sampleEvents.slice(0, 2), [sampleEvents]);

  const counts = useMemo(() => {
    const unseen = sampleEvents.filter((e) => !e.seen).length;
    const seen = sampleEvents.filter((e) => e.seen).length;
    const saved = sampleEvents.filter((e) => e.saved).length;
    const applied = sampleEvents.filter((e) => e.applicationStatus === 'applied').length;
    return {
      unseen,
      seen,
      all: sampleEvents.length,
      saved,
      applied,
    };
  }, [sampleEvents]);

  const visiblePreviewEvents = useMemo(() => {
    return sampleEvents.filter((event) => {
      if (previewView === 'unseen' && event.seen) return false;
      if (previewView === 'seen' && !event.seen) return false;
      if (previewView === 'saved' && !event.saved) return false;
      if (previewView === 'applied' && event.applicationStatus !== 'applied') return false;
      if (previewCategory !== 'All' && event.category !== previewCategory) return false;
      return true;
    });
  }, [sampleEvents, previewView, previewCategory]);

  const selectedDetailEvent = useMemo(
    () => sampleEvents.find((e) => e.id === selectedDetailId) || null,
    [sampleEvents, selectedDetailId],
  );

  const handleToggleSaved = (event: AggregatedEvent) => {
    setIsModified(true);
    setSampleEvents((prev) =>
      prev.map((e) => (e.id === event.id ? { ...e, saved: !e.saved } : e)),
    );
  };

  const handleToggleSeen = (event: AggregatedEvent, markSeen: boolean) => {
    setIsModified(true);
    setSampleEvents((prev) =>
      prev.map((e) =>
        e.id === event.id
          ? { ...e, seen: markSeen, seenAt: markSeen ? Timestamp.now() : null }
          : e,
      ),
    );
  };

  const handleQuickStatus = (event: AggregatedEvent, status: ApplicationStatus) => {
    setIsModified(true);
    setSampleEvents((prev) =>
      prev.map((e) => (e.id === event.id ? { ...e, applicationStatus: status } : e)),
    );
  };

  const handleResetPreview = () => {
    setSampleEvents(buildInitialSampleEvents());
    setPreviewView('unseen');
    setPreviewCategory('All');
    setPreviewMode('cards');
    setSelectedDetailId(null);
    setIsModified(false);
  };

  return (
    <div id="top" className="min-h-screen bg-[#F8F6F1] text-[#1C1917] flex flex-col">
      {/* Strict 3-zone top bar */}
      <header className="sticky top-0 z-30 w-full bg-[#F8F6F1]/95 backdrop-blur-sm border-b border-[#E3DDD1]">
        <div className="max-w-[1200px] mx-auto px-6 sm:px-10 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-serif text-[22px] font-semibold tracking-tight text-[#1C1917] whitespace-nowrap shrink-0"
          >
            Almanac
          </a>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-7 text-sm text-[#57534E]"
          >
            <a
              href="#demo"
              className="hover:text-[#1C1917] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Demo video
            </a>
            <a
              href="#preview"
              className="hover:text-[#1C1917] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Live preview
            </a>
            <a
              href="#how-it-works"
              className="hover:text-[#1C1917] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              How it works
            </a>
            <a
              href="#devices"
              className="hover:text-[#1C1917] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Any device
            </a>
          </nav>

          <button
            type="button"
            onClick={() => void onSignIn()}
            disabled={signingIn}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="inline-flex items-center justify-center w-5 h-5 rounded-sm bg-white shrink-0">
              <GoogleMark className="w-3.5 h-3.5" />
            </span>
            <span>{signingIn ? 'Signing in…' : 'Sign in'}</span>
          </button>
        </div>
      </header>

      <main className="flex-1">
        {/* Section 1: Editorial Split Hero with Authentic Live App Window */}
        <section className="max-w-[1200px] mx-auto px-6 sm:px-10 pt-10 pb-14 lg:pt-16 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-5 flex flex-col justify-center py-1">
              <p className="text-xs font-mono text-[#78716C] tabular-nums mb-5">
                {formatTodayEdition()}
              </p>

              <h1 className="font-serif text-[clamp(2.35rem,4vw,3.5rem)] font-medium leading-[1.07] tracking-[-0.025em] text-[#1C1917]">
                Every event website you follow, in one calm dispatch.
              </h1>

              <p className="mt-5 text-base leading-[1.65] text-[#57534E] max-w-[48ch]">
                Almanac automatically scans your public calendars and login-gated portals like
                Cordy when you open the app, organizes newly posted events with picture summaries,
                and clears listings as you scroll past them.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3.5">
                <button
                  type="button"
                  onClick={() => void onSignIn()}
                  disabled={signingIn}
                  className="inline-flex items-center gap-3 px-5 py-3 min-h-[48px] text-sm font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span className="inline-flex items-center justify-center w-6 h-6 rounded-sm bg-white shrink-0">
                    <GoogleMark className="w-4 h-4" />
                  </span>
                  <span>{signingIn ? 'Opening Google Sign-In…' : 'Continue with Google'}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>

                <a
                  href="#demo"
                  className="inline-flex items-center gap-2 text-sm font-medium text-[#1C1917] hover:text-[#14532D] underline decoration-[#CFC7B7] underline-offset-4 hover:decoration-[#14532D] transition-colors whitespace-nowrap py-2"
                >
                  <Play className="w-3.5 h-3.5 fill-current text-[#14532D]" />
                  <span>Watch 3-min demo</span>
                </a>
              </div>

              {authError && (
                <p
                  role="alert"
                  className="mt-4 text-sm text-[#991B1B] bg-[#FBEFEF] border border-[#991B1B]/25 px-4 py-2.5 rounded-md max-w-md"
                >
                  {authError}
                </p>
              )}

              <div className="mt-6 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#78716C]">
                <span>Free with Google</span>
                <span aria-hidden="true">·</span>
                <span>Public &amp; login-gated sites</span>
                <span aria-hidden="true">·</span>
                <span>Synced across devices</span>
              </div>
            </div>

            {/* Right 7 Columns: Exact Live Look of the Actual Signed-In Almanac App */}
            <div className="lg:col-span-7 flex flex-col">
              <div className="flex-1 bg-[#F8F6F1] border border-[#CFC7B7] rounded-lg overflow-hidden shadow-[0_10px_30px_rgba(28,25,23,0.07)] flex flex-col">
                {/* Subtle browser window bar */}
                <div className="px-4 py-2.5 bg-[#F1EDE5] border-b border-[#E3DDD1] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5" aria-hidden="true">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#D6CFC2]" />
                    <span className="w-2.5 h-2.5 rounded-full bg-[#D6CFC2]" />
                    <span className="w-2.5 h-2.5 rounded-full bg-[#D6CFC2]" />
                  </div>
                  <span className="font-mono text-[11px] text-[#78716C] truncate">
                    almanac.ai.studio
                  </span>
                  <span className="text-[11px] text-[#57534E] whitespace-nowrap">
                    Actual app view
                  </span>
                </div>

                {/* Real Almanac App Shell (Left #F1EDE5 Sidebar + #F8F6F1 EventCard Feed) */}
                <div className="flex-1 flex min-h-0">
                  {/* Miniature faithful Sidebar matching src/components/Sidebar.tsx */}
                  <aside
                    aria-label="App sidebar preview"
                    className="hidden sm:flex w-[166px] shrink-0 flex-col bg-[#F1EDE5] border-r border-[#E3DDD1]"
                  >
                    <div className="h-11 px-4 flex items-center border-b border-[#E3DDD1]">
                      <span className="font-serif text-[16px] font-semibold tracking-tight text-[#1C1917]">
                        Almanac
                      </span>
                    </div>
                    <div className="p-2.5 space-y-4 flex-1 text-[11.5px]">
                      <div>
                        <p className="px-2 mb-1.5 text-[10px] font-medium text-[#78716C]">
                          Opportunities
                        </p>
                        <div className="space-y-0.5">
                          {[
                            { label: 'Unseen', count: counts.unseen, active: true, icon: Inbox },
                            { label: 'Seen', count: counts.seen, active: false, icon: Eye },
                            { label: 'All events', count: counts.all, active: false, icon: Layers },
                            { label: 'Saved', count: counts.saved, active: false, icon: Bookmark },
                            {
                              label: 'Applied',
                              count: counts.applied,
                              active: false,
                              icon: CheckCircle2,
                            },
                          ].map((item) => {
                            const Icon = item.icon;
                            return (
                              <div
                                key={item.label}
                                className={`flex items-center justify-between px-2 py-1.5 rounded ${
                                  item.active
                                    ? 'bg-white text-[#1C1917] font-semibold shadow-2xs'
                                    : 'text-[#57534E]'
                                }`}
                              >
                                <span className="flex items-center gap-1.5 truncate">
                                  <Icon
                                    className={`w-3.5 h-3.5 shrink-0 ${
                                      item.active ? 'text-[#14532D]' : 'text-[#78716C]'
                                    }`}
                                  />
                                  <span className="truncate">{item.label}</span>
                                </span>
                                <span
                                  className={`font-mono text-[10.5px] tabular-nums ${
                                    item.active
                                      ? 'text-[#14532D] font-semibold'
                                      : 'text-[#78716C]'
                                  }`}
                                >
                                  {item.count}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="pt-3 border-t border-[#E3DDD1]">
                        <p className="px-2 mb-1.5 text-[10px] font-medium text-[#78716C]">Manage</p>
                        <div className="space-y-0.5 text-[#57534E]">
                          <div className="flex items-center justify-between px-2 py-1.5">
                            <span className="flex items-center gap-1.5">
                              <Globe className="w-3.5 h-3.5 text-[#78716C]" />
                              <span>Websites</span>
                            </span>
                            <span className="font-mono text-[10.5px] text-[#78716C] tabular-nums">
                              5
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 px-2 py-1.5">
                            <SlidersHorizontal className="w-3.5 h-3.5 text-[#78716C]" />
                            <span>Preferences</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </aside>

                  {/* Right Workspace Area showing full-width featured EventCard + next queued item */}
                  <div className="flex-1 flex flex-col min-w-0 bg-[#F8F6F1]">
                    <div className="min-h-11 px-4 py-2 border-b border-[#E3DDD1] flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#1C1917]">Unseen</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="hidden sm:inline-flex items-center gap-1 px-2 py-1 text-[10.5px] border border-[#CFC7B7] bg-white rounded text-[#1C1917] whitespace-nowrap">
                          <RefreshCw className="w-3 h-3" />
                          <span>Check updates</span>
                        </span>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[10.5px] bg-[#14532D] text-white rounded font-medium whitespace-nowrap">
                          <Plus className="w-3 h-3" />
                          <span>Add website</span>
                        </span>
                      </div>
                    </div>

                    <div className="p-4 space-y-3 flex-1">
                      {heroEvents[0] && (
                        <EventCard
                          event={heroEvents[0]}
                          onSelect={(selected) => setSelectedDetailId(selected.id)}
                          onToggleSaved={handleToggleSaved}
                          onToggleSeen={handleToggleSeen}
                          onQuickStatus={handleQuickStatus}
                        />
                      )}

                      {heroEvents[1] && (
                        <button
                          type="button"
                          onClick={() => setSelectedDetailId(heroEvents[1].id)}
                          className="w-full text-left bg-white border border-[#E3DDD1] hover:border-[#CFC7B7] rounded-lg px-3.5 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={
                                heroEvents[1].imageUrl ||
                                getCategoryCoverImage(heroEvents[1].category)
                              }
                              alt={heroEvents[1].title}
                              referrerPolicy="no-referrer"
                              className="w-12 h-9 rounded object-cover border border-[#E3DDD1] shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-[11px] text-[#14532D] font-medium truncate">
                                {heroEvents[1].category} · {heroEvents[1].sourceName}
                              </p>
                              <p className="font-serif text-sm font-medium text-[#1C1917] truncate">
                                {heroEvents[1].title}
                              </p>
                            </div>
                          </div>
                          <span className="font-mono text-[11px] text-[#78716C] whitespace-nowrap shrink-0">
                            Details →
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
              <p className="mt-2.5 text-xs text-[#78716C] flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <span>
                  Live preview of Almanac&apos;s actual cards—try Bookmark, Mark seen, or Details
                  above.
                </span>
                <a
                  href="#preview"
                  className="text-[#14532D] font-medium hover:underline whitespace-nowrap shrink-0"
                >
                  Open full sandbox ↓
                </a>
              </p>
            </div>
          </div>

          {/* Full-width 4-column quiet capability strip below the split hero */}
          <div className="mt-14 pt-8 border-t border-[#E3DDD1] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            <div>
              <p className="font-mono text-xs text-[#14532D] tabular-nums">Auto-refresh on open</p>
              <p className="mt-1.5 text-sm text-[#57534E] leading-relaxed">
                Scans your tracked pages automatically every time you open and sign in.
              </p>
            </div>
            <div>
              <p className="font-mono text-xs text-[#14532D] tabular-nums">Public &amp; login-gated</p>
              <p className="mt-1.5 text-sm text-[#57534E] leading-relaxed">
                Track open calendars alongside multiple login-protected sites like Cordy.
              </p>
            </div>
            <div>
              <p className="font-mono text-xs text-[#14532D] tabular-nums">Unseen · Seen · All</p>
              <p className="mt-1.5 text-sm text-[#57534E] leading-relaxed">
                Focus on new listings, inspect every event in one directory, or revisit history.
              </p>
            </div>
            <div>
              <p className="font-mono text-xs text-[#14532D] tabular-nums">Any device</p>
              <p className="mt-1.5 text-sm text-[#57534E] leading-relaxed">
                Installable web app synced privately to your Google account with offline access.
              </p>
            </div>
          </div>
        </section>

        {/* Section 2: 3-Minute Clear Walkthrough Demo Video */}
        <section
          id="demo"
          className="border-t border-[#E3DDD1] bg-[#F1EDE5]/70 scroll-mt-16"
        >
          <div className="max-w-[1200px] mx-auto px-6 sm:px-10 py-14 lg:py-20">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
              <div>
                <p className="font-mono text-xs text-[#14532D] mb-2">
                  3-minute walkthrough · Public &amp; login-gated websites
                </p>
                <h2 className="font-serif text-[clamp(1.75rem,3vw,2.4rem)] font-medium tracking-[-0.015em] text-[#1C1917] max-w-xl">
                  Watch how Almanac works from setup to daily reading.
                </h2>
              </div>
              <p className="text-sm text-[#57534E] max-w-md leading-relaxed">
                A complete 3:00 guided video showing how to add public event websites, connect
                multiple login-gated portals like Cordy, and navigate your daily feed—with captions
                and optional voice narration.
              </p>
            </div>

            <AlmanacDemoPlayer onSignIn={onSignIn} signingIn={signingIn} />
          </div>
        </section>

        {/* Section 3: Interactive Full App Sandbox (Exact EventCard & EventRow UI) */}
        <section id="preview" className="border-t border-[#E3DDD1] scroll-mt-16">
          <div className="max-w-[1200px] mx-auto px-6 sm:px-10 py-14 lg:py-20">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
              <div>
                <p className="font-mono text-xs text-[#14532D] mb-2">Interactive app preview</p>
                <h2 className="font-serif text-[clamp(1.75rem,3vw,2.35rem)] font-medium tracking-[-0.015em] text-[#1C1917] max-w-xl">
                  Try the actual interface before signing in.
                </h2>
              </div>
              <p className="text-sm text-[#57534E] max-w-md leading-relaxed">
                Every card, sidebar tab, and filter below uses the exact same components you see
                after signing in. Click between Cards and List, filter topics, or open Details.
              </p>
            </div>

            {/* Faithful Almanac Workspace Frame */}
            <div className="border border-[#E3DDD1] rounded-lg overflow-hidden bg-[#F8F6F1] flex flex-col lg:flex-row">
              {/* Left Sidebar Navigation matching src/components/Sidebar.tsx */}
              <aside className="lg:w-[228px] shrink-0 bg-[#F1EDE5] border-b lg:border-b-0 lg:border-r border-[#E3DDD1] p-3 lg:p-4 flex flex-col justify-between">
                <div>
                  <p className="hidden lg:block font-serif text-lg font-semibold text-[#1C1917] px-2.5 pb-3 mb-3 border-b border-[#E3DDD1]">
                    Almanac
                  </p>
                  <p className="hidden lg:block px-2.5 mb-2 text-xs font-medium text-[#78716C]">
                    Opportunities
                  </p>
                  <div
                    role="tablist"
                    aria-label="Preview opportunity views"
                    className="flex lg:flex-col gap-1 overflow-x-auto"
                  >
                    {(
                      [
                        { id: 'unseen', label: 'Unseen', count: counts.unseen, icon: Inbox },
                        { id: 'seen', label: 'Seen', count: counts.seen, icon: Eye },
                        { id: 'all', label: 'All events', count: counts.all, icon: Layers },
                        { id: 'saved', label: 'Saved', count: counts.saved, icon: Bookmark },
                        {
                          id: 'applied',
                          label: 'Applied',
                          count: counts.applied,
                          icon: CheckCircle2,
                        },
                      ] as const
                    ).map((item) => {
                      const Icon = item.icon;
                      const active = previewView === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setPreviewView(item.id)}
                          className={`flex items-center justify-between gap-2 px-3 py-2 text-xs sm:text-sm rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            active
                              ? 'bg-white text-[#1C1917] font-semibold shadow-2xs'
                              : 'text-[#57534E] hover:text-[#1C1917] hover:bg-[#E8E2D6]/60 font-medium'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <Icon
                              className={`w-4 h-4 shrink-0 ${
                                active ? 'text-[#14532D]' : 'text-[#78716C]'
                              }`}
                            />
                            <span>{item.label}</span>
                          </span>
                          <span
                            className={`font-mono text-xs tabular-nums ${
                              item.id === 'unseen' && item.count > 0
                                ? 'text-[#14532D] font-semibold'
                                : 'text-[#78716C]'
                            }`}
                          >
                            {item.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="hidden lg:block pt-4 mt-4 border-t border-[#E3DDD1] text-xs text-[#78716C] px-2">
                  <p>Interactive sample data. Sign in to connect your real websites.</p>
                </div>
              </aside>

              {/* Main Feed Canvas */}
              <div className="flex-1 min-w-0 flex flex-col">
                {/* Category filters + Cards/List view switcher */}
                <div className="px-5 sm:px-6 py-4 bg-white border-b border-[#E3DDD1] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {PREVIEW_CATEGORIES.map((category) => {
                      const selected = previewCategory === category;
                      return (
                        <button
                          key={category}
                          type="button"
                          onClick={() => setPreviewCategory(category)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            selected
                              ? 'bg-[#14532D] text-white'
                              : 'text-[#57534E] hover:text-[#1C1917] hover:bg-[#F1EDE5]'
                          }`}
                        >
                          {category}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isModified && (
                      <button
                        type="button"
                        onClick={handleResetPreview}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#78716C] hover:text-[#1C1917] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset</span>
                      </button>
                    )}

                    <div className="inline-flex items-center p-0.5 bg-[#F1EDE5] border border-[#E3DDD1] rounded-md">
                      <button
                        type="button"
                        onClick={() => setPreviewMode('cards')}
                        aria-pressed={previewMode === 'cards'}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                          previewMode === 'cards'
                            ? 'bg-white text-[#1C1917] shadow-2xs'
                            : 'text-[#57534E] hover:text-[#1C1917]'
                        }`}
                      >
                        <LayoutGrid className="w-3.5 h-3.5" />
                        <span>Cards</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewMode('list')}
                        aria-pressed={previewMode === 'list'}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                          previewMode === 'list'
                            ? 'bg-white text-[#1C1917] shadow-2xs'
                            : 'text-[#57534E] hover:text-[#1C1917]'
                        }`}
                      >
                        <List className="w-3.5 h-3.5" />
                        <span>List</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Rendered Actual EventCard Grid or EventRow List */}
                <div className="p-5 sm:p-6 flex-1">
                  {visiblePreviewEvents.length > 0 ? (
                    previewMode === 'cards' ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                        {visiblePreviewEvents.map((event) => (
                          <EventCard
                            key={event.id}
                            event={event}
                            isArchiveView={previewView === 'seen'}
                            onSelect={(selected) => setSelectedDetailId(selected.id)}
                            onToggleSaved={handleToggleSaved}
                            onToggleSeen={handleToggleSeen}
                            onQuickStatus={handleQuickStatus}
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-3.5">
                        {visiblePreviewEvents.map((event) => (
                          <EventRow
                            key={event.id}
                            event={event}
                            isArchiveView={previewView === 'seen'}
                            onSelect={(selected) => setSelectedDetailId(selected.id)}
                            onToggleSaved={handleToggleSaved}
                            onToggleSeen={handleToggleSeen}
                            onQuickStatus={handleQuickStatus}
                          />
                        ))}
                      </div>
                    )
                  ) : (
                    <div className="py-12 text-center">
                      <p className="font-serif text-xl text-[#1C1917]">
                        {previewView === 'unseen'
                          ? 'All caught up in Unseen.'
                          : 'No sample events in this view.'}
                      </p>
                      <p className="mt-1.5 text-sm text-[#57534E]">
                        Switch to All events or Seen in the sidebar, or reset the sample.
                      </p>
                      <button
                        type="button"
                        onClick={handleResetPreview}
                        className="mt-4 px-4 py-2 text-xs font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] transition-colors cursor-pointer"
                      >
                        Reset sample feed
                      </button>
                    </div>
                  )}
                </div>

                {/* Preview footer prompt */}
                <div className="px-5 sm:px-6 py-3.5 border-t border-[#E3DDD1] bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs text-[#57534E]">
                    Like how clean this feels? Sign in to add your own public and login-gated
                    websites.
                  </p>
                  <button
                    type="button"
                    onClick={() => void onSignIn()}
                    disabled={signingIn}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#14532D] hover:text-[#0F3F22] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Start with your own sources</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 4: Asymmetric Editorial Capabilities Grid (Faithful Sources UI Preview) */}
        <section
          id="how-it-works"
          className="border-t border-[#E3DDD1] bg-[#F1EDE5]/50 scroll-mt-16"
        >
          <div className="max-w-[1200px] mx-auto px-6 sm:px-10 py-14 lg:py-20">
            <div className="max-w-2xl mb-10">
              <p className="font-mono text-xs text-[#14532D] mb-2">How Almanac works</p>
              <h2 className="font-serif text-[clamp(1.75rem,3vw,2.4rem)] font-medium tracking-[-0.015em] text-[#1C1917]">
                Designed to replace twenty tabs with a two-minute check-in.
              </h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Block 01 (7 cols) — Real Monitored Websites Table Preview */}
              <div
                id="sources"
                className="lg:col-span-7 bg-white border border-[#E3DDD1] rounded-lg p-7 sm:p-8 flex flex-col justify-between scroll-mt-20"
              >
                <div>
                  <p className="font-mono text-xs text-[#14532D] tabular-nums mb-3">01.</p>
                  <h3 className="font-serif text-2xl font-medium text-[#1C1917]">
                    Public calendars and login-gated portals, synced together
                  </h3>
                  <p className="mt-3 text-sm sm:text-[15px] text-[#57534E] leading-relaxed max-w-xl">
                    Add open URLs like university schedules, hackathon hubs, or museum calendars—and
                    connect as many member-only sites (such as Cordy or Google-signed-in portals) as
                    you follow. Once connected, Almanac remembers each encrypted session so you
                    don&apos;t have to sign in daily.
                  </p>
                </div>

                {/* Faithful miniature of SourcesView.tsx */}
                <div className="mt-6 border border-[#E3DDD1] rounded-md overflow-hidden bg-[#FAF8F4]">
                  <div className="px-4 py-2.5 border-b border-[#E3DDD1] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-3 text-[#57534E]">
                      <span className="font-medium text-[#1C1917]">All 5</span>
                      <span>Public 3</span>
                      <span>Login-gated 2</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#ECF2EE] text-[#14532D] border border-[#14532D]/25 font-medium">
                        <Lock className="w-2.5 h-2.5" />
                        <span>Sync logged-in sites</span>
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#14532D] text-white font-medium">
                        <Plus className="w-2.5 h-2.5" />
                        <span>Add website</span>
                      </span>
                    </div>
                  </div>
                  <div className="divide-y divide-[#E3DDD1] bg-white text-xs">
                    {[
                      {
                        name: 'Cordy',
                        meta: 'app.cordy.sg · Login-gated · Auto-sync connected',
                        events: '9 events',
                        locked: true,
                      },
                      {
                        name: 'Devpost Hackathons',
                        meta: 'devpost.com · Public · Auto-checks on open',
                        events: '14 events',
                        locked: false,
                      },
                      {
                        name: 'Campus Career & Events Hub',
                        meta: 'portal.university.edu · Login-gated · Auto-sync connected',
                        events: '7 events',
                        locked: true,
                      },
                    ].map((row) => (
                      <div
                        key={row.name}
                        className="px-4 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[#1C1917] flex items-center gap-1.5 truncate">
                            {row.locked ? (
                              <Lock className="w-3 h-3 text-[#14532D] shrink-0" />
                            ) : (
                              <Globe className="w-3 h-3 text-[#78716C] shrink-0" />
                            )}
                            <span className="truncate">{row.name}</span>
                          </p>
                          <p className="text-[11px] text-[#78716C] truncate mt-0.5">{row.meta}</p>
                        </div>
                        <span className="font-mono text-[11px] text-[#57534E] tabular-nums whitespace-nowrap shrink-0">
                          {row.events}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Block 02 (5 cols) — Auto-scan on open */}
              <div className="lg:col-span-5 bg-white border border-[#E3DDD1] rounded-lg p-7 sm:p-8 flex flex-col justify-between">
                <div>
                  <p className="font-mono text-xs text-[#14532D] tabular-nums mb-3">02.</p>
                  <h3 className="font-serif text-2xl font-medium text-[#1C1917]">
                    Automatic refresh whenever you arrive
                  </h3>
                  <p className="mt-3 text-sm sm:text-[15px] text-[#57534E] leading-relaxed">
                    No need to remember manual refreshes. Open Almanac, sign in, and your sources
                    check in parallel—extracting dates, formats, summaries, and registration
                    deadlines automatically.
                  </p>
                </div>

                <ol className="mt-7 pt-6 border-t border-[#E3DDD1] space-y-3.5 text-sm">
                  <li className="flex items-baseline gap-3">
                    <span className="font-mono text-xs text-[#14532D] tabular-nums shrink-0">
                      Step 1
                    </span>
                    <span className="text-[#57534E]">Open Almanac on your phone or laptop</span>
                  </li>
                  <li className="flex items-baseline gap-3">
                    <span className="font-mono text-xs text-[#14532D] tabular-nums shrink-0">
                      Step 2
                    </span>
                    <span className="text-[#57534E]">
                      AI reads newly posted listings from your sites
                    </span>
                  </li>
                  <li className="flex items-baseline gap-3">
                    <span className="font-mono text-xs text-[#14532D] tabular-nums shrink-0">
                      Step 3
                    </span>
                    <span className="text-[#57534E]">
                      Duplicates are skipped; only fresh events surface
                    </span>
                  </li>
                </ol>
              </div>

              {/* Block 03 (5 cols) — Calm navigation & scroll tracking */}
              <div className="lg:col-span-5 bg-white border border-[#E3DDD1] rounded-lg p-7 sm:p-8 flex flex-col justify-between">
                <div>
                  <p className="font-mono text-xs text-[#14532D] tabular-nums mb-3">03.</p>
                  <h3 className="font-serif text-2xl font-medium text-[#1C1917]">
                    Clear boundaries between Unseen, Seen, and All
                  </h3>
                  <p className="mt-3 text-sm sm:text-[15px] text-[#57534E] leading-relaxed">
                    As you scroll past events in Unseen, they gently mark themselves read without
                    jumping the page. Need the complete picture? Switch to All events or search your
                    Seen archive anytime.
                  </p>
                </div>

                <div className="mt-7 pt-6 border-t border-[#E3DDD1] grid grid-cols-3 gap-4 text-xs">
                  <div>
                    <p className="font-medium text-[#1C1917]">Unseen</p>
                    <p className="mt-1 text-[#78716C] leading-snug">Only new announcements</p>
                  </div>
                  <div>
                    <p className="font-medium text-[#1C1917]">All events</p>
                    <p className="mt-1 text-[#78716C] leading-snug">Full directory &amp; filters</p>
                  </div>
                  <div>
                    <p className="font-medium text-[#1C1917]">Saved</p>
                    <p className="mt-1 text-[#78716C] leading-snug">Shortlist &amp; notes</p>
                  </div>
                </div>
              </div>

              {/* Block 04 (7 cols) — Cross-device & PWA install */}
              <div
                id="devices"
                className="lg:col-span-7 bg-white border border-[#E3DDD1] rounded-lg p-7 sm:p-8 flex flex-col justify-between scroll-mt-20"
              >
                <div>
                  <p className="font-mono text-xs text-[#14532D] tabular-nums mb-3">04.</p>
                  <h3 className="font-serif text-2xl font-medium text-[#1C1917]">
                    Works seamlessly across phone, tablet, and desktop
                  </h3>
                  <p className="mt-3 text-sm sm:text-[15px] text-[#57534E] leading-relaxed max-w-xl">
                    Your sources, interest filters, saved notes, and read history stay privately
                    synced to your Google account. Check new events on your morning commute and pick
                    up right where you left off at your desk—even with spotty connectivity.
                  </p>
                </div>

                <div className="mt-7 pt-6 border-t border-[#E3DDD1] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="text-xs text-[#57534E]">
                    <p className="text-sm font-medium text-[#1C1917]">
                      {isInstalled
                        ? 'Almanac is installed on this device'
                        : 'Installable as a full-screen web app'}
                    </p>
                    <p className="mt-1 text-[#78716C]">
                      {isInstalled
                        ? 'Sign in with Google to open your synced feed.'
                        : 'Add Almanac to your Home Screen or desktop for one-tap access.'}
                    </p>
                  </div>

                  {canPrompt && !isInstalled && (
                    <button
                      type="button"
                      onClick={() => void promptInstall()}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium border border-[#14532D]/35 text-[#14532D] bg-[#ECF2EE] hover:bg-[#DFEAE3] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isIOS && !canInstallNative ? 'How to install' : 'Install app'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 5: Calm Closing Conversion Band */}
        <section className="border-t border-[#E3DDD1] bg-[#F1EDE5]">
          <div className="max-w-[1200px] mx-auto px-6 sm:px-10 py-14 lg:py-20">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-8">
              <div className="max-w-xl">
                <h2 className="font-serif text-[clamp(1.85rem,3.2vw,2.6rem)] font-medium leading-[1.12] tracking-[-0.02em] text-[#1C1917]">
                  Ready for a quieter way to keep up with events?
                </h2>
                <p className="mt-3 text-sm sm:text-base text-[#57534E] leading-relaxed">
                  Sign in with Google, pick from ready-made starter calendars or paste your own
                  links, and Almanac will start watching right away.
                </p>
                <p className="mt-4 text-xs text-[#78716C]">
                  Starter sources included: Devpost · Linux Foundation · Opportunity Desk · SFMOMA ·
                  Stanford Events · plus any custom or login-gated URL
                </p>
              </div>

              <div className="shrink-0">
                <button
                  type="button"
                  onClick={() => void onSignIn()}
                  disabled={signingIn}
                  className="inline-flex items-center gap-3 px-6 py-3.5 min-h-[50px] text-sm font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span className="inline-flex items-center justify-center w-6 h-6 rounded-sm bg-white shrink-0">
                    <GoogleMark className="w-4 h-4" />
                  </span>
                  <span>{signingIn ? 'Opening Google Sign-In…' : 'Continue with Google'}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-[#E3DDD1] bg-[#F8F6F1]">
        <div className="max-w-[1200px] mx-auto px-6 sm:px-10 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[#78716C]">
          <span>Almanac · Daily Event Dispatch</span>
          <span>Private per-account sync via Google</span>
        </div>
      </footer>

      {/* Sample Event Detail Drawer (when clicking any preview card or Details button) */}
      {selectedDetailEvent && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#1C1917]/35 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-detail-title"
          onClick={() => setSelectedDetailId(null)}
        >
          <div
            className="w-full max-w-md bg-[#F8F6F1] border-l border-[#E3DDD1] h-full overflow-y-auto p-6 flex flex-col justify-between shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E3DDD1]">
                <div className="text-xs text-[#78716C]">
                  <span className="font-medium text-[#14532D]">{selectedDetailEvent.category}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{selectedDetailEvent.sourceName}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDetailId(null)}
                  aria-label="Close event preview"
                  className="p-1 text-[#57534E] hover:text-[#1C1917] rounded-md cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-4 aspect-[16/10] w-full rounded-md overflow-hidden border border-[#E3DDD1] bg-[#F1EDE5]">
                <img
                  src={selectedDetailEvent.imageUrl || getCategoryCoverImage(selectedDetailEvent.category)}
                  alt={selectedDetailEvent.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>

              <h3
                id="preview-detail-title"
                className="mt-4 font-serif text-2xl font-medium text-[#1C1917] leading-snug"
              >
                {selectedDetailEvent.title}
              </h3>

              <p className="mt-3 text-sm text-[#57534E] leading-relaxed">
                {selectedDetailEvent.summary}
              </p>

              <dl className="mt-5 pt-4 border-t border-[#E3DDD1] space-y-2.5 text-xs">
                <div className="flex items-center gap-2.5">
                  <Calendar className="w-4 h-4 text-[#78716C] shrink-0" />
                  <span className="font-mono text-[#1C1917]">
                    {selectedDetailEvent.dateDisplay}
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <MapPin className="w-4 h-4 text-[#78716C] shrink-0" />
                  <span className="text-[#57534E]">{selectedDetailEvent.location}</span>
                </div>
                {selectedDetailEvent.deadlineDisplay && (
                  <div className="flex items-center gap-2.5">
                    <Clock className="w-4 h-4 text-[#92400E] shrink-0" />
                    <span className="font-mono text-[#92400E] font-medium">
                      Deadline: {selectedDetailEvent.deadlineDisplay}
                    </span>
                  </div>
                )}
              </dl>
            </div>

            <div className="mt-6 pt-4 border-t border-[#E3DDD1] space-y-3">
              <p className="text-xs text-[#78716C]">
                This is a sample event preview. Sign in to save personal notes and open real
                registration links from your tracked sites.
              </p>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => handleToggleSaved(selectedDetailEvent)}
                  className="px-3.5 py-2 text-xs font-medium border border-[#E3DDD1] bg-white text-[#1C1917] rounded-md hover:border-[#CFC7B7] cursor-pointer"
                >
                  {selectedDetailEvent.saved ? 'Saved in shortlist' : 'Save to shortlist'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDetailId(null);
                    void onSignIn();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] cursor-pointer"
                >
                  <span>Sign in with Google</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* iOS Add-to-Home-Screen guidance dialog when requested */}
      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-[#1C1917]/40 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cover-ios-install-title"
        >
          <div className="w-full max-w-sm bg-[#F8F6F1] border border-[#E3DDD1] rounded-lg shadow-xl p-6 text-[#1C1917]">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-mono text-[#78716C]">iPhone &amp; iPad</p>
                <h3 id="cover-ios-install-title" className="mt-1 font-serif text-xl font-medium">
                  Add Almanac to Home Screen
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close install instructions"
                className="p-1.5 text-[#78716C] hover:text-[#1C1917] rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ol className="mt-4 space-y-3 text-sm text-[#57534E]">
              <li className="flex items-start gap-2.5">
                <span className="font-mono text-xs text-[#14532D] font-semibold mt-0.5">1.</span>
                <span>
                  Tap the <Share className="inline w-3.5 h-3.5 mx-0.5 text-[#1C1917]" />{' '}
                  <strong className="text-[#1C1917] font-medium">Share</strong> button in
                  Safari&apos;s toolbar.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="font-mono text-xs text-[#14532D] font-semibold mt-0.5">2.</span>
                <span>
                  Scroll down and tap{' '}
                  <strong className="text-[#1C1917] font-medium">Add to Home Screen</strong>.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="font-mono text-xs text-[#14532D] font-semibold mt-0.5">3.</span>
                <span>
                  Tap <strong className="text-[#1C1917] font-medium">Add</strong> to open Almanac
                  in full screen anytime.
                </span>
              </li>
            </ol>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="px-4 py-2 text-xs font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] transition-colors cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
