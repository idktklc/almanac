import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Eye,
  Globe,
  Inbox,
  Layers,
  Lock,
  MapPin,
  Maximize2,
  Minimize2,
  MousePointerClick,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Subtitles,
  Tag,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CATEGORY_COVER_IMAGES } from '../lib/constants';

interface AlmanacDemoPlayerProps {
  onSignIn: () => Promise<void>;
  signingIn: boolean;
}

const TOTAL_DURATION = 180; // Exact 3:00 (180 seconds) walkthrough

interface DemoChapter {
  id: string;
  number: string;
  title: string;
  shortTitle: string;
  start: number;
  end: number;
}

interface DemoBeat {
  start: number;
  end: number;
  chapterId: string;
  scene:
    | 'intro-overview'
    | 'public-sources-list'
    | 'public-add-modal'
    | 'public-scan-result'
    | 'login-devtools-inspect'
    | 'login-devtools-network'
    | 'login-devtools-copy'
    | 'login-curl-paste'
    | 'login-multi-connected'
    | 'auto-scan-open'
    | 'feed-scroll-seen'
    | 'feed-tabs-details'
    | 'cross-device-outro';
  stepProgress?: number;
  caption: string;
}

const CHAPTERS: DemoChapter[] = [
  {
    id: 'overview',
    number: '01',
    title: 'What Almanac does',
    shortTitle: 'Overview',
    start: 0,
    end: 22,
  },
  {
    id: 'public',
    number: '02',
    title: 'Adding public event websites',
    shortTitle: 'Public sites',
    start: 22,
    end: 54,
  },
  {
    id: 'login-gated',
    number: '03',
    title: 'Login-gated sites: Inspect & Copy cURL',
    shortTitle: 'Login-gated sites',
    start: 54,
    end: 114,
  },
  {
    id: 'autoscan',
    number: '04',
    title: 'Automatic refresh when you sign in',
    shortTitle: 'Auto-scan',
    start: 114,
    end: 134,
  },
  {
    id: 'navigation',
    number: '05',
    title: 'Unseen, Seen, All events & Saved',
    shortTitle: 'Daily feed',
    start: 134,
    end: 162,
  },
  {
    id: 'devices',
    number: '06',
    title: 'Any device & getting started',
    shortTitle: 'Any device',
    start: 162,
    end: 180,
  },
];

const BEATS: DemoBeat[] = [
  {
    start: 0,
    end: 11,
    chapterId: 'overview',
    scene: 'intro-overview',
    caption:
      'Welcome to Almanac—your personal daily event dispatch that watches every event website you care about and gathers newly announced listings into one calm feed.',
  },
  {
    start: 11,
    end: 22,
    chapterId: 'overview',
    scene: 'intro-overview',
    stepProgress: 1,
    caption:
      'Instead of checking dozens of conference pages, university calendars, and member portals every week, Almanac extracts dates, locations, deadlines, and apply links automatically.',
  },
  {
    start: 22,
    end: 32,
    chapterId: 'public',
    scene: 'public-sources-list',
    caption:
      'Let’s start with public event websites. Open Websites in the left sidebar to manage all of your tracked sources in one place.',
  },
  {
    start: 32,
    end: 44,
    chapterId: 'public',
    scene: 'public-add-modal',
    caption:
      'Click "Add website", paste any public URL—such as Devpost, Linux Foundation, or SFMOMA—or pick a starter calendar, then click "Add & scan now".',
  },
  {
    start: 44,
    end: 54,
    chapterId: 'public',
    scene: 'public-scan-result',
    caption:
      'Almanac reads the live page with AI, extracts each event’s picture summary, date, fee, and registration deadline, and files it into your Unseen feed.',
  },
  {
    start: 54,
    end: 68,
    chapterId: 'login-gated',
    scene: 'login-devtools-inspect',
    caption:
      'Now for login-gated sites behind Google Sign-In, like Cordy. First, open Cordy in your browser and sign in normally. Then right-click anywhere on the events page and choose Inspect (or press F12).',
  },
  {
    start: 68,
    end: 82,
    chapterId: 'login-gated',
    scene: 'login-devtools-network',
    caption:
      'In DevTools, click the Network tab, click the Doc filter, and reload the page. Make sure the row has Type "document" and shows your events page in Preview. (For sites that load events separately via an API, you can also check Fetch/XHR.)',
  },
  {
    start: 82,
    end: 94,
    chapterId: 'login-gated',
    scene: 'login-devtools-copy',
    caption:
      'Right-click that document request, hover over Copy, and click "Copy as cURL (bash)". This copies the page link together with your signed-in session cookie in one click.',
  },
  {
    start: 94,
    end: 105,
    chapterId: 'login-gated',
    scene: 'login-curl-paste',
    caption:
      'Switch back to Almanac, click "Sync logged-in sites", and paste the cURL request. Almanac auto-fills the website URL, encrypts your session with AES-256, and scans immediately.',
  },
  {
    start: 105,
    end: 114,
    chapterId: 'login-gated',
    scene: 'login-multi-connected',
    caption:
      'Click "Connect & add another" to sync as many login-gated portals as you need—or use the Browser Clipper or Screenshots tabs anytime. All synced portals appear under Login-gated.',
  },
  {
    start: 114,
    end: 124,
    chapterId: 'autoscan',
    scene: 'auto-scan-open',
    caption:
      'Once connected, you never need manual daily sign-ins. Every time you open Almanac and log in, it automatically scans both public and login-gated websites in parallel.',
  },
  {
    start: 124,
    end: 134,
    chapterId: 'autoscan',
    scene: 'auto-scan-open',
    stepProgress: 1,
    caption:
      'Already-seen listings are skipped automatically, so only genuinely new events surface at the top of your Unseen feed.',
  },
  {
    start: 134,
    end: 148,
    chapterId: 'navigation',
    scene: 'feed-scroll-seen',
    caption:
      'As you scroll past event cards in Unseen, they gently soften as "Seen on scroll" without jumping your place—and you can always click "Keep unseen" to undo.',
  },
  {
    start: 148,
    end: 162,
    chapterId: 'navigation',
    scene: 'feed-tabs-details',
    caption:
      'Use the left sidebar to switch cleanly between Unseen, Seen, All events, Saved, and Applied. Click any card for full details, personal notes, and the direct Apply link.',
  },
  {
    start: 162,
    end: 171,
    chapterId: 'devices',
    scene: 'cross-device-outro',
    caption:
      'Everything syncs privately to your Google account across desktop, tablet, and phone—and you can install Almanac to your Home Screen for one-tap offline reading.',
  },
  {
    start: 171,
    end: 180,
    chapterId: 'devices',
    scene: 'cross-device-outro',
    stepProgress: 1,
    caption:
      'Ready to try it? Click Continue with Google to connect your public calendars and login-gated portals in under a minute.',
  },
];

function formatClock(sec: number): string {
  const clamped = Math.max(0, Math.min(TOTAL_DURATION, Math.floor(sec)));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getActiveBeat(time: number): DemoBeat {
  for (let i = BEATS.length - 1; i >= 0; i--) {
    if (time >= BEATS[i].start) return BEATS[i];
  }
  return BEATS[0];
}

function getActiveChapter(time: number): DemoChapter {
  for (let i = CHAPTERS.length - 1; i >= 0; i--) {
    if (time >= CHAPTERS[i].start) return CHAPTERS[i];
  }
  return CHAPTERS[0];
}

/** Faithful compact sidebar inside the 16:9 demo video stage */
function StageSidebar({
  active,
  unseenCount = 4,
  seenCount = 12,
  allCount = 16,
  savedCount = 2,
  sourcesCount = 5,
}: {
  active: 'unseen' | 'seen' | 'all' | 'saved' | 'applied' | 'sources';
  unseenCount?: number;
  seenCount?: number;
  allCount?: number;
  savedCount?: number;
  sourcesCount?: number;
}) {
  const opp = [
    { id: 'unseen', label: 'Unseen', count: unseenCount, icon: Inbox },
    { id: 'seen', label: 'Seen', count: seenCount, icon: Eye },
    { id: 'all', label: 'All events', count: allCount, icon: Layers },
    { id: 'saved', label: 'Saved', count: savedCount, icon: Bookmark },
    { id: 'applied', label: 'Applied', count: 1, icon: CheckCircle2 },
  ] as const;

  return (
    <div className="hidden sm:flex w-[162px] md:w-[184px] shrink-0 flex-col bg-[#F1EDE5] border-r border-[#E3DDD1] text-[#1C1917] select-none">
      <div className="h-11 px-4 flex items-center border-b border-[#E3DDD1]">
        <span className="font-serif text-[16px] font-semibold tracking-tight">Almanac</span>
      </div>
      <div className="flex-1 p-2.5 space-y-4 overflow-hidden">
        <div>
          <p className="px-2 mb-1.5 text-[10px] font-medium text-[#78716C]">Opportunities</p>
          <div className="space-y-0.5">
            {opp.map((item) => {
              const Icon = item.icon;
              const isAct = active === item.id;
              return (
                <div
                  key={item.id}
                  className={`flex items-center justify-between px-2 py-1.5 text-[11px] rounded transition-colors ${
                    isAct ? 'bg-white text-[#1C1917] font-semibold shadow-2xs' : 'text-[#57534E]'
                  }`}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <Icon
                      className={`w-3 h-3 shrink-0 ${isAct ? 'text-[#14532D]' : 'text-[#78716C]'}`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span
                    className={`font-mono text-[10px] tabular-nums ${
                      item.id === 'unseen' && item.count > 0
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
          <div className="space-y-0.5">
            <div
              className={`flex items-center justify-between px-2 py-1.5 text-[11px] rounded ${
                active === 'sources'
                  ? 'bg-white text-[#1C1917] font-semibold shadow-2xs'
                  : 'text-[#57534E]'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Globe
                  className={`w-3 h-3 ${active === 'sources' ? 'text-[#14532D]' : 'text-[#78716C]'}`}
                />
                <span>Websites</span>
              </span>
              <span className="font-mono text-[10px] text-[#78716C] tabular-nums">
                {sourcesCount}
              </span>
            </div>
            <div className="flex items-center gap-1.5 px-2 py-1.5 text-[11px] text-[#57534E]">
              <SlidersHorizontal className="w-3 h-3 text-[#78716C]" />
              <span>Preferences</span>
            </div>
          </div>
        </div>
      </div>
      <div className="px-3 py-2 border-t border-[#E3DDD1] flex items-center gap-2">
        <div className="w-5 h-5 rounded-full bg-[#14532D] text-white text-[9px] font-medium flex items-center justify-center shrink-0">
          AL
        </div>
        <div className="min-w-0">
          <p className="text-[10px] font-medium truncate">Alex Lin</p>
          <p className="text-[9px] text-[#78716C] truncate">alex@gmail.com</p>
        </div>
      </div>
    </div>
  );
}

/** Faithful miniature EventCard matching src/components/EventCard.tsx */
function StageEventCard({
  image,
  source,
  deadline,
  urgent = false,
  category,
  title,
  date,
  location,
  cost,
  saved = false,
  seenOnScroll = false,
  highlighted = false,
}: {
  image: string;
  source: string;
  deadline?: string;
  urgent?: boolean;
  category: string;
  title: string;
  date: string;
  location: string;
  cost?: string;
  saved?: boolean;
  seenOnScroll?: boolean;
  highlighted?: boolean;
}) {
  return (
    <div
      className={`flex flex-col bg-white border rounded-md overflow-hidden transition-all duration-500 ${
        highlighted ? 'border-[#14532D] ring-2 ring-[#14532D]/20' : 'border-[#E3DDD1]'
      } ${seenOnScroll ? 'opacity-50' : 'opacity-100'}`}
    >
      <div className="relative aspect-[16/9] w-full bg-[#F1EDE5] overflow-hidden">
        <img
          src={image}
          alt={title}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#1C1917]/80 via-[#1C1917]/30 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 px-2.5 py-2 flex items-end justify-between gap-2 text-[10px] text-white">
          <span className="truncate font-medium">{source}</span>
          {deadline && (
            <span
              className={`font-mono text-[9.5px] tabular-nums shrink-0 ${
                urgent ? 'text-[#FDE68A] font-medium' : 'text-white/90'
              }`}
            >
              {deadline}
            </span>
          )}
        </div>
        <div
          className={`absolute top-2 right-2 w-6 h-6 rounded flex items-center justify-center border ${
            saved
              ? 'bg-[#14532D] text-white border-[#14532D]'
              : 'bg-white/90 text-[#1C1917] border-[#E3DDD1]'
          }`}
        >
          <Bookmark className={`w-3 h-3 ${saved ? 'fill-current' : ''}`} />
        </div>
        {seenOnScroll && (
          <div className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-[#1C1917]/80 text-white text-[9.5px] font-medium">
            Seen on scroll
          </div>
        )}
      </div>
      <div className="p-3 flex-1 flex flex-col">
        <div className="flex items-center justify-between gap-2 text-[10px] text-[#78716C] mb-1">
          <span className="font-medium text-[#14532D] truncate">{category}</span>
          <span className="font-mono text-[9.5px] shrink-0">Added just now</span>
        </div>
        <p className="font-serif text-[13px] font-medium text-[#1C1917] leading-snug line-clamp-2">
          {title}
        </p>
        <div className="mt-2 pt-2 border-t border-[#E3DDD1] space-y-1 text-[10px] text-[#57534E]">
          <div className="flex items-center gap-1.5">
            <Calendar className="w-3 h-3 text-[#78716C] shrink-0" />
            <span className="font-mono text-[#1C1917] truncate">{date}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <MapPin className="w-3 h-3 text-[#78716C] shrink-0" />
            <span className="truncate">{location}</span>
          </div>
          {cost && (
            <div className="flex items-center gap-1.5">
              <Tag className="w-3 h-3 text-[#78716C] shrink-0" />
              <span className="truncate">{cost}</span>
            </div>
          )}
        </div>
        <div className="mt-auto pt-2.5">
          <div className="pt-2 border-t border-[#E3DDD1] flex items-center justify-between gap-1 text-[10px]">
            <span className="inline-flex items-center gap-1 text-[#78716C]">
              {seenOnScroll ? (
                <>
                  <RotateCcw className="w-2.5 h-2.5 text-[#14532D]" />
                  <span className="text-[#14532D] font-medium">Keep unseen</span>
                </>
              ) : (
                <>
                  <Eye className="w-2.5 h-2.5" />
                  <span>Mark seen</span>
                </>
              )}
            </span>
            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-[#14532D] text-white font-medium">
              <span>Apply</span>
              <ArrowUpRight className="w-2.5 h-2.5" />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AlmanacDemoPlayer({ onSignIn, signingIn }: AlmanacDemoPlayerProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.25 | 1.5>(1);
  const [narrationOn, setNarrationOn] = useState(true);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const playerShellRef = useRef<HTMLDivElement | null>(null);
  const lastSpokenBeatRef = useRef<number>(-1);
  const rafRef = useRef<number | null>(null);
  const lastTickRef = useRef<number | null>(null);

  const activeBeat = useMemo(() => getActiveBeat(currentTime), [currentTime]);
  const activeChapter = useMemo(() => getActiveChapter(currentTime), [currentTime]);
  const activeBeatIndex = useMemo(() => BEATS.indexOf(activeBeat), [activeBeat]);

  const stopSpeech = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser speech synthesis edge errors
      }
    }
  }, []);

  // Smooth 60fps clock progression when playing
  useEffect(() => {
    if (!isPlaying) {
      lastTickRef.current = null;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      return;
    }

    const tick = (now: number) => {
      if (lastTickRef.current === null) {
        lastTickRef.current = now;
      }
      const deltaSec = ((now - lastTickRef.current) / 1000) * playbackRate;
      lastTickRef.current = now;

      setCurrentTime((prev) => {
        const next = prev + deltaSec;
        if (next >= TOTAL_DURATION) {
          setIsPlaying(false);
          return TOTAL_DURATION;
        }
        return next;
      });
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, playbackRate]);

  // Synchronized optional browser voiceover narration per beat
  useEffect(() => {
    if (!isPlaying || !narrationOn) {
      stopSpeech();
      lastSpokenBeatRef.current = -1;
      return;
    }
    if (lastSpokenBeatRef.current === activeBeatIndex) return;
    lastSpokenBeatRef.current = activeBeatIndex;

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(activeBeat.caption);
      utterance.lang = 'en-US';
      utterance.rate = Math.min(1.5, playbackRate * 1.02);
      utterance.pitch = 1.0;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Speech synthesis unavailable in this browser context
    }
  }, [isPlaying, narrationOn, activeBeatIndex, activeBeat.caption, playbackRate, stopSpeech]);

  useEffect(() => {
    return () => stopSpeech();
  }, [stopSpeech]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleTogglePlay = () => {
    if (currentTime >= TOTAL_DURATION - 0.5) {
      setCurrentTime(0);
      lastSpokenBeatRef.current = -1;
      setIsPlaying(true);
      return;
    }
    setIsPlaying((prev) => !prev);
  };

  const handleSeek = (nextTime: number) => {
    const clamped = Math.max(0, Math.min(TOTAL_DURATION, nextTime));
    lastSpokenBeatRef.current = -1;
    stopSpeech();
    setCurrentTime(clamped);
  };

  const handleJumpChapter = (chapter: DemoChapter) => {
    lastSpokenBeatRef.current = -1;
    stopSpeech();
    setCurrentTime(chapter.start + 0.05);
    setIsPlaying(true);
  };

  const handleCycleSpeed = () => {
    setPlaybackRate((prev) => (prev === 1 ? 1.25 : prev === 1.25 ? 1.5 : 1));
  };

  const handleToggleFullscreen = async () => {
    const el = playerShellRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if fullscreen blocked in iframe
    }
  };

  // Beat local progress [0..1] for smooth micro-choreography inside each scene
  const beatSpan = Math.max(1, activeBeat.end - activeBeat.start);
  const beatProgress = Math.max(0, Math.min(1, (currentTime - activeBeat.start) / beatSpan));

  // Typing animation helpers for public & login-gated scenes
  const typedPublicUrl = 'https://devpost.com/hackathons'.slice(
    0,
    Math.min(30, Math.floor(beatProgress * 45)),
  );
  const typedCurlText =
    "curl 'https://app.cordy.sg/events' -H 'cookie: session=eyJhbGciOi...; theme=light' -H 'accept: text/html'".slice(
      0,
      Math.min(106, Math.floor(beatProgress * 145)),
    );

  return (
    <div className="space-y-5">
      {/* Main 16:9 Video Theater Container */}
      <div
        ref={playerShellRef}
        className="bg-[#1C1917] border border-[#2E2925] rounded-lg overflow-hidden shadow-[0_12px_36px_rgba(28,25,23,0.12)] flex flex-col"
      >
        {/* Top Video Status Strip (Chapter + Timecode) */}
        <div className="px-4 sm:px-5 py-2.5 bg-[#1C1917] border-b border-white/10 flex items-center justify-between gap-4 text-xs text-white/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-mono text-[11px] text-[#86EFAC] tabular-nums shrink-0">
              {activeChapter.number} / 06
            </span>
            <span aria-hidden="true" className="text-white/30">
              ·
            </span>
            <span className="font-medium text-white truncate">{activeChapter.title}</span>
          </div>
          <span className="font-mono text-[11px] text-white/70 tabular-nums whitespace-nowrap shrink-0">
            {formatClock(currentTime)} / 03:00
          </span>
        </div>

        {/* 16:9 Live Rendered App Stage */}
        <div className="relative aspect-[16/10] sm:aspect-[16/9] w-full bg-[#F8F6F1] overflow-hidden">
          {/* SCENE 1: Overview — Real Almanac Workspace */}
          {activeBeat.scene === 'intro-overview' && (
            <div className="absolute inset-0 flex bg-[#F8F6F1]">
              <StageSidebar active="unseen" unseenCount={4} seenCount={12} allCount={16} />
              <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
                <div className="h-11 px-4 bg-[#F8F6F1] border-b border-[#E3DDD1] flex items-center justify-between gap-2 shrink-0">
                  <span className="text-xs font-medium text-[#1C1917]">Unseen</span>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] border border-[#CFC7B7] bg-white rounded text-[#1C1917]">
                      <RefreshCw className="w-2.5 h-2.5" />
                      <span>Check updates</span>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] bg-[#14532D] text-white rounded font-medium">
                      <Plus className="w-2.5 h-2.5" />
                      <span>Add website</span>
                    </span>
                  </div>
                </div>
                <div className="p-4 sm:p-5 flex-1 overflow-hidden">
                  <div className="flex items-baseline justify-between mb-3">
                    <div>
                      <h3 className="font-serif text-lg sm:text-xl font-medium text-[#1C1917]">
                        Unseen opportunities
                      </h3>
                      <p className="text-[11px] text-[#57534E]">
                        4 new announcements from your public and login-gated websites
                      </p>
                    </div>
                    <span className="hidden md:inline font-mono text-[10px] text-[#78716C]">
                      Cards · List
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <StageEventCard
                      image={CATEGORY_COVER_IMAGES.tech}
                      source="Cordy (login-synced)"
                      deadline="Closes in 4d"
                      urgent
                      category="AI & Data"
                      title="Applied AI Systems & Product Engineering Summit"
                      date="May 18, 2026"
                      location="Singapore · In-person"
                      cost="Free for members"
                      highlighted={Boolean(activeBeat.stepProgress)}
                    />
                    <StageEventCard
                      image={CATEGORY_COVER_IMAGES.research}
                      source="Opportunity Desk"
                      deadline="Due May 25"
                      category="Fellowships & Grants"
                      title="Autumn Independent Research & Policy Fellowship"
                      date="Jun 2 – Aug 28, 2026"
                      location="Remote · Online"
                      cost="$6,000 stipend"
                      saved
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SCENE 2: Monitored Websites View (Public) */}
          {activeBeat.scene === 'public-sources-list' && (
            <div className="absolute inset-0 flex bg-[#F8F6F1]">
              <StageSidebar active="sources" sourcesCount={3} />
              <div className="flex-1 p-4 sm:p-6 overflow-hidden">
                <div className="flex flex-wrap items-end justify-between gap-3 pb-4 border-b border-[#E3DDD1]">
                  <div>
                    <h3 className="font-serif text-lg sm:text-2xl font-medium text-[#1C1917]">
                      Monitored websites
                    </h3>
                    <p className="text-[11px] font-mono text-[#57534E] mt-1 tabular-nums">
                      3 active · 28 tracked events
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[10px] font-medium text-[#14532D] border border-[#14532D]/35 bg-[#ECF2EE] rounded">
                      <Lock className="w-3 h-3" />
                      <span>Sync logged-in sites</span>
                    </span>
                    <span className="inline-flex items-center gap-1 px-3 py-1.5 text-[10px] font-medium bg-[#14532D] text-white rounded ring-2 ring-[#14532D]/30 ring-offset-2 ring-offset-[#F8F6F1]">
                      <Plus className="w-3 h-3" />
                      <span>Add website</span>
                    </span>
                  </div>
                </div>

                <div className="mt-4 bg-white border border-[#E3DDD1] rounded-md overflow-hidden">
                  <div className="grid grid-cols-12 px-4 py-2 border-b border-[#E3DDD1] text-[10px] font-medium text-[#78716C] bg-[#FAF8F4]">
                    <span className="col-span-5">Website</span>
                    <span className="col-span-2">Access</span>
                    <span className="col-span-3">Last checked</span>
                    <span className="col-span-2 text-right">Events</span>
                  </div>
                  {[
                    {
                      name: 'Linux Foundation Events',
                      domain: 'events.linuxfoundation.org',
                      access: 'Public · 24h',
                      checked: '12m ago',
                      count: 11,
                    },
                    {
                      name: 'Opportunity Desk',
                      domain: 'opportunitydesk.org',
                      access: 'Public · 24h',
                      checked: '12m ago',
                      count: 10,
                    },
                    {
                      name: 'SFMOMA Events',
                      domain: 'sfmoma.org/events',
                      access: 'Public · 24h',
                      checked: '12m ago',
                      count: 7,
                    },
                  ].map((row) => (
                    <div
                      key={row.name}
                      className="grid grid-cols-12 px-4 py-2.5 border-b last:border-b-0 border-[#E3DDD1] text-[11px] items-center"
                    >
                      <div className="col-span-5 min-w-0">
                        <p className="font-medium text-[#1C1917] truncate">{row.name}</p>
                        <p className="text-[10px] text-[#78716C] truncate">{row.domain}</p>
                      </div>
                      <span className="col-span-2 text-[#57534E] text-[10px]">{row.access}</span>
                      <span className="col-span-3 font-mono text-[10px] text-[#78716C]">
                        {row.checked}
                      </span>
                      <span className="col-span-2 text-right font-mono text-[#1C1917] tabular-nums">
                        {row.count}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* SCENE 3: Add Public Website Modal */}
          {activeBeat.scene === 'public-add-modal' && (
            <div className="absolute inset-0 flex bg-[#F8F6F1]">
              <StageSidebar active="sources" sourcesCount={3} />
              <div className="flex-1 relative bg-[#1C1917]/25 flex items-center justify-center p-4">
                <div className="w-full max-w-md bg-white border border-[#E3DDD1] rounded-md shadow-xl overflow-hidden">
                  <div className="px-5 py-3 border-b border-[#E3DDD1] flex items-center justify-between">
                    <h3 className="font-serif text-base font-medium text-[#1C1917]">
                      Add event website
                    </h3>
                    <span className="text-[10px] font-mono text-[#78716C]">Public URL</span>
                  </div>
                  <div className="p-5 space-y-3.5 text-xs">
                    <div>
                      <p className="text-[11px] font-medium text-[#1C1917] mb-1">Website URL</p>
                      <div className="px-3 py-2 border border-[#14532D] rounded bg-[#FAF8F4] font-mono text-[11px] text-[#1C1917] flex items-center">
                        <span>{typedPublicUrl || 'https://'}</span>
                        <span className="inline-block w-0.5 h-3.5 bg-[#14532D] ml-0.5" />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="p-2.5 rounded border border-[#14532D] bg-[#ECF2EE]/70">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#14532D]">
                          <Globe className="w-3.5 h-3.5" />
                          <span>Public website</span>
                        </div>
                        <p className="text-[10px] text-[#57534E] mt-0.5">
                          Open page, auto-scanned by AI
                        </p>
                      </div>
                      <div className="p-2.5 rounded border border-[#E3DDD1] bg-white opacity-70">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#57534E]">
                          <Lock className="w-3.5 h-3.5" />
                          <span>Login-gated</span>
                        </div>
                        <p className="text-[10px] text-[#78716C] mt-0.5">
                          Google login or member portal
                        </p>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[#E3DDD1] flex items-center justify-between">
                      <span className="text-[10px] text-[#57534E]">
                        Or pick from Starter Sources (Devpost, Stanford…)
                      </span>
                      <span className="px-3 py-1.5 rounded bg-[#14532D] text-white text-[11px] font-medium whitespace-nowrap">
                        Add &amp; scan now
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SCENE 4: Public Scan Extraction Result */}
          {activeBeat.scene === 'public-scan-result' && (
            <div className="absolute inset-0 flex bg-[#F8F6F1]">
              <StageSidebar active="unseen" unseenCount={6} sourcesCount={4} />
              <div className="flex-1 p-4 sm:p-5 overflow-hidden flex flex-col">
                <div className="px-3.5 py-2 mb-3.5 rounded border border-[#14532D]/25 bg-[#ECF2EE] flex items-center justify-between text-[11px] text-[#14532D]">
                  <span className="font-medium">
                    Scanned Devpost Hackathons — 2 new events extracted &amp; added to Unseen
                  </span>
                  <span className="font-mono text-[10px]">Just now</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 flex-1">
                  <StageEventCard
                    image={CATEGORY_COVER_IMAGES.tech}
                    source="Devpost Hackathons"
                    deadline="Closes in 6d"
                    urgent
                    category="Hackathons & Competitions"
                    title="Global AI Builders Hackathon 2026"
                    date="May 23 – 25, 2026"
                    location="Online · Worldwide"
                    cost="$50,000 in prizes"
                    highlighted
                  />
                  <StageEventCard
                    image={CATEGORY_COVER_IMAGES.workshops}
                    source="Devpost Hackathons"
                    deadline="Closes Jun 10"
                    category="Tech & Engineering"
                    title="Open Cloud & Edge Systems Challenge"
                    date="Jun 12 – 14, 2026"
                    location="Hybrid · Global"
                    cost="Free entry"
                    highlighted
                  />
                </div>
              </div>
            </div>
          )}

          {/* SCENE 5A: Step 1 — Sign into Cordy & Right-click -> Inspect */}
          {activeBeat.scene === 'login-devtools-inspect' && (
            <div className="absolute inset-0 bg-[#E9E4DA] p-3 sm:p-4 flex flex-col">
              <div className="flex-1 bg-white border border-[#CFC7B7] rounded-md overflow-hidden flex flex-col shadow-sm">
                {/* Browser address bar showing signed-in Cordy tab */}
                <div className="px-3 py-2 bg-[#F1EDE5] border-b border-[#E3DDD1] flex items-center justify-between gap-3 text-[10.5px]">
                  <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#D6CFC2]" />
                    <span className="w-2.5 h-2.5 rounded-full bg-[#D6CFC2]" />
                    <span className="w-2.5 h-2.5 rounded-full bg-[#D6CFC2]" />
                  </div>
                  <div className="flex-1 max-w-md px-2.5 py-1 rounded bg-white border border-[#E3DDD1] flex items-center gap-1.5 text-[#57534E] font-mono text-[10px] truncate">
                    <Lock className="w-3 h-3 text-[#14532D] shrink-0" />
                    <span className="truncate">https://app.cordy.sg/events</span>
                  </div>
                  <span className="hidden sm:inline font-mono text-[10px] text-[#14532D] font-medium shrink-0">
                    Step 1 of 4 · Right-click → Inspect
                  </span>
                </div>

                {/* Signed-in Cordy page + Right-click browser context menu */}
                <div className="relative flex-1 bg-[#FAF8F4] p-4 sm:p-5 overflow-hidden">
                  <div className="flex items-center justify-between pb-3 border-b border-[#E3DDD1]">
                    <div>
                      <p className="text-xs font-semibold text-[#1C1917]">Cordy Events</p>
                      <p className="text-[10px] text-[#57534E]">
                        Signed in with Google · alex@gmail.com
                      </p>
                    </div>
                    <span className="text-[10px] font-mono text-[#78716C]">
                      Shortcut: F12 or Cmd+Option+I
                    </span>
                  </div>

                  <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3 opacity-85">
                    <div className="p-3 bg-white border border-[#E3DDD1] rounded">
                      <p className="text-[10px] text-[#14532D] font-medium">May 18 · Singapore</p>
                      <p className="text-xs font-medium text-[#1C1917] mt-0.5">
                        Applied AI Systems &amp; Product Engineering Summit
                      </p>
                      <p className="text-[10px] text-[#78716C] mt-1">RSVP open for members</p>
                    </div>
                    <div className="p-3 bg-white border border-[#E3DDD1] rounded">
                      <p className="text-[10px] text-[#14532D] font-medium">May 26 · Singapore</p>
                      <p className="text-xs font-medium text-[#1C1917] mt-0.5">
                        Founders &amp; Builders Evening Mixer
                      </p>
                      <p className="text-[10px] text-[#78716C] mt-1">Limited seats available</p>
                    </div>
                  </div>

                  {/* Right-click context menu highlighting Inspect */}
                  <div className="absolute right-6 sm:right-16 top-16 w-48 bg-white border border-[#CFC7B7] rounded-md shadow-xl py-1.5 text-[11px] text-[#1C1917]">
                    <div className="px-3 py-1 text-[#78716C]">Back</div>
                    <div className="px-3 py-1 text-[#78716C]">Reload</div>
                    <div className="px-3 py-1 text-[#78716C]">View page source</div>
                    <div className="my-1 border-t border-[#E3DDD1]" />
                    <div className="mx-1.5 px-2.5 py-1.5 rounded bg-[#14532D] text-white font-medium flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <MousePointerClick className="w-3.5 h-3.5" />
                        <span>Inspect</span>
                      </span>
                      <span className="font-mono text-[9.5px] text-white/80">F12</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SCENE 5B: Step 2 — DevTools -> Network -> Doc (Type: document) -> Reload & Check Preview */}
          {activeBeat.scene === 'login-devtools-network' && (
            <div className="absolute inset-0 bg-[#1E1E1E] text-[#E5E5E5] flex flex-col font-sans select-none">
              {/* Mini top browser strip */}
              <div className="px-3 py-1.5 bg-[#2B2B2B] border-b border-white/10 flex items-center justify-between gap-3 text-[10px]">
                <span className="font-mono text-white/80 truncate">
                  https://app.cordy.sg/events
                </span>
                <span className="font-mono text-[#86EFAC] whitespace-nowrap shrink-0">
                  Step 2 of 4 · Network → Doc → Type: document
                </span>
              </div>

              {/* Chrome DevTools Tab Bar */}
              <div className="px-3 bg-[#252526] border-b border-white/10 flex items-center justify-between gap-2 text-[10.5px]">
                <div className="flex items-center gap-1">
                  <span className="px-2.5 py-1.5 text-white/55">Elements</span>
                  <span className="px-2.5 py-1.5 text-white/55">Console</span>
                  <span className="px-2.5 py-1.5 text-[#86EFAC] font-semibold border-b-2 border-[#4ADE80] bg-white/5">
                    Network
                  </span>
                  <span className="hidden sm:inline px-2.5 py-1.5 text-white/55">Application</span>
                </div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 text-[10px] text-white/90 whitespace-nowrap">
                  <RefreshCw className="w-2.5 h-2.5 text-[#86EFAC]" />
                  <span>Reload page</span>
                </span>
              </div>

              {/* DevTools Filter Row highlighting Doc */}
              <div className="px-3 py-1.5 bg-[#202022] border-b border-white/10 flex flex-wrap items-center gap-1.5 text-[10px]">
                <span className="text-white/50 mr-1">Filter:</span>
                <span className="px-2 py-0.5 rounded text-white/60">All</span>
                <span className="px-2 py-0.5 rounded text-white/70 bg-white/5">Fetch/XHR</span>
                <span className="px-2 py-0.5 rounded bg-[#14532D] text-white font-semibold ring-1 ring-[#4ADE80]">
                  Doc
                </span>
                <span className="px-2 py-0.5 rounded text-white/50">CSS</span>
                <span className="px-2 py-0.5 rounded text-white/50">JS</span>
                <span className="px-2 py-0.5 rounded text-white/50">Img</span>
              </div>

              {/* Split Request List (confirming Type: document) + Preview */}
              <div className="flex-1 grid grid-cols-12 min-h-0 overflow-hidden text-[10.5px]">
                {/* Request List */}
                <div className="col-span-6 sm:col-span-5 border-r border-white/10 flex flex-col">
                  <div className="px-3 py-1.5 bg-[#252526] border-b border-white/10 grid grid-cols-12 text-[9.5px] text-white/55">
                    <span className="col-span-5">Name</span>
                    <span className="col-span-3">Status</span>
                    <span className="col-span-4 text-right text-[#86EFAC] font-medium">Type</span>
                  </div>
                  <div className="divide-y divide-white/5 font-mono text-[10px]">
                    <div className="px-3 py-2.5 grid grid-cols-12 bg-[#14532D]/75 text-white font-medium items-center">
                      <span className="col-span-5 truncate">events</span>
                      <span className="col-span-3 text-[#86EFAC]">200</span>
                      <span className="col-span-4 text-right text-[#FDE68A] font-semibold">
                        document
                      </span>
                    </div>
                  </div>
                  <div className="p-3 mt-auto text-[10px] text-white/75 leading-relaxed bg-[#232326] border-t border-white/10">
                    <p className="text-[#FDE68A] font-medium">Check Type = document</p>
                    <p className="mt-0.5 text-white/65">
                      Under <strong>Doc</strong>, pick the main page row whose Type is{' '}
                      <span className="font-mono text-white">document</span>.
                    </p>
                  </div>
                </div>

                {/* Page Preview Pane */}
                <div className="col-span-6 sm:col-span-7 flex flex-col bg-[#1A1A1C]">
                  <div className="px-3 py-1.5 bg-[#252526] border-b border-white/10 flex items-center gap-3 text-[10px]">
                    <span className="text-white/50">Headers</span>
                    <span className="text-[#86EFAC] font-medium border-b border-[#4ADE80] pb-0.5">
                      Preview
                    </span>
                    <span className="text-white/50">Response</span>
                  </div>
                  <div className="p-3 space-y-2 overflow-hidden">
                    <div className="p-2.5 rounded bg-white text-[#1C1917] text-[10px] space-y-1">
                      <p className="font-semibold text-[#14532D]">Cordy · Upcoming Events</p>
                      <p className="font-medium">• Applied AI Systems Summit (May 18)</p>
                      <p className="font-medium">• Founders &amp; Builders Mixer (May 26)</p>
                    </div>
                    <p className="text-[9.5px] text-white/75 leading-relaxed">
                      <span className="text-[#86EFAC] font-medium">Tip:</span> If Preview shows your
                      signed-in page, this <span className="font-mono text-white">document</span> is
                      the right request. (If a site loads events separately with blank HTML, check{' '}
                      <strong>Fetch/XHR</strong> instead.)
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SCENE 5C: Step 3 — Right-click document request -> Copy -> Copy as cURL (bash) */}
          {activeBeat.scene === 'login-devtools-copy' && (
            <div className="absolute inset-0 bg-[#1E1E1E] text-[#E5E5E5] flex flex-col font-sans select-none">
              <div className="px-3 py-1.5 bg-[#2B2B2B] border-b border-white/10 flex items-center justify-between gap-3 text-[10px]">
                <span className="font-mono text-white/80">DevTools · Network · Doc (document)</span>
                <span className="font-mono text-[#86EFAC] whitespace-nowrap shrink-0">
                  Step 3 of 4 · Right-click → Copy → Copy as cURL (bash)
                </span>
              </div>

              <div className="relative flex-1 p-4 sm:p-5 overflow-hidden">
                {/* Request table row highlighted showing Type: document */}
                <div className="max-w-sm border border-white/15 rounded overflow-hidden font-mono text-[10.5px]">
                  <div className="px-3 py-1.5 bg-[#252526] text-white/55 text-[9.5px] flex items-center justify-between">
                    <span>Name (right-click this row)</span>
                    <span>Status · Type</span>
                  </div>
                  <div className="px-3 py-2 bg-[#14532D] text-white font-medium flex items-center justify-between">
                    <span>events</span>
                    <span className="text-[#FDE68A]">200 · document</span>
                  </div>
                </div>

                {/* Context Menu + Nested Copy Submenu */}
                <div className="mt-2 ml-4 sm:ml-14 flex items-start gap-1.5">
                  {/* Primary Context Menu */}
                  <div className="w-40 sm:w-44 bg-[#2D2D30] border border-white/20 rounded-md shadow-2xl py-1 text-[10.5px] text-white/85">
                    <div className="px-3 py-1 text-white/55">Open in new tab</div>
                    <div className="px-3 py-1 text-white/55">Clear browser cache</div>
                    <div className="my-1 border-t border-white/10" />
                    <div className="mx-1 px-2.5 py-1.5 rounded bg-white/15 text-white font-medium flex items-center justify-between">
                      <span>Copy</span>
                      <ChevronRight className="w-3.5 h-3.5 text-[#86EFAC]" />
                    </div>
                    <div className="px-3 py-1 text-white/55">Save all as HAR</div>
                  </div>

                  {/* Nested Copy Flyout Submenu */}
                  <div className="w-48 sm:w-56 bg-[#2D2D30] border border-white/20 rounded-md shadow-2xl py-1 text-[10.5px] text-white/85 mt-9">
                    <div className="px-3 py-1 text-white/60">Copy URL</div>
                    <div className="px-3 py-1 text-white/60">Copy as fetch</div>
                    <div className="mx-1 px-2.5 py-1.5 rounded bg-[#14532D] text-white font-medium flex items-center justify-between ring-1 ring-[#4ADE80]">
                      <span className="flex items-center gap-1.5">
                        <Copy className="w-3.5 h-3.5 text-[#86EFAC]" />
                        <span>Copy as cURL (bash)</span>
                      </span>
                      {beatProgress > 0.45 && <Check className="w-3.5 h-3.5 text-[#86EFAC]" />}
                    </div>
                    <div className="px-3 py-1 text-white/60">Copy response</div>
                  </div>
                </div>

                {beatProgress > 0.45 && (
                  <div className="absolute right-4 sm:right-6 top-4 px-3 py-1.5 rounded bg-[#14532D] text-white text-[10.5px] font-medium border border-[#4ADE80]/50 shadow-lg flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-[#86EFAC]" />
                    <span>Copied document cURL &amp; session!</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SCENE 6: Pasting cURL & Auto-Fill + AES-256 Encryption */}
          {activeBeat.scene === 'login-curl-paste' && (
            <div className="absolute inset-0 flex bg-[#F8F6F1]">
              <StageSidebar active="sources" sourcesCount={4} />
              <div className="flex-1 relative bg-[#1C1917]/25 flex items-center justify-center p-4">
                <div className="w-full max-w-lg bg-white border border-[#E3DDD1] rounded-md shadow-xl overflow-hidden">
                  <div className="px-5 py-3 border-b border-[#E3DDD1] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Lock className="w-4 h-4 text-[#14532D]" />
                      <h3 className="font-serif text-base font-medium text-[#1C1917]">
                        Step 4 of 4 · Paste into Almanac
                      </h3>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[10px] text-[#14532D] font-medium">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>AES-256-GCM</span>
                    </span>
                  </div>
                  <div className="p-5 space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <p className="text-[10px] text-[#78716C] mb-1">Website URL (auto-filled)</p>
                        <div className="px-2.5 py-1.5 rounded border border-[#14532D]/40 bg-[#ECF2EE]/40 font-mono text-[10.5px] text-[#1C1917]">
                          https://app.cordy.sg
                        </div>
                      </div>
                      <div>
                        <p className="text-[10px] text-[#78716C] mb-1">Display name</p>
                        <div className="px-2.5 py-1.5 rounded border border-[#14532D]/40 bg-[#ECF2EE]/40 text-[11px] font-medium text-[#1C1917]">
                          Cordy
                        </div>
                      </div>
                    </div>

                    <div>
                      <p className="text-[10px] font-medium text-[#1C1917] mb-1">
                        Pasted &ldquo;Copy as cURL&rdquo; request
                      </p>
                      <div className="p-2.5 rounded border border-[#14532D] bg-[#1C1917] text-[#E3DDD1] font-mono text-[10px] leading-relaxed min-h-[54px] break-all">
                        {typedCurlText || "curl 'https://app.cordy.sg/...'"}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[#E3DDD1] flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] text-[#57534E]">
                        Stored encrypted per user · Disconnect anytime
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2.5 py-1.5 rounded border border-[#14532D]/40 bg-[#ECF2EE] text-[#14532D] text-[10px] font-medium whitespace-nowrap">
                          Connect &amp; add another
                        </span>
                        <span className="px-3 py-1.5 rounded bg-[#14532D] text-white text-[10px] font-medium whitespace-nowrap">
                          Connect &amp; scan
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SCENE 7: Multiple Login-Gated Portals Connected */}
          {activeBeat.scene === 'login-multi-connected' && (
            <div className="absolute inset-0 flex bg-[#F8F6F1]">
              <StageSidebar active="sources" sourcesCount={6} />
              <div className="flex-1 p-4 sm:p-6 overflow-hidden">
                <div className="flex flex-wrap items-end justify-between gap-3 pb-3 border-b border-[#E3DDD1]">
                  <div>
                    <h3 className="font-serif text-lg sm:text-xl font-medium text-[#1C1917]">
                      Monitored websites
                    </h3>
                    <p className="text-[10.5px] font-mono text-[#57534E] mt-0.5 tabular-nums">
                      6 active (2/2 login-gated auto-syncing) · 44 tracked events
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-1 p-0.5 bg-[#F1EDE5] border border-[#E3DDD1] rounded text-[10px]">
                    <span className="px-2 py-1 text-[#57534E]">All 6</span>
                    <span className="px-2 py-1 text-[#57534E]">Public 4</span>
                    <span className="px-2 py-1 bg-white text-[#1C1917] font-medium rounded shadow-2xs">
                      Login-gated 2
                    </span>
                  </div>
                </div>

                <div className="mt-4 bg-white border border-[#E3DDD1] rounded-md overflow-hidden">
                  {[
                    {
                      name: 'Cordy',
                      domain: 'app.cordy.sg',
                      status: 'Auto-sync connected',
                      events: 9,
                    },
                    {
                      name: 'Campus Career & Events Hub',
                      domain: 'portal.university.edu/events',
                      status: 'Auto-sync connected',
                      events: 7,
                    },
                  ].map((site) => (
                    <div
                      key={site.name}
                      className="px-4 py-3 border-b last:border-b-0 border-[#E3DDD1] flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#1C1917] flex items-center gap-1.5">
                          <Lock className="w-3 h-3 text-[#14532D] shrink-0" />
                          <span className="truncate">{site.name}</span>
                        </p>
                        <p className="text-[10px] text-[#78716C] mt-0.5">
                          {site.domain} ·{' '}
                          <span className="text-[#14532D] font-medium">{site.status}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono text-[11px] text-[#1C1917] tabular-nums">
                          {site.events} events
                        </span>
                        <span className="px-2 py-1 rounded border border-[#E3DDD1] text-[10px] text-[#57534E]">
                          Re-scan
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <p className="mt-3 text-[11px] text-[#57534E]">
                  Need a quick one-off capture? Use the <strong>Browser Clipper</strong> bookmarklet
                  or upload <strong>Screenshots</strong> in the same dialog.
                </p>
              </div>
            </div>
          )}

          {/* SCENE 8: Automatic Scan on Open */}
          {activeBeat.scene === 'auto-scan-open' && (
            <div className="absolute inset-0 flex bg-[#F8F6F1]">
              <StageSidebar
                active="unseen"
                unseenCount={activeBeat.stepProgress ? 5 : 2}
                seenCount={18}
                allCount={activeBeat.stepProgress ? 23 : 20}
                sourcesCount={6}
              />
              <div className="flex-1 p-4 sm:p-6 flex flex-col justify-center overflow-hidden">
                <div className="max-w-lg mx-auto w-full bg-white border border-[#E3DDD1] rounded-lg p-5 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="font-mono text-[10px] text-[#14532D]">
                        {activeBeat.stepProgress ? 'Refresh complete' : 'Auto-scanning on open'}
                      </p>
                      <h3 className="font-serif text-lg font-medium text-[#1C1917] mt-0.5">
                        {activeBeat.stepProgress
                          ? '3 brand-new events added to Unseen'
                          : 'Checking 6 websites in parallel…'}
                      </h3>
                    </div>
                    <RefreshCw
                      className={`w-4 h-4 text-[#14532D] shrink-0 ${
                        activeBeat.stepProgress ? '' : 'animate-spin'
                      }`}
                    />
                  </div>

                  <div className="divide-y divide-[#E3DDD1] text-xs">
                    {[
                      { name: 'Cordy (Login-gated)', result: '+2 new events', done: true },
                      {
                        name: 'Devpost Hackathons (Public)',
                        result: '+1 new event',
                        done: Boolean(activeBeat.stepProgress) || beatProgress > 0.4,
                      },
                      {
                        name: 'Opportunity Desk (Public)',
                        result: 'Up to date (0 duplicates)',
                        done: Boolean(activeBeat.stepProgress) || beatProgress > 0.7,
                      },
                      {
                        name: 'Campus Events Hub (Login-gated)',
                        result: 'Up to date (0 duplicates)',
                        done: Boolean(activeBeat.stepProgress),
                      },
                    ].map((item) => (
                      <div
                        key={item.name}
                        className="py-2.5 flex items-center justify-between gap-3"
                      >
                        <span className="text-[#1C1917] font-medium truncate">{item.name}</span>
                        <span
                          className={`font-mono text-[10.5px] whitespace-nowrap shrink-0 ${
                            item.done ? 'text-[#14532D]' : 'text-[#78716C]'
                          }`}
                        >
                          {item.done ? item.result : 'Checking…'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SCENE 9: Scroll-to-Seen Rhythm */}
          {activeBeat.scene === 'feed-scroll-seen' && (
            <div className="absolute inset-0 flex bg-[#F8F6F1]">
              <StageSidebar active="unseen" unseenCount={3} seenCount={19} allCount={22} />
              <div className="flex-1 p-4 sm:p-5 overflow-hidden flex flex-col">
                <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-[#E3DDD1]">
                  <div>
                    <h3 className="font-serif text-lg font-medium text-[#1C1917]">
                      Unseen · Scroll tracking
                    </h3>
                    <p className="text-[11px] text-[#57534E]">
                      Cards soften quietly as you scroll past them without jumping your page
                    </p>
                  </div>
                  <span className="text-[10.5px] font-mono text-[#14532D] bg-[#ECF2EE] px-2.5 py-1 rounded">
                    1 marked seen · Undo
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 flex-1">
                  <StageEventCard
                    image={CATEGORY_COVER_IMAGES.tech}
                    source="Cordy"
                    deadline="Closes in 4d"
                    urgent
                    category="AI & Data"
                    title="Applied AI Systems & Product Engineering Summit"
                    date="May 18, 2026"
                    location="Singapore · In-person"
                    cost="Free for members"
                    seenOnScroll={beatProgress > 0.3}
                  />
                  <StageEventCard
                    image={CATEGORY_COVER_IMAGES.arts}
                    source="SFMOMA Events"
                    category="Arts & Exhibitions"
                    title="Quiet Forms: Ceramic Sculpture & Printmaking Gallery"
                    date="May 29, 2026"
                    location="San Francisco · In-person"
                    cost="Free admission"
                    highlighted={beatProgress > 0.3}
                  />
                </div>
              </div>
            </div>
          )}

          {/* SCENE 10: Tabs + Event Detail Drawer */}
          {activeBeat.scene === 'feed-tabs-details' && (
            <div className="absolute inset-0 flex bg-[#F8F6F1]">
              <StageSidebar
                active="all"
                unseenCount={3}
                seenCount={19}
                allCount={22}
                savedCount={3}
              />
              <div className="flex-1 flex min-w-0 overflow-hidden">
                <div className="flex-1 p-4 hidden md:block opacity-75">
                  <h3 className="font-serif text-lg font-medium text-[#1C1917] mb-3">All events</h3>
                  <StageEventCard
                    image={CATEGORY_COVER_IMAGES.workshops}
                    source="Design Museum"
                    category="Workshops & Talks"
                    title="Timber Architecture & Civic Space"
                    date="May 22, 2026"
                    location="Hybrid"
                    saved
                  />
                </div>
                {/* Slide-over detail drawer matching EventDetailDrawer.tsx */}
                <div className="w-full md:w-[62%] bg-white border-l border-[#E3DDD1] p-4 sm:p-5 flex flex-col justify-between shadow-lg">
                  <div>
                    <div className="flex items-center justify-between text-[10px] text-[#78716C] mb-2">
                      <span className="text-[#14532D] font-medium">
                        Fellowships &amp; Grants · Opportunity Desk
                      </span>
                      <span className="font-mono text-[#92400E] font-medium">Apply by May 25</span>
                    </div>
                    <h3 className="font-serif text-base sm:text-lg font-medium text-[#1C1917] leading-snug">
                      Autumn Independent Research &amp; Policy Fellowship 2026
                    </h3>
                    <p className="mt-2 text-[11px] text-[#57534E] leading-relaxed">
                      Funded twelve-week cohort supporting independent technologists and writers
                      publishing open public research briefs.
                    </p>
                    <div className="mt-3 pt-3 border-t border-[#E3DDD1] grid grid-cols-2 gap-2 text-[10px] text-[#57534E]">
                      <div className="flex items-center gap-1.5">
                        <Calendar className="w-3 h-3 text-[#78716C]" />
                        <span>Jun 2 – Aug 28, 2026</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-3 h-3 text-[#92400E]" />
                        <span className="text-[#92400E] font-medium">Deadline: May 25</span>
                      </div>
                    </div>
                    <div className="mt-3 p-2.5 rounded bg-[#FAF8F4] border border-[#E3DDD1]">
                      <p className="text-[10px] font-medium text-[#1C1917]">Personal notes</p>
                      <p className="text-[10.5px] text-[#57534E] mt-0.5">
                        Draft 2-page proposal on civic AI tooling before May 20.
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 pt-3 border-t border-[#E3DDD1] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#ECF2EE] text-[#14532D] text-[10px] font-medium">
                        <Bookmark className="w-3 h-3 fill-current" />
                        <span>Saved</span>
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#E3DDD1] text-[#1C1917] text-[10px] font-medium">
                        <Check className="w-3 h-3" />
                        <span>Applied</span>
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#14532D] text-white text-[10.5px] font-medium">
                      <span>Apply on site</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SCENE 11: Cross-Device Sync & Outro CTA */}
          {activeBeat.scene === 'cross-device-outro' && (
            <div className="absolute inset-0 bg-[#F8F6F1] p-5 sm:p-8 flex flex-col justify-center">
              <div className="max-w-2xl mx-auto w-full grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
                <div className="sm:col-span-7 space-y-3">
                  <p className="font-mono text-[10.5px] text-[#14532D]">
                    Synced privately via Google
                  </p>
                  <h3 className="font-serif text-xl sm:text-2xl font-medium text-[#1C1917] leading-tight">
                    Your feed follows you from laptop to phone.
                  </h3>
                  <p className="text-xs text-[#57534E] leading-relaxed">
                    Add public calendars and login-gated portals once. Install Almanac on iPhone,
                    Android, or desktop for one-tap access and offline reading.
                  </p>
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => void onSignIn()}
                      disabled={signingIn}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] transition-colors cursor-pointer"
                    >
                      <span>{signingIn ? 'Opening Google Sign-In…' : 'Continue with Google'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Mini phone frame showing actual mobile Almanac view */}
                <div className="hidden sm:flex sm:col-span-5 justify-center">
                  <div className="w-[178px] bg-[#1C1917] rounded-2xl p-2 shadow-lg">
                    <div className="bg-[#F8F6F1] rounded-xl overflow-hidden border border-[#E3DDD1]">
                      <div className="px-3 py-2 bg-[#F1EDE5] border-b border-[#E3DDD1] flex items-center justify-between">
                        <span className="font-serif text-xs font-semibold text-[#1C1917]">
                          Almanac
                        </span>
                        <Smartphone className="w-3 h-3 text-[#14532D]" />
                      </div>
                      <div className="p-2.5 space-y-2">
                        <div className="rounded overflow-hidden border border-[#E3DDD1] bg-white">
                          <img
                            src={CATEGORY_COVER_IMAGES.tech}
                            alt="Mobile event preview"
                            referrerPolicy="no-referrer"
                            className="w-full h-16 object-cover"
                          />
                          <div className="p-2">
                            <p className="text-[9px] text-[#14532D] font-medium">
                              Cordy · AI &amp; Data
                            </p>
                            <p className="font-serif text-[10.5px] font-medium text-[#1C1917] leading-snug mt-0.5">
                              Applied AI Systems Summit
                            </p>
                          </div>
                        </div>
                        <div className="px-2 py-1.5 rounded bg-[#ECF2EE] text-[9.5px] text-[#14532D] font-medium text-center">
                          Installed PWA · Synced
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Initial Play Poster Overlay before playback starts */}
          {!isPlaying && currentTime === 0 && (
            <div className="absolute inset-0 bg-[#1C1917]/45 backdrop-blur-[1px] flex items-center justify-center p-6">
              <div className="text-center max-w-md">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  aria-label="Play 3-minute Almanac walkthrough demo"
                  className="mx-auto w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-[#14532D] hover:bg-[#0F3F22] text-white flex items-center justify-center shadow-lg transition-transform duration-150 hover:scale-105 cursor-pointer"
                >
                  <Play className="w-7 h-7 sm:w-8 sm:h-8 fill-current ml-1" />
                </button>
                <p className="mt-4 font-serif text-xl sm:text-2xl font-medium text-white drop-shadow-xs">
                  3-Minute Guided Walkthrough
                </p>
                <p className="mt-1.5 text-xs sm:text-sm text-white/90">
                  Public event websites, login-gated portals like Cordy, auto-scan on open, and
                  daily reading rhythm.
                </p>
              </div>
            </div>
          )}

          {/* Synchronized Closed Captions Bar */}
          {captionsOn && (isPlaying || currentTime > 0) && (
            <div className="absolute inset-x-3 sm:inset-x-8 bottom-3 pointer-events-none flex justify-center">
              <p className="px-3.5 py-2 rounded bg-[#1C1917]/88 text-white text-xs sm:text-[13px] leading-relaxed text-center max-w-2xl shadow-sm">
                {activeBeat.caption}
              </p>
            </div>
          )}
        </div>

        {/* Scrubbable Progress Bar + Player Controls */}
        <div className="px-4 sm:px-5 py-3 bg-[#1C1917] border-t border-white/10 space-y-2.5">
          {/* Interactive Timeline with Chapter Markers */}
          <div className="relative flex items-center">
            <input
              type="range"
              min={0}
              max={TOTAL_DURATION}
              step={0.5}
              value={currentTime}
              onChange={(e) => handleSeek(Number(e.target.value))}
              aria-label="Demo video timeline"
              className="w-full h-1.5 accent-[#4ADE80] cursor-pointer"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-white">
            {/* Left playback controls */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={handleTogglePlay}
                aria-label={isPlaying ? 'Pause demo' : 'Play demo'}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#14532D] hover:bg-[#1B6A3B] text-white rounded transition-colors cursor-pointer whitespace-nowrap"
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>{currentTime >= TOTAL_DURATION - 0.5 ? 'Replay' : 'Play'}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleSeek(currentTime - 10)}
                aria-label="Rewind 10 seconds"
                title="Back 10s"
                className="p-1.5 text-white/80 hover:text-white hover:bg-white/10 rounded transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => handleSeek(currentTime + 10)}
                aria-label="Skip forward 10 seconds"
                title="Forward 10s"
                className="p-1.5 text-white/80 hover:text-white hover:bg-white/10 rounded transition-colors cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
              </button>

              <span className="ml-1 font-mono text-[11px] text-white/75 tabular-nums whitespace-nowrap">
                {formatClock(currentTime)} / 03:00
              </span>
            </div>

            {/* Right controls: Voiceover, Captions, Speed, Fullscreen */}
            <div className="flex items-center gap-1 sm:gap-1.5">
              <button
                type="button"
                onClick={() => setNarrationOn((prev) => !prev)}
                aria-pressed={narrationOn}
                title={narrationOn ? 'Mute voice narration' : 'Enable voice narration'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] rounded transition-colors cursor-pointer whitespace-nowrap ${
                  narrationOn
                    ? 'bg-white/15 text-white'
                    : 'text-white/65 hover:text-white hover:bg-white/10'
                }`}
              >
                {narrationOn ? (
                  <Volume2 className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">{narrationOn ? 'Voice on' : 'Voice off'}</span>
              </button>

              <button
                type="button"
                onClick={() => setCaptionsOn((prev) => !prev)}
                aria-pressed={captionsOn}
                title={captionsOn ? 'Hide captions' : 'Show captions'}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] rounded transition-colors cursor-pointer whitespace-nowrap ${
                  captionsOn
                    ? 'bg-white/15 text-white'
                    : 'text-white/65 hover:text-white hover:bg-white/10'
                }`}
              >
                <Subtitles className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">CC</span>
              </button>

              <button
                type="button"
                onClick={handleCycleSpeed}
                title="Change playback speed"
                className="px-2 py-1.5 font-mono text-[11px] text-white/80 hover:text-white hover:bg-white/10 rounded transition-colors cursor-pointer tabular-nums whitespace-nowrap"
              >
                {playbackRate}x
              </button>

              <button
                type="button"
                onClick={() => void handleToggleFullscreen()}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                className="p-1.5 text-white/80 hover:text-white hover:bg-white/10 rounded transition-colors cursor-pointer"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Clickable 6-Chapter Walkthrough Index */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {CHAPTERS.map((chapter) => {
          const isCurrent = activeChapter.id === chapter.id;
          return (
            <button
              key={chapter.id}
              type="button"
              onClick={() => handleJumpChapter(chapter)}
              className={`text-left px-3.5 py-3 rounded-md border transition-colors cursor-pointer ${
                isCurrent
                  ? 'bg-white border-[#14532D] text-[#1C1917]'
                  : 'bg-[#FAF8F4] border-[#E3DDD1] text-[#57534E] hover:bg-white hover:border-[#CFC7B7]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                <span className={isCurrent ? 'text-[#14532D] font-medium' : 'text-[#78716C]'}>
                  {chapter.number}
                </span>
                <span className="text-[#78716C]">{formatClock(chapter.start)}</span>
              </div>
              <p className="mt-1 text-xs font-medium text-[#1C1917] leading-snug">
                {chapter.shortTitle}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
