import type { Timestamp } from 'firebase/firestore';

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const LIMITS = {
  id: 128,
  displayName: 120,
  email: 254,
  photoUrl: 500,
  url: 1000,
  domain: 255,
  sourceName: 120,
  notes: 400,
  category: 48,
  contentHash: 128,
  syncSummary: 300,
  title: 220,
  summary: 1200,
  tag: 40,
  maxTags: 4,
  maxCategories: 15,
  isoDate: 32,
  dateDisplay: 100,
  location: 140,
  cost: 80,
  userNote: 800,
  logMessage: 300,
} as const;

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const HTTP_URL_PATTERN = /^https?:\/\/.+/i;

export function truncate(value: string | null | undefined, max: number): string {
  if (!value) return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, max);
}

export function truncateMultiline(value: string | null | undefined, max: number): string {
  if (!value) return '';
  return value.trim().slice(0, max);
}

export function safeHref(raw: string | null | undefined): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!HTTP_URL_PATTERN.test(trimmed)) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function normalizeWebsiteUrl(rawInput: string): {
  ok: true;
  url: string;
  domain: string;
  suggestedName: string;
} | {
  ok: false;
  error: string;
} {
  let trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter a website URL to monitor.' };
  }
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    trimmed = `https://${trimmed}`;
  }
  if (trimmed.length > LIMITS.url) {
    return { ok: false, error: `Website link must be ${LIMITS.url} characters or fewer.` };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'That does not look like a valid website address.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only http:// and https:// website links are supported.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Remove embedded credentials from the website link.' };
  }
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (
    !host ||
    !host.includes('.') ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return { ok: false, error: 'Enter a public website domain (for example, devpost.com/hackathons).' };
  }

  const domain = host.replace(/^www\./, '').slice(0, LIMITS.domain);
  const firstLabel = domain.split('.')[0] || domain;
  const pathHint = parsed.pathname
    .split('/')
    .filter(Boolean)
    .slice(0, 1)
    .map((s) => s.replace(/[-_]+/g, ' '))
    .join('');

  const cap = (str: string) =>
    str
      .split(' ')
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');

  const suggestedName = truncate(
    pathHint && pathHint.length <= 24 ? `${cap(firstLabel)} ${cap(pathHint)}` : cap(firstLabel),
    LIMITS.sourceName,
  );

  return {
    ok: true,
    url: parsed.toString().slice(0, LIMITS.url),
    domain,
    suggestedName,
  };
}

export function sanitizeCategoryLabel(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, LIMITS.category);
}

export function generateSafeDocId(prefix: string): string {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`.slice(0, LIMITS.id);
}

export function timestampToMs(ts: Timestamp | null | undefined): number {
  if (!ts) return 0;
  try {
    return ts.toMillis();
  } catch {
    return 0;
  }
}

export function formatRelativeTime(ts: Timestamp | null | undefined): string {
  const ms = timestampToMs(ts);
  if (!ms) return 'Never';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return 'Yesterday';
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatShortDateTime(ts: Timestamp | null | undefined): string {
  const ms = timestampToMs(ts);
  if (!ms) return 'Not checked yet';
  return new Date(ms).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatTodayEdition(): string {
  return new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export interface DeadlineMeta {
  label: string;
  isUrgent: boolean;
  isPast: boolean;
  daysLeft: number | null;
}

export function getDeadlineMeta(isoDate: string, displayText: string): DeadlineMeta | null {
  if (!isoDate && !displayText) return null;
  if (isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    const today = new Date();
    const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
    const [y, m, d] = isoDate.split('-').map(Number);
    const targetUtc = Date.UTC(y, m - 1, d);
    const daysLeft = Math.round((targetUtc - todayUtc) / 86_400_000);
    const formatted = new Date(targetUtc).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });

    if (daysLeft < 0) {
      return { label: `Closed ${formatted}`, isUrgent: false, isPast: true, daysLeft };
    }
    if (daysLeft === 0) {
      return { label: 'Closes today', isUrgent: true, isPast: false, daysLeft: 0 };
    }
    if (daysLeft === 1) {
      return { label: 'Closes tomorrow', isUrgent: true, isPast: false, daysLeft: 1 };
    }
    if (daysLeft <= 7) {
      return { label: `Closes in ${daysLeft}d (${formatted})`, isUrgent: true, isPast: false, daysLeft };
    }
    return { label: `Apply by ${formatted}`, isUrgent: false, isPast: false, daysLeft };
  }
  const clean = displayText.trim();
  if (!clean) return null;
  const label = /^close|apply|due|deadline/i.test(clean) ? clean : `Deadline: ${clean}`;
  return { label, isUrgent: false, isPast: false, daysLeft: null };
}

export function formatLabel(fmt: string): string {
  switch (fmt) {
    case 'in-person':
      return 'In-person';
    case 'online':
      return 'Online';
    case 'hybrid':
      return 'Hybrid';
    default:
      return '';
  }
}

export function isSourceOverdue(lastCheckedAt: Timestamp | null, intervalHours: number): boolean {
  if (intervalHours <= 0) return false;
  const lastMs = timestampToMs(lastCheckedAt);
  if (!lastMs) return true;
  return Date.now() - lastMs >= intervalHours * 3_600_000;
}
