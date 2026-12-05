import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import { Lock, Menu, Plus, RefreshCw } from 'lucide-react';
import { EventDetailDrawer } from './components/EventDetailDrawer';
import {
  EventFeedView,
  type CategoryFilterItem,
  type ScopedViewCounts,
} from './components/EventFeedView';
import { ImportCapturedModal } from './components/ImportCapturedModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PreferencesView } from './components/PreferencesView';
import { Sidebar } from './components/Sidebar';
import { SourceModal } from './components/SourceModal';
import { SourcesView } from './components/SourcesView';
import { ToastStack } from './components/ToastStack';
import { WelcomeCover } from './components/WelcomeCover';
import { useScrollSeenTracker } from './hooks/useScrollSeenTracker';
import {
  ALL_CATEGORIES_FILTER,
  MY_INTERESTS_FILTER,
  STANDARD_CATEGORIES,
} from './lib/constants';
import {
  auth,
  db,
  extractFriendlyErrorMessage,
  googleProvider,
  handleFirestoreError,
  isAuthOrPermissionError,
} from './lib/firebase';
import {
  batchSetEventsSeen,
  connectPersistentSessionAndSync,
  createSource,
  deleteEvent,
  deleteSource,
  disconnectSourceSession,
  ensureUserProfile,
  importCaptureAndSyncSource,
  scanAndSyncSource,
  setEventApplicationStatus,
  setEventCategory,
  setEventNote,
  setEventSaved,
  setSourceStatus,
  updateSourceDetails,
  updateUserPreferences,
  type CaptureImportPayload,
  type ConnectSessionPayload,
} from './lib/firestoreApi';
import { isSourceOverdue, timestampToMs } from './lib/validation';
import {
  OperationType,
  type AggregatedEvent,
  type ApplicationStatus,
  type AppView,
  type CheckIntervalHours,
  type EventSource,
  type FormatFilter,
  type SortOption,
  type SourceAccessMode,
  type SourceStatus,
  type SyncLog,
  type ToastItem,
  type UserProfile,
  type ViewMode,
} from './types';

const VIEW_LABELS: Record<AppView, string> = {
  unseen: 'Unseen',
  archive: 'Seen',
  all: 'All events',
  saved: 'Saved',
  applied: 'Applied',
  sources: 'Websites',
  preferences: 'Preferences',
};

const SEEN_FLUSH_DEBOUNCE_MS = 1800;

export default function App() {
  // Auth state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Cloud state
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileReady, setProfileReady] = useState(false);
  const [sources, setSources] = useState<EventSource[]>([]);
  const [sourcesLoaded, setSourcesLoaded] = useState(false);
  const [events, setEvents] = useState<AggregatedEvent[]>([]);
  const [eventsLoaded, setEventsLoaded] = useState(false);
  const [syncLogs, setSyncLogs] = useState<SyncLog[]>([]);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [listenerGeneration, setListenerGeneration] = useState(0);
  const [reconnectingSession, setReconnectingSession] = useState(false);

  const activeUidRef = useRef<string | null>(null);
  const recoveryAttemptsRef = useRef(0);
  const recoveryInFlightRef = useRef(false);
  const hiddenSinceRef = useRef<number | null>(null);

  // Navigation & filter state (All categories shown by default!)
  const [activeView, setActiveView] = useState<AppView>('unseen');
  const [selectedCategory, setSelectedCategory] = useState<string>(ALL_CATEGORIES_FILTER);
  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [formatFilter, setFormatFilter] = useState<FormatFilter>('all');
  const [hasDeadlineOnly, setHasDeadlineOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Modals & drawers
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [sourceModalOpen, setSourceModalOpen] = useState(false);
  const [editingSource, setEditingSource] = useState<EventSource | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importSourceId, setImportSourceId] = useState<string | null>(null);

  // AI scanning state
  const [scanningSourceIds, setScanningSourceIds] = useState<Set<string>>(new Set());
  const [isBulkScanning, setIsBulkScanning] = useState(false);
  const [scanningLabel, setScanningLabel] = useState<string | null>(null);
  const [syncStatusText, setSyncStatusText] = useState<string | null>(null);
  const didAutoSyncRef = useRef(false);

  // Scroll-past auto-seen session state (soft-muted without layout shift)
  const [sessionPassedIds, setSessionPassedIds] = useState<Set<string>>(new Set());
  const pendingSeenFlushRef = useRef<Set<string>>(new Set());
  const flushTimerRef = useRef<number | null>(null);

  // Refs for latest snapshots inside async loops
  const eventsRef = useRef<AggregatedEvent[]>(events);
  eventsRef.current = events;
  const sourcesRef = useRef<EventSource[]>(sources);
  sourcesRef.current = sources;
  const profileRef = useRef<UserProfile | null>(profile);
  profileRef.current = profile;

  // Toasts
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const pushToast = useCallback(
    (
      message: string,
      opts?: { tone?: ToastItem['tone']; actionLabel?: string; onAction?: () => void },
    ) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-2), { id, message, ...opts }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, opts?.onAction ? 6500 : 3800);
    },
    [],
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // --- Debounced Firestore flush for scroll-past seen events ---
  const flushPendingSeen = useCallback(async (uidOverride?: string) => {
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    const targetUid = uidOverride ?? auth.currentUser?.uid;
    if (!targetUid) {
      pendingSeenFlushRef.current.clear();
      return;
    }
    const batchIds = Array.from(pendingSeenFlushRef.current);
    if (batchIds.length === 0) return;

    // Skip events already marked seen in Firestore to avoid no-op write units
    const currentlySeenMap = new Map(eventsRef.current.map((e) => [e.id, e.seen]));
    const toWrite = batchIds.filter((id) => currentlySeenMap.get(id) === false);
    pendingSeenFlushRef.current.clear();

    if (toWrite.length === 0) return;
    try {
      await batchSetEventsSeen(targetUid, toWrite, true);
    } catch (err) {
      setBannerError(extractFriendlyErrorMessage(err));
    }
  }, []);

  const scheduleSeenFlush = useCallback(() => {
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
    }
    flushTimerRef.current = window.setTimeout(() => {
      void flushPendingSeen();
    }, SEEN_FLUSH_DEBOUNCE_MS);
  }, [flushPendingSeen]);

  // --- Automatic token refresh & Firestore listener recovery ---
  const recoverSessionAndListeners = useCallback(async (isManual = false) => {
    if (recoveryInFlightRef.current) return;
    if (!isManual && recoveryAttemptsRef.current >= 2) return;

    const currentUser = auth.currentUser;
    if (!currentUser) return;

    recoveryInFlightRef.current = true;
    if (isManual) {
      setReconnectingSession(true);
      recoveryAttemptsRef.current = 0;
    } else {
      recoveryAttemptsRef.current += 1;
    }

    try {
      await currentUser.getIdToken(true);
      if (!profileRef.current) {
        const ensured = await ensureUserProfile(currentUser);
        setProfile(ensured);
      }
      setProfileReady(true);
      setBannerError(null);
      setListenerGeneration((g) => g + 1);
    } catch (err) {
      setBannerError(extractFriendlyErrorMessage(err));
    } finally {
      recoveryInFlightRef.current = false;
      setReconnectingSession(false);
    }
  }, []);

  // Flush pending seen items on tab hide/leave and keep auth tokens fresh on tab return/online
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenSinceRef.current = Date.now();
        void flushPendingSeen();
      } else if (document.visibilityState === 'visible') {
        const hiddenMs = hiddenSinceRef.current ? Date.now() - hiddenSinceRef.current : 0;
        hiddenSinceRef.current = null;
        if (auth.currentUser && hiddenMs > 10 * 60_000) {
          void auth.currentUser.getIdToken(false).catch(() => undefined);
        }
      }
    };
    const onBeforeUnload = () => {
      void flushPendingSeen();
    };
    const onOnline = () => {
      setBannerError((prev) =>
        prev && /network|offline|quota|unable to reach|session needs a quick refresh/i.test(prev)
          ? null
          : prev,
      );
      if (auth.currentUser) {
        void auth.currentUser.getIdToken(false).catch(() => undefined);
      }
      void flushPendingSeen();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('online', onOnline);
    };
  }, [flushPendingSeen]);

  // --- Firebase Auth Listener (supports both popup and mobile redirect sign-in) ---
  useEffect(() => {
    let active = true;
    void getRedirectResult(auth).catch((err) => {
      if (!active) return;
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('popup-closed-by-user') && !msg.includes('cancelled-popup-request')) {
        setAuthError('Could not complete Google sign-in. Please try again.');
      }
    });
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      if (!active) return;
      setAuthError(null);

      if (!nextUser) {
        activeUidRef.current = null;
        recoveryAttemptsRef.current = 0;
        setUser(null);
        setProfile(null);
        setProfileReady(false);
        setSources([]);
        setSourcesLoaded(false);
        setEvents([]);
        setEventsLoaded(false);
        setSyncLogs([]);
        setSessionPassedIds(new Set());
        pendingSeenFlushRef.current.clear();
        setSyncStatusText(null);
        setBannerError(null);
        didAutoSyncRef.current = false;
        setAuthReady(true);
        return;
      }

      const isSameUser = activeUidRef.current === nextUser.uid;
      activeUidRef.current = nextUser.uid;
      setUser(nextUser);
      setAuthReady(true);

      // Avoid tearing down live listeners or blanking UI if auth re-emits for the already active user
      if (isSameUser && profileRef.current) {
        setProfileReady(true);
        return;
      }

      setBannerError(null);
      setProfileReady(false);
      didAutoSyncRef.current = false;
      recoveryAttemptsRef.current = 0;

      try {
        const ensured = await ensureUserProfile(nextUser);
        if (!active) return;
        setProfile(ensured);
        setProfileReady(true);
      } catch (err) {
        if (!active) return;
        setBannerError(extractFriendlyErrorMessage(err));
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // --- Scoped Live Firestore Listeners (only attach after auth + profile exist) ---
  const uid = user?.uid ?? null;

  useEffect(() => {
    if (!authReady || !profileReady || !uid) return;

    const handleSnapshotError = (err: unknown, op: OperationType, path: string) => {
      if (isAuthOrPermissionError(err) && recoveryAttemptsRef.current < 2) {
        // Silently refresh Firebase ID token and re-attach listeners before surfacing an error
        window.setTimeout(() => {
          void recoverSessionAndListeners(false);
        }, 400);
        return;
      }
      try {
        handleFirestoreError(err, op, path);
      } catch (wrapped) {
        setBannerError(extractFriendlyErrorMessage(wrapped));
      }
    };

    const markHealthy = () => {
      recoveryAttemptsRef.current = 0;
      setBannerError((prev) =>
        prev && /session needs a quick refresh|account permissions/i.test(prev) ? null : prev,
      );
    };

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        markHealthy();
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        }
      },
      (err) => handleSnapshotError(err, OperationType.GET, `users/${uid}`),
    );

    const sourcesQuery = query(
      collection(db, 'users', uid, 'sources'),
      where('ownerId', '==', uid),
      limit(200),
    );
    const unsubSources = onSnapshot(
      sourcesQuery,
      (snap) => {
        markHealthy();
        const list: EventSource[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<EventSource, 'id'>),
        }));
        list.sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
        setSources(list);
        setSourcesLoaded(true);
      },
      (err) => handleSnapshotError(err, OperationType.LIST, `users/${uid}/sources`),
    );

    const eventsQuery = query(
      collection(db, 'users', uid, 'events'),
      where('ownerId', '==', uid),
      limit(1000),
    );
    const unsubEvents = onSnapshot(
      eventsQuery,
      (snap) => {
        markHealthy();
        const list: AggregatedEvent[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AggregatedEvent, 'id'>),
        }));
        setEvents(list);
        setEventsLoaded(true);
      },
      (err) => handleSnapshotError(err, OperationType.LIST, `users/${uid}/events`),
    );

    const logsQuery = query(
      collection(db, 'users', uid, 'syncLogs'),
      where('ownerId', '==', uid),
      limit(250),
    );
    const unsubLogs = onSnapshot(
      logsQuery,
      (snap) => {
        markHealthy();
        const list: SyncLog[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SyncLog, 'id'>),
        }));
        list.sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
        setSyncLogs(list);
      },
      (err) => handleSnapshotError(err, OperationType.LIST, `users/${uid}/syncLogs`),
    );

    return () => {
      unsubProfile();
      unsubSources();
      unsubEvents();
      unsubLogs();
    };
  }, [authReady, profileReady, uid, listenerGeneration, recoverSessionAndListeners]);

  // --- AI Website Scanning Handlers ---
  const handleScanSingleSource = useCallback(
    async (source: EventSource, force = false, silent = false) => {
      if (!uid) return;
      setScanningSourceIds((prev) => new Set(prev).add(source.id));
      if (!silent) {
        setScanningLabel(`Checking ${source.name}…`);
      }
      try {
        const existingForSource = eventsRef.current.filter((e) => e.sourceId === source.id);
        const customCats = profileRef.current?.customCategories ?? [];
        const result = await scanAndSyncSource(
          uid,
          source,
          existingForSource,
          customCats,
          force,
        );
        if (!silent) {
          if (result.outcome === 'error') {
            if (result.sessionExpired) {
              pushToast(`${source.name}: Saved session expired.`, {
                tone: 'error',
                actionLabel: 'Reconnect once',
                onAction: () => {
                  setImportSourceId(source.id);
                  setImportModalOpen(true);
                },
              });
            } else if (result.requiresLogin) {
              pushToast(`${source.name} requires sign-in (e.g. Google Login).`, {
                tone: 'default',
                actionLabel: 'Connect auto-sync',
                onAction: () => {
                  setImportSourceId(source.id);
                  setImportModalOpen(true);
                },
              });
            } else {
              pushToast(`${source.name}: ${result.message}`, { tone: 'error' });
            }
          } else if (result.newCount > 0) {
            pushToast(`${source.name}: ${result.newCount} new event${result.newCount === 1 ? '' : 's'} added`, {
              tone: 'success',
            });
            setSyncStatusText(`Updated ${source.name} · ${result.message}`);
          } else {
            pushToast(`${source.name}: ${result.message}`);
            setSyncStatusText(`Checked ${source.name} · ${result.message}`);
          }
        }
        return result;
      } catch (err) {
        const msg = extractFriendlyErrorMessage(err);
        if (!silent) pushToast(msg, { tone: 'error' });
        return null;
      } finally {
        setScanningSourceIds((prev) => {
          const next = new Set(prev);
          next.delete(source.id);
          return next;
        });
        if (!silent) setScanningLabel(null);
      }
    },
    [uid, pushToast],
  );

  const runSequentialScan = useCallback(
    async (targets: EventSource[], force: boolean, isAuto = false) => {
      if (!uid || targets.length === 0 || isBulkScanning) return;
      setIsBulkScanning(true);
      let totalNew = 0;
      let totalUpdated = 0;
      let errorCount = 0;
      let completedCount = 0;
      const expiredSources: EventSource[] = [];

      const CONCURRENCY = Math.min(3, targets.length);
      let nextIndex = 0;

      try {
        setScanningLabel(
          `${isAuto ? 'Auto-checking' : 'Checking'} ${targets.length} website${targets.length === 1 ? '' : 's'}…`,
        );

        const worker = async () => {
          while (true) {
            const idx = nextIndex++;
            if (idx >= targets.length) break;
            const src = targets[idx];
            const result = await handleScanSingleSource(src, force, true);
            completedCount += 1;
            setScanningLabel(
              `${isAuto ? 'Auto-checking' : 'Checking'} ${completedCount} of ${targets.length}: ${src.name}…`,
            );
            if (!result || result.outcome === 'error') {
              errorCount += 1;
              if (result?.sessionExpired) {
                expiredSources.push(src);
              }
            } else {
              totalNew += result.newCount;
              totalUpdated += result.updatedCount;
            }
          }
        };

        await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

        const prefix = isAuto ? 'Auto-checked' : 'Checked';
        const siteLabel = `${targets.length} website${targets.length === 1 ? '' : 's'}`;
        if (totalNew > 0 || totalUpdated > 0) {
          const parts: string[] = [];
          if (totalNew > 0) parts.push(`${totalNew} new event${totalNew === 1 ? '' : 's'}`);
          if (totalUpdated > 0) parts.push(`${totalUpdated} updated`);
          const summary = `${prefix} ${siteLabel} · ${parts.join(', ')}`;
          setSyncStatusText(summary);
          pushToast(summary, { tone: 'success' });
        } else if (errorCount === targets.length && expiredSources.length === 0) {
          const summary = `${prefix} ${siteLabel} · Unable to fetch updates (see Websites for details)`;
          setSyncStatusText(summary);
          if (!isAuto) pushToast(summary, { tone: 'error' });
        } else {
          const summary = `${prefix} ${siteLabel} · All up to date${errorCount > 0 ? ` (${errorCount} need attention)` : ''}`;
          setSyncStatusText(summary);
          if (!isAuto && expiredSources.length === 0) pushToast(summary);
        }

        if (expiredSources.length > 0) {
          const firstExpired = expiredSources[0];
          const expiredLabel =
            expiredSources.length === 1
              ? `${firstExpired.name} session expired.`
              : `${expiredSources.length} saved sessions expired (including ${firstExpired.name}).`;
          pushToast(expiredLabel, {
            tone: 'error',
            actionLabel: 'Reconnect',
            onAction: () => {
              setImportSourceId(firstExpired.id);
              setImportModalOpen(true);
            },
          });
        }
      } finally {
        setIsBulkScanning(false);
        setScanningLabel(null);
      }
    },
    [uid, isBulkScanning, handleScanSingleSource, pushToast],
  );

  // Automatic scan on app open / login for all active public & connected sites
  // (uses smart content-hash detection server-side + brief 2-min cooldown to avoid rapid-reload spam)
  useEffect(() => {
    if (!uid || !profileReady || !sourcesLoaded || !eventsLoaded) return;
    if (didAutoSyncRef.current) return;
    didAutoSyncRef.current = true;

    if (!profileRef.current?.autoSyncOnVisit) return;
    const ON_OPEN_COOLDOWN_MS = 2 * 60_000;
    const now = Date.now();
    const isAutoCheckable = (s: EventSource) =>
      s.status === 'active' &&
      (s.accessMode !== 'login-required' ||
        (s.sessionStatus === 'connected' && Boolean(s.encryptedSession)));
    const targets = sourcesRef.current.filter((s) => {
      if (!isAutoCheckable(s)) return false;
      const lastMs = timestampToMs(s.lastCheckedAt);
      return lastMs === 0 || now - lastMs >= ON_OPEN_COOLDOWN_MS;
    });
    if (targets.length > 0) {
      void runSequentialScan(targets, false, true);
    }
  }, [uid, profileReady, sourcesLoaded, eventsLoaded, runSequentialScan]);

  // Gentle 30-min check only if tab stays open across intervals (zero network when nothing is overdue)
  useEffect(() => {
    if (!uid || !profileReady) return;
    const intervalId = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (!profileRef.current?.autoSyncOnVisit) return;
      const due = sourcesRef.current.filter(
        (s) =>
          s.status === 'active' &&
          (s.accessMode !== 'login-required' ||
            (s.sessionStatus === 'connected' && Boolean(s.encryptedSession))) &&
          isSourceOverdue(s.lastCheckedAt, s.checkIntervalHours),
      );
      if (due.length > 0) {
        void runSequentialScan(due, false, true);
      }
    }, 30 * 60_000);
    return () => window.clearInterval(intervalId);
  }, [uid, profileReady, runSequentialScan]);

  const handleCheckAllUpdates = useCallback(
    async (force = false) => {
      const targets = sourcesRef.current.filter(
        (s) =>
          s.status !== 'paused' &&
          (s.accessMode !== 'login-required' ||
            (s.sessionStatus === 'connected' && Boolean(s.encryptedSession))),
      );
      if (targets.length === 0) {
        if (sourcesRef.current.some((s) => s.accessMode === 'login-required')) {
          setImportSourceId(
            sourcesRef.current.find((s) => s.accessMode === 'login-required')?.id ?? null,
          );
          setImportModalOpen(true);
          return;
        }
        pushToast('No active auto-checkable websites yet. Add a website or connect a session first.');
        return;
      }
      await runSequentialScan(targets, force, false);
    },
    [runSequentialScan, pushToast],
  );

  // --- Navigation helper that flushes & clears scrolled-past items ---
  const handleSelectView = useCallback(
    (nextView: AppView) => {
      if (nextView !== activeView) {
        void flushPendingSeen();
        setSessionPassedIds(new Set());
        setActiveView(nextView);
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }
    },
    [activeView, flushPendingSeen],
  );

  const handleSelectCategory = useCallback(
    (nextCategory: string) => {
      if (nextCategory !== selectedCategory) {
        void flushPendingSeen();
        setSessionPassedIds(new Set());
        setSelectedCategory(nextCategory);
      }
    },
    [selectedCategory, flushPendingSeen],
  );

  // --- Scroll-Past Auto-Seen Handlers ---
  const handleMarkPassedOnScroll = useCallback(
    (eventId: string) => {
      setSessionPassedIds((prev) => {
        if (prev.has(eventId)) return prev;
        const next = new Set(prev);
        next.add(eventId);
        return next;
      });
      pendingSeenFlushRef.current.add(eventId);
      scheduleSeenFlush();
    },
    [scheduleSeenFlush],
  );

  const handleKeepUnread = useCallback(
    (eventId: string) => {
      setSessionPassedIds((prev) => {
        const next = new Set(prev);
        next.delete(eventId);
        return next;
      });
      pendingSeenFlushRef.current.delete(eventId);

      const ev = eventsRef.current.find((e) => e.id === eventId);
      if (uid && ev?.seen) {
        void batchSetEventsSeen(uid, [eventId], false).catch((err) => {
          pushToast(extractFriendlyErrorMessage(err), { tone: 'error' });
        });
      }
    },
    [uid, pushToast],
  );

  const handleUndoAllPassed = useCallback(() => {
    const allPassed = Array.from(sessionPassedIds);
    if (allPassed.length === 0) return;
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    setSessionPassedIds(new Set());
    pendingSeenFlushRef.current.clear();

    const alreadyWritten = allPassed.filter(
      (id) => eventsRef.current.find((e) => e.id === id)?.seen === true,
    );
    if (uid && alreadyWritten.length > 0) {
      void batchSetEventsSeen(uid, alreadyWritten, false).catch((err) => {
        pushToast(extractFriendlyErrorMessage(err), { tone: 'error' });
      });
    }
    pushToast(`Kept ${allPassed.length} event${allPassed.length === 1 ? '' : 's'} unseen`);
  }, [sessionPassedIds, uid, pushToast]);

  const handleClearPassedNow = useCallback(() => {
    const clearedIds = Array.from(sessionPassedIds);
    if (clearedIds.length === 0) return;
    void flushPendingSeen();
    setSessionPassedIds(new Set());
    pushToast(
      `Cleared ${clearedIds.length} seen event${clearedIds.length === 1 ? '' : 's'}`,
      {
        actionLabel: 'Undo',
        onAction: () => {
          if (!uid) return;
          void batchSetEventsSeen(uid, clearedIds, false).catch((err) => {
            pushToast(extractFriendlyErrorMessage(err), { tone: 'error' });
          });
        },
      },
    );
  }, [sessionPassedIds, flushPendingSeen, uid, pushToast]);

  const scrollTrackingEnabled = Boolean(
    uid &&
      profile?.autoMarkOnScroll &&
      activeView === 'unseen' &&
      !selectedEventId &&
      !sourceModalOpen &&
      !importModalOpen &&
      !mobileMenuOpen,
  );

  const { registerRow } = useScrollSeenTracker({
    enabled: scrollTrackingEnabled,
    dwellMs: profile?.scrollDwellMs ?? 700,
    topOffsetPx: 60,
    alreadyQueuedIds: sessionPassedIds,
    onMarkPassed: handleMarkPassedOnScroll,
  });

  // --- Auth Actions (auto-falls back to redirect on mobile browsers that block popups) ---
  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('popup-closed-by-user') || msg.includes('cancelled-popup-request')) {
        setAuthError(null);
      } else if (
        msg.includes('popup-blocked') ||
        msg.includes('operation-not-supported-in-this-environment')
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch {
          setAuthError('Pop-up was blocked by your browser. Allow pop-ups for this site and try again.');
        }
      } else {
        setAuthError('Could not complete Google sign-in. Please try again.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await flushPendingSeen();
    await signOut(auth);
  };

  // --- Source CRUD Actions ---
  const handleCreateSourceAndScan = async (input: {
    url: string;
    name?: string;
    notes?: string;
    accessMode: SourceAccessMode;
    checkIntervalHours: CheckIntervalHours;
    defaultCategory?: string;
    scanImmediately: boolean;
  }) => {
    if (!uid) return;
    const created = await createSource(uid, input);
    if (input.accessMode === 'login-required') {
      pushToast(`Added ${created.name} — ready to sync from your signed-in browser`, {
        tone: 'success',
      });
      setImportSourceId(created.id);
      setImportModalOpen(true);
      return;
    }
    pushToast(`Added ${created.name}`, { tone: 'success' });
    if (input.scanImmediately) {
      void handleScanSingleSource(created, true, false);
    }
  };

  const handleImportCapturedEvents = async (
    target: { sourceId: string } | { newUrl: string; newName?: string },
    payload: CaptureImportPayload,
  ) => {
    if (!uid) return;
    let source: EventSource | undefined;
    if ('sourceId' in target) {
      source = sourcesRef.current.find((s) => s.id === target.sourceId);
      if (!source) {
        throw new Error('Selected website source could not be found.');
      }
    } else {
      const cleanKey = target.newUrl.replace(/\/+$/, '').toLowerCase();
      source = sourcesRef.current.find((s) => s.url.replace(/\/+$/, '').toLowerCase() === cleanKey);
      if (!source) {
        source = await createSource(uid, {
          url: target.newUrl,
          name: target.newName,
          accessMode: 'login-required',
          checkIntervalHours: 0,
        });
      }
    }

    const existingForSource = eventsRef.current.filter((e) => e.sourceId === source.id);
    const customCats = profileRef.current?.customCategories ?? [];
    const result = await importCaptureAndSyncSource(
      uid,
      source,
      existingForSource,
      customCats,
      payload,
    );

    const summaryMsg =
      result.newCount > 0
        ? `${source.name}: ${result.newCount} new event${result.newCount === 1 ? '' : 's'} added`
        : `${source.name}: ${result.message}`;
    if (result.newCount > 0) {
      pushToast(summaryMsg, { tone: 'success' });
      setSyncStatusText(`Synced ${source.name} · ${result.message}`);
    } else {
      pushToast(summaryMsg);
      setSyncStatusText(`Synced ${source.name} · ${result.message}`);
    }
    return summaryMsg;
  };

  const handleConnectSession = async (
    target: { sourceId: string } | { newUrl: string; newName?: string },
    payload: ConnectSessionPayload,
  ) => {
    if (!uid) return;
    let source: EventSource | undefined;
    if ('sourceId' in target) {
      source = sourcesRef.current.find((s) => s.id === target.sourceId);
      if (!source) {
        throw new Error('Selected website source could not be found.');
      }
    } else {
      const cleanKey = target.newUrl.replace(/\/+$/, '').toLowerCase();
      source = sourcesRef.current.find((s) => s.url.replace(/\/+$/, '').toLowerCase() === cleanKey);
      if (!source) {
        source = await createSource(uid, {
          url: target.newUrl,
          name: target.newName,
          accessMode: 'login-required',
          checkIntervalHours: payload.checkIntervalHours ?? 24,
        });
      }
    }

    const existingForSource = eventsRef.current.filter((e) => e.sourceId === source.id);
    const customCats = profileRef.current?.customCategories ?? [];
    const result = await connectPersistentSessionAndSync(
      uid,
      source,
      existingForSource,
      customCats,
      payload,
    );

    const summaryMsg =
      result.newCount > 0
        ? `${source.name}: Connected auto-sync & added ${result.newCount} new event${result.newCount === 1 ? '' : 's'}`
        : `${source.name}: Auto-sync session connected & verified`;
    pushToast(summaryMsg, { tone: 'success' });
    setSyncStatusText(`Connected ${source.name} · ${result.message}`);
    return summaryMsg;
  };

  const handleDisconnectSession = async (source: EventSource) => {
    if (!uid) return;
    try {
      await disconnectSourceSession(uid, source.id);
      pushToast(`Disconnected saved session for ${source.name}`);
    } catch (err) {
      pushToast(extractFriendlyErrorMessage(err), { tone: 'error' });
    }
  };

  const handleQuickAddUrl = async (url: string, name?: string, defaultCategory?: string) => {
    if (!uid) return;
    const cleanKey = url.replace(/\/+$/, '').toLowerCase();
    if (sources.some((s) => s.url.replace(/\/+$/, '').toLowerCase() === cleanKey)) {
      pushToast('You are already monitoring that website.');
      return;
    }
    const created = await createSource(uid, {
      url,
      name,
      defaultCategory,
      accessMode: 'public',
      checkIntervalHours: 24,
    });
    pushToast(`Added ${created.name} — scanning now…`);
    await handleScanSingleSource(created, true, false);
  };

  const handleUpdateSource = async (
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
  ) => {
    if (!uid) return;
    await updateSourceDetails(uid, sourceId, input);
    pushToast(`Updated ${input.name}`, { tone: 'success' });
  };

  const handleTogglePauseSource = async (source: EventSource) => {
    if (!uid) return;
    const nextStatus: SourceStatus = source.status === 'paused' ? 'active' : 'paused';
    try {
      await setSourceStatus(uid, source.id, nextStatus);
      pushToast(nextStatus === 'paused' ? `Paused ${source.name}` : `Resumed ${source.name}`);
    } catch (err) {
      pushToast(extractFriendlyErrorMessage(err), { tone: 'error' });
    }
  };

  const handleDeleteSource = async (source: EventSource, removeEvents: boolean) => {
    if (!uid) return;
    try {
      await deleteSource(uid, source.id, removeEvents);
      pushToast(`Removed ${source.name}`);
    } catch (err) {
      pushToast(extractFriendlyErrorMessage(err), { tone: 'error' });
    }
  };

  // --- Event Actions ---
  const handleToggleSaved = async (event: AggregatedEvent) => {
    if (!uid) return;
    const next = !event.saved;
    try {
      await setEventSaved(uid, event.id, next);
      pushToast(next ? 'Saved to shortlist' : 'Removed from shortlist');
    } catch (err) {
      pushToast(extractFriendlyErrorMessage(err), { tone: 'error' });
    }
  };

  const handleToggleSeen = async (event: AggregatedEvent, seen: boolean) => {
    if (!uid) return;
    setSessionPassedIds((prev) => {
      const next = new Set(prev);
      next.delete(event.id);
      return next;
    });
    pendingSeenFlushRef.current.delete(event.id);

    try {
      await batchSetEventsSeen(uid, [event.id], seen);
      pushToast(seen ? 'Marked as seen' : 'Moved back to Unseen', {
        actionLabel: 'Undo',
        onAction: () => {
          void batchSetEventsSeen(uid, [event.id], !seen);
        },
      });
    } catch (err) {
      pushToast(extractFriendlyErrorMessage(err), { tone: 'error' });
    }
  };

  const handleChangeAppStatus = async (event: AggregatedEvent, status: ApplicationStatus) => {
    if (!uid) return;
    try {
      const autoSave = (status === 'interested' || status === 'applied') && !event.saved ? true : undefined;
      await setEventApplicationStatus(uid, event.id, status, autoSave);
      if (status === 'applied') {
        pushToast('Marked as applied', { tone: 'success' });
      }
    } catch (err) {
      pushToast(extractFriendlyErrorMessage(err), { tone: 'error' });
    }
  };

  const handleSaveNote = async (event: AggregatedEvent, note: string) => {
    if (!uid) return;
    try {
      await setEventNote(uid, event.id, note);
    } catch (err) {
      pushToast(extractFriendlyErrorMessage(err), { tone: 'error' });
    }
  };

  const handleChangeCategory = async (event: AggregatedEvent, category: string) => {
    if (!uid) return;
    try {
      await setEventCategory(uid, event.id, category);
      pushToast(`Moved to ${category}`);
    } catch (err) {
      pushToast(extractFriendlyErrorMessage(err), { tone: 'error' });
    }
  };

  const handleDeleteEvent = async (event: AggregatedEvent) => {
    if (!uid) return;
    try {
      await deleteEvent(uid, event.id);
      pushToast('Event removed');
    } catch (err) {
      pushToast(extractFriendlyErrorMessage(err), { tone: 'error' });
    }
  };

  const handleUpdatePreferences = async (
    patch: Partial<
      Pick<
        UserProfile,
        'autoMarkOnScroll' | 'scrollDwellMs' | 'autoSyncOnVisit' | 'pinnedCategories' | 'customCategories'
      >
    >,
  ) => {
    if (!uid) return;
    try {
      await updateUserPreferences(uid, patch);
      pushToast('Preferences saved', { tone: 'success' });
    } catch (err) {
      pushToast(extractFriendlyErrorMessage(err), { tone: 'error' });
    }
  };

  // --- Derived Lists & Counts ---
  const pinnedSet = useMemo(
    () => new Set(profile?.pinnedCategories ?? []),
    [profile?.pinnedCategories],
  );

  const allKnownCategories = useMemo(() => {
    const discovered = events.map((e) => e.category).filter(Boolean);
    return Array.from(
      new Set([
        ...STANDARD_CATEGORIES,
        ...(profile?.customCategories ?? []),
        ...discovered,
      ]),
    );
  }, [events, profile?.customCategories]);

  // True unseen (excluding items scrolled past in this session) for sidebar counts
  const trueUnseenEvents = useMemo(
    () => events.filter((e) => !e.seen && !sessionPassedIds.has(e.id)),
    [events, sessionPassedIds],
  );

  const counts = useMemo(() => {
    const unseen = trueUnseenEvents.length;
    const saved = events.filter((e) => e.saved).length;
    const applied = events.filter((e) => e.applicationStatus === 'applied').length;
    const seen = events.filter((e) => e.seen || sessionPassedIds.has(e.id)).length;
    return {
      unseen,
      seen,
      all: events.length,
      saved,
      applied,
      sources: sources.length,
    };
  }, [trueUnseenEvents, events, sessionPassedIds, sources.length]);

  // View counts scoped to the currently active category filter so switching Unseen <-> Seen <-> All is crystal clear
  const scopedViewCounts = useMemo<ScopedViewCounts>(() => {
    const matchesCat = (ev: AggregatedEvent) => {
      if (selectedCategory === MY_INTERESTS_FILTER) return pinnedSet.has(ev.category);
      if (selectedCategory !== ALL_CATEGORIES_FILTER) return ev.category === selectedCategory;
      return true;
    };
    let unseen = 0;
    let seen = 0;
    let saved = 0;
    let applied = 0;
    for (const ev of events) {
      if (!matchesCat(ev)) continue;
      const isMarkedSeen = ev.seen || sessionPassedIds.has(ev.id);
      if (isMarkedSeen) seen += 1;
      else unseen += 1;
      if (ev.saved) saved += 1;
      if (ev.applicationStatus === 'applied') applied += 1;
    }
    return { unseen, seen, all: unseen + seen, saved, applied };
  }, [events, selectedCategory, pinnedSet, sessionPassedIds]);

  // Base view event subset before user filters
  const baseViewEvents = useMemo(() => {
    if (activeView === 'unseen') {
      // Keep items scrolled past during *this* session rendered smoothly in place until cleared/left
      return events.filter((e) => !e.seen || sessionPassedIds.has(e.id));
    }
    if (activeView === 'all') {
      return events;
    }
    if (activeView === 'saved') {
      return events.filter((e) => e.saved);
    }
    if (activeView === 'applied') {
      return events.filter((e) => e.applicationStatus === 'applied');
    }
    if (activeView === 'archive') {
      return events.filter((e) => e.seen);
    }
    return [];
  }, [activeView, events, sessionPassedIds]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = baseViewEvents.filter((ev) => {
      if (selectedCategory === MY_INTERESTS_FILTER) {
        if (!pinnedSet.has(ev.category)) return false;
      } else if (selectedCategory !== ALL_CATEGORIES_FILTER) {
        if (ev.category !== selectedCategory) return false;
      }
      if (sourceFilter !== 'all' && ev.sourceId !== sourceFilter) return false;
      if (formatFilter !== 'all' && ev.format !== formatFilter) return false;
      if (hasDeadlineOnly && !ev.applicationDeadline && !ev.deadlineDisplay) return false;
      if (q) {
        const haystack = [
          ev.title,
          ev.summary,
          ev.category,
          ev.location,
          ev.sourceName,
          ev.sourceDomain,
          ev.tags.join(' '),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === 'soonest') {
      sorted.sort((a, b) => {
        const da = a.startDate || '9999-99-99';
        const dbDate = b.startDate || '9999-99-99';
        if (da !== dbDate) return da.localeCompare(dbDate);
        return timestampToMs(b.createdAt) - timestampToMs(a.createdAt);
      });
    } else if (sortBy === 'deadline') {
      sorted.sort((a, b) => {
        const da = a.applicationDeadline || '9999-99-99';
        const dbDate = b.applicationDeadline || '9999-99-99';
        if (da !== dbDate) return da.localeCompare(dbDate);
        return timestampToMs(b.createdAt) - timestampToMs(a.createdAt);
      });
    } else if (activeView === 'archive') {
      sorted.sort((a, b) => timestampToMs(b.seenAt) - timestampToMs(a.seenAt));
    } else {
      sorted.sort((a, b) => {
        const diff = timestampToMs(b.createdAt) - timestampToMs(a.createdAt);
        if (diff !== 0) return diff;
        return a.title.localeCompare(b.title);
      });
    }
    return sorted;
  }, [
    baseViewEvents,
    selectedCategory,
    pinnedSet,
    sourceFilter,
    formatFilter,
    hasDeadlineOnly,
    searchQuery,
    sortBy,
    activeView,
  ]);

  const handleMarkAllVisibleSeen = async () => {
    if (!uid) return;
    const ids = filteredEvents.filter((e) => !e.seen).map((e) => e.id);
    if (ids.length === 0) {
      setSessionPassedIds(new Set());
      return;
    }
    pendingSeenFlushRef.current.clear();
    setSessionPassedIds(new Set());
    try {
      await batchSetEventsSeen(uid, ids, true);
      pushToast(`Marked ${ids.length} event${ids.length === 1 ? '' : 's'} as seen`, {
        actionLabel: 'Undo',
        onAction: () => {
          void batchSetEventsSeen(uid, ids, false);
        },
      });
    } catch (err) {
      pushToast(extractFriendlyErrorMessage(err), { tone: 'error' });
    }
  };

  const existingSourceUrls = useMemo(
    () => new Set(sources.map((s) => s.url.replace(/\/+$/, '').toLowerCase())),
    [sources],
  );

  const selectedEvent = useMemo(
    () => (selectedEventId ? events.find((e) => e.id === selectedEventId) ?? null : null),
    [selectedEventId, events],
  );

  const isAnyScanning = isBulkScanning || scanningSourceIds.size > 0;

  // Stable, view-aware category index so buttons never jump or show conflicting numbers across Unseen/Seen/Saved/Applied
  const viewCategoryFilterItems = useMemo<CategoryFilterItem[]>(() => {
    const map = new Map<
      string,
      { count: number; unseenCount: number; seenCount: number; totalCount: number }
    >();

    const ensure = (name: string) => {
      let entry = map.get(name);
      if (!entry) {
        entry = { count: 0, unseenCount: 0, seenCount: 0, totalCount: 0 };
        map.set(name, entry);
      }
      return entry;
    };

    for (const ev of events) {
      if (!ev.category) continue;
      const entry = ensure(ev.category);
      entry.totalCount += 1;
      const isMarkedSeen = ev.seen || sessionPassedIds.has(ev.id);
      if (isMarkedSeen) entry.seenCount += 1;
      else entry.unseenCount += 1;
    }

    for (const cat of profile?.pinnedCategories ?? []) {
      if (cat) ensure(cat);
    }

    for (const ev of baseViewEvents) {
      if (!ev.category) continue;
      if (activeView === 'unseen' && sessionPassedIds.has(ev.id)) continue;
      const entry = ensure(ev.category);
      entry.count += 1;
    }

    return Array.from(map.entries())
      .filter(([, stats]) => stats.totalCount > 0 || stats.count > 0)
      .map(([name, stats]) => ({
        name,
        count: stats.count,
        unseenCount: stats.unseenCount,
        seenCount: stats.seenCount,
        totalCount: stats.totalCount,
        isPinned: pinnedSet.has(name),
      }))
      .sort((a, b) => {
        if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  }, [events, baseViewEvents, activeView, sessionPassedIds, profile?.pinnedCategories, pinnedSet]);

  const totalInViewCount = useMemo(() => {
    if (activeView === 'unseen') {
      return baseViewEvents.filter((e) => !sessionPassedIds.has(e.id)).length;
    }
    return baseViewEvents.length;
  }, [baseViewEvents, activeView, sessionPassedIds]);

  const myInterestsInViewCount = useMemo(() => {
    return baseViewEvents.filter((e) => {
      if (activeView === 'unseen' && sessionPassedIds.has(e.id)) return false;
      return pinnedSet.has(e.category);
    }).length;
  }, [baseViewEvents, activeView, sessionPassedIds, pinnedSet]);

  // --- Initial Auth Loading Screen ---
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8F6F1] flex items-center justify-center">
        <div className="text-center">
          <p className="font-serif text-2xl font-medium text-[#1C1917]">Almanac</p>
          <p className="mt-2 text-xs font-mono text-[#78716C]">Opening your dispatch…</p>
        </div>
      </div>
    );
  }

  // --- Signed-Out Cover ---
  if (!user) {
    return (
      <>
        <WelcomeCover
          onSignIn={handleSignIn}
          signingIn={signingIn}
          authError={authError}
        />
        <OfflineIndicator />
      </>
    );
  }

  const breadcrumbTrail = (() => {
    const base = VIEW_LABELS[activeView];
    if (
      activeView !== 'sources' &&
      activeView !== 'preferences' &&
      selectedCategory !== ALL_CATEGORIES_FILTER
    ) {
      const cat =
        selectedCategory === MY_INTERESTS_FILTER ? 'My interests' : selectedCategory;
      return `${base} / ${cat}`;
    }
    return base;
  })();

  return (
    <div className="min-h-screen bg-[#F8F6F1] text-[#1C1917] flex">
      <Sidebar
        activeView={activeView}
        onSelectView={handleSelectView}
        counts={counts}
        profile={profile}
        user={user}
        onSignOut={handleSignOut}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Minimal single-row workspace top bar (strict 60px height) */}
        <header className="sticky top-0 z-30 h-[60px] bg-[#F8F6F1]/95 backdrop-blur-xs border-b border-[#E3DDD1] px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 text-[#57534E] hover:text-[#1C1917] rounded-md cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm text-[#57534E] truncate whitespace-nowrap">
              <span className="lg:hidden font-serif font-semibold text-[#1C1917] mr-2">
                Almanac
              </span>
              <span className="lg:hidden text-[#CFC7B7] mr-2">/</span>
              <span className="text-[#1C1917] font-medium">{breadcrumbTrail}</span>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setImportSourceId(null);
                setImportModalOpen(true);
              }}
              title="Connect or sync any number of login-gated websites (Google Login, portals, member hubs)"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#14532D] border border-[#14532D]/35 bg-[#ECF2EE] hover:bg-[#DFEAE3] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sync logged-in</span>
            </button>
            {sources.some(
              (s) =>
                s.accessMode !== 'login-required' ||
                (s.sessionStatus === 'connected' && Boolean(s.encryptedSession)),
            ) && (
              <button
                type="button"
                onClick={() => void handleCheckAllUpdates(false)}
                disabled={isAnyScanning}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1C1917] border border-[#CFC7B7] bg-white hover:border-[#14532D] rounded-md disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isAnyScanning ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">
                  {isAnyScanning ? 'Checking…' : 'Check updates'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setEditingSource(null);
                setSourceModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add website</span>
            </button>
          </div>
        </header>

        {/* Global error recovery banner if Firestore/network/session fails */}
        {bannerError && (
          <div
            role="alert"
            className="bg-[#FBEFEF] border-b border-[#991B1B]/25 px-5 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-[#7F1D1D]"
          >
            <span className="break-words">{bannerError}</span>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                disabled={reconnectingSession}
                onClick={() => void recoverSessionAndListeners(true)}
                className="font-semibold underline whitespace-nowrap disabled:opacity-60 cursor-pointer"
              >
                {reconnectingSession ? 'Reconnecting…' : 'Retry connection'}
              </button>
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="font-medium underline whitespace-nowrap cursor-pointer"
              >
                Sign in again
              </button>
              <button
                type="button"
                onClick={() => setBannerError(null)}
                className="font-medium opacity-80 hover:opacity-100 whitespace-nowrap cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <main className="flex-1">
          {activeView === 'sources' ? (
            <SourcesView
              sources={sources}
              syncLogs={syncLogs}
              scanningSourceIds={scanningSourceIds}
              onOpenAddModal={() => {
                setEditingSource(null);
                setSourceModalOpen(true);
              }}
              onOpenImportCapture={(sourceId) => {
                setImportSourceId(sourceId ?? null);
                setImportModalOpen(true);
              }}
              onEditSource={(src) => {
                setEditingSource(src);
                setSourceModalOpen(true);
              }}
              onScanSource={async (src, force) => {
                await handleScanSingleSource(src, force, false);
              }}
              onDisconnectSession={handleDisconnectSession}
              onScanAll={handleCheckAllUpdates}
              onTogglePause={handleTogglePauseSource}
              onDeleteSource={handleDeleteSource}
              isBulkScanning={isBulkScanning}
            />
          ) : activeView === 'preferences' ? (
            profile ? (
              <PreferencesView profile={profile} onUpdate={handleUpdatePreferences} />
            ) : (
              <div className="max-w-[760px] mx-auto px-5 sm:px-8 py-16 text-center space-y-3">
                <p className="font-serif text-xl text-[#1C1917]">Loading your preferences…</p>
                {bannerError && (
                  <button
                    type="button"
                    onClick={() => void recoverSessionAndListeners(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] cursor-pointer"
                  >
                    Retry connection
                  </button>
                )}
              </div>
            )
          ) : (
            <EventFeedView
              view={activeView}
              onSelectView={handleSelectView}
              scopedViewCounts={scopedViewCounts}
              loading={!profileReady || !sourcesLoaded || !eventsLoaded}
              events={filteredEvents}
              totalInViewCount={totalInViewCount}
              myInterestsInViewCount={myInterestsInViewCount}
              sources={sources}
              selectedCategory={selectedCategory}
              onSelectCategory={handleSelectCategory}
              categoryFilterItems={viewCategoryFilterItems}
              hasPinnedCategories={(profile?.pinnedCategories.length ?? 0) > 0}
              sourceFilter={sourceFilter}
              onSourceFilterChange={setSourceFilter}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              formatFilter={formatFilter}
              onFormatFilterChange={setFormatFilter}
              hasDeadlineOnly={hasDeadlineOnly}
              onHasDeadlineOnlyChange={setHasDeadlineOnly}
              sortBy={sortBy}
              onSortByChange={setSortBy}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              sessionPassedIds={sessionPassedIds}
              autoMarkOnScroll={profile?.autoMarkOnScroll ?? true}
              onClearPassedNow={handleClearPassedNow}
              onUndoAllPassed={handleUndoAllPassed}
              onKeepUnread={handleKeepUnread}
              onMarkAllVisibleSeen={handleMarkAllVisibleSeen}
              onSelectEvent={(ev) => setSelectedEventId(ev.id)}
              onToggleSaved={handleToggleSaved}
              onToggleSeen={handleToggleSeen}
              onQuickStatus={handleChangeAppStatus}
              registerRow={registerRow}
              onQuickAddUrl={handleQuickAddUrl}
              onCheckUpdates={() => handleCheckAllUpdates(true)}
              syncStatusText={syncStatusText}
              isScanning={isAnyScanning}
              scanningLabel={scanningLabel}
            />
          )}
        </main>
      </div>

      {/* Slide-over event detail drawer */}
      <EventDetailDrawer
        event={selectedEvent}
        allCategories={allKnownCategories}
        onClose={() => setSelectedEventId(null)}
        onToggleSaved={handleToggleSaved}
        onToggleSeen={handleToggleSeen}
        onChangeStatus={handleChangeAppStatus}
        onSaveNote={handleSaveNote}
        onChangeCategory={handleChangeCategory}
        onDelete={handleDeleteEvent}
      />

      {/* Add / edit monitored website modal */}
      <SourceModal
        open={sourceModalOpen}
        editingSource={editingSource}
        existingUrls={existingSourceUrls}
        allCategories={allKnownCategories}
        onClose={() => {
          setSourceModalOpen(false);
          setEditingSource(null);
        }}
        onCreate={handleCreateSourceAndScan}
        onUpdate={handleUpdateSource}
      />

      {/* Logged-in website sync modal (Connect Auto-Sync Session, 1-Click Clipper, Paste/HTML, Screenshots) */}
      <ImportCapturedModal
        open={importModalOpen}
        sources={sources}
        initialSourceId={importSourceId}
        onClose={() => {
          setImportModalOpen(false);
          setImportSourceId(null);
        }}
        onImport={handleImportCapturedEvents}
        onConnectSession={handleConnectSession}
        onDisconnectSession={handleDisconnectSession}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
      <OfflineIndicator />
    </div>
  );
}
