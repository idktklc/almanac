import { useCallback, useEffect, useRef } from 'react';

interface UseScrollSeenTrackerOptions {
  enabled: boolean;
  dwellMs: number;
  topOffsetPx?: number;
  alreadyQueuedIds: Set<string>;
  onMarkPassed: (eventId: string) => void;
}

/**
 * Watches unseen event rows via a single shared IntersectionObserver.
 * When a row has been visible on screen and then scrolls upward past the top
 * reading edge, triggers onMarkPassed(id) without mutating DOM height.
 */
export function useScrollSeenTracker({
  enabled,
  dwellMs,
  topOffsetPx = 64,
  alreadyQueuedIds,
  onMarkPassed,
}: UseScrollSeenTrackerOptions) {
  const elementsRef = useRef<Map<string, HTMLElement>>(new Map());
  const visibleSinceRef = useRef<Map<string, number>>(new Map());
  const observerRef = useRef<IntersectionObserver | null>(null);
  const lastScrollYRef = useRef<number>(typeof window !== 'undefined' ? window.scrollY : 0);

  const callbackRef = useRef(onMarkPassed);
  callbackRef.current = onMarkPassed;

  const queuedRef = useRef(alreadyQueuedIds);
  queuedRef.current = alreadyQueuedIds;

  const dwellRef = useRef(dwellMs);
  dwellRef.current = dwellMs;

  useEffect(() => {
    if (!enabled) {
      visibleSinceRef.current.clear();
      observerRef.current?.disconnect();
      observerRef.current = null;
      return;
    }

    lastScrollYRef.current = window.scrollY;
    const handleScrollTrack = () => {
      lastScrollYRef.current = window.scrollY;
    };
    window.addEventListener('scroll', handleScrollTrack, { passive: true });

    const observer = new IntersectionObserver(
      (entries) => {
        const now = performance.now();
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.eventId;
          if (!id || queuedRef.current.has(id)) continue;

          if (entry.isIntersecting) {
            if (!visibleSinceRef.current.has(id)) {
              visibleSinceRef.current.set(id, now);
            }
          } else {
            const enteredAt = visibleSinceRef.current.get(id);
            // Only mark when row exited above the top viewport edge after dwell
            const exitedAbove = entry.boundingClientRect.bottom <= topOffsetPx + 24;
            if (enteredAt !== undefined && exitedAbove) {
              const dwelt = now - enteredAt;
              if (dwelt >= dwellRef.current) {
                visibleSinceRef.current.delete(id);
                callbackRef.current(id);
              } else {
                visibleSinceRef.current.delete(id);
              }
            } else if (!exitedAbove) {
              // Exited downward (user scrolled back up) — reset dwell timer
              visibleSinceRef.current.delete(id);
            }
          }
        }
      },
      {
        root: null,
        rootMargin: `-${topOffsetPx}px 0px 0px 0px`,
        threshold: [0, 0.25],
      },
    );

    observerRef.current = observer;
    elementsRef.current.forEach((el) => observer.observe(el));

    return () => {
      window.removeEventListener('scroll', handleScrollTrack);
      observer.disconnect();
      observerRef.current = null;
      visibleSinceRef.current.clear();
    };
  }, [enabled, topOffsetPx]);

  const registerRow = useCallback((eventId: string, el: HTMLElement | null) => {
    const prev = elementsRef.current.get(eventId);
    if (prev && prev !== el) {
      observerRef.current?.unobserve(prev);
      elementsRef.current.delete(eventId);
      visibleSinceRef.current.delete(eventId);
    }
    if (el) {
      elementsRef.current.set(eventId, el);
      observerRef.current?.observe(el);
    }
  }, []);

  return { registerRow };
}
