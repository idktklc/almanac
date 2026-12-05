import type { Timestamp } from 'firebase/firestore';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export type AppView = 'unseen' | 'archive' | 'all' | 'saved' | 'applied' | 'sources' | 'preferences';

export type SourceStatus = 'active' | 'paused' | 'error';

export type SourceAccessMode = 'public' | 'login-required';

export type SessionConnectionStatus = 'none' | 'connected' | 'expired';

export type CheckIntervalHours = 0 | 6 | 12 | 24;

export type ScrollDwellMs = 400 | 700 | 1200;

export type EventFormat = 'in-person' | 'online' | 'hybrid' | 'unspecified';

export type ApplicationStatus = 'none' | 'interested' | 'applied' | 'archived';

export type SyncMethod =
  | 'direct'
  | 'url-context'
  | 'search-grounding'
  | 'unchanged'
  | 'browser-clip'
  | 'pasted-content'
  | 'screenshot-vision'
  | 'authenticated-fetch';

export type SyncOutcome = 'updated' | 'unchanged' | 'error';

export type SortOption = 'newest' | 'soonest' | 'deadline';

export type FormatFilter = 'all' | 'in-person' | 'online' | 'hybrid';

export type ViewMode = 'grid' | 'list';

export interface UserProfile {
  ownerId: string;
  displayName: string;
  email: string;
  photoUrl: string;
  autoMarkOnScroll: boolean;
  scrollDwellMs: ScrollDwellMs;
  autoSyncOnVisit: boolean;
  pinnedCategories: string[];
  customCategories: string[];
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface EventSource {
  id: string;
  ownerId: string;
  url: string;
  domain: string;
  name: string;
  notes: string;
  status: SourceStatus;
  accessMode?: SourceAccessMode;
  sessionStatus?: SessionConnectionStatus;
  sessionHint?: string;
  encryptedSession?: string;
  checkIntervalHours: CheckIntervalHours;
  defaultCategory: string;
  lastCheckedAt: Timestamp | null;
  lastUpdatedAt: Timestamp | null;
  lastContentHash: string;
  lastSyncSummary: string;
  eventCount: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface AggregatedEvent {
  id: string;
  ownerId: string;
  sourceId: string;
  sourceName: string;
  sourceDomain: string;
  sourceUrl: string;
  title: string;
  summary: string;
  eventUrl: string;
  applyUrl: string;
  groundingUrl: string;
  imageUrl?: string;
  category: string;
  tags: string[];
  startDate: string;
  endDate: string;
  dateDisplay: string;
  applicationDeadline: string;
  deadlineDisplay: string;
  location: string;
  format: EventFormat;
  cost: string;
  seen: boolean;
  seenAt: Timestamp | null;
  saved: boolean;
  savedAt: Timestamp | null;
  applicationStatus: ApplicationStatus;
  appliedAt: Timestamp | null;
  userNote: string;
  contentFingerprint: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface SyncLog {
  id: string;
  ownerId: string;
  sourceId: string;
  sourceName: string;
  method: SyncMethod;
  outcome: SyncOutcome;
  newCount: number;
  updatedCount: number;
  message: string;
  createdAt: Timestamp | null;
}

export interface ScannedEventPayload {
  eventId: string;
  title: string;
  summary: string;
  eventUrl: string;
  applyUrl: string;
  groundingUrl: string;
  imageUrl?: string;
  category: string;
  tags: string[];
  startDate: string;
  endDate: string;
  dateDisplay: string;
  applicationDeadline: string;
  deadlineDisplay: string;
  location: string;
  format: EventFormat;
  cost: string;
  contentFingerprint: string;
}

export interface ScanApiResponse {
  outcome: SyncOutcome;
  method: SyncMethod;
  contentHash: string;
  siteName: string;
  events: ScannedEventPayload[];
  groundingSources: Array<{ title: string; uri: string }>;
  message: string;
  requiresLogin?: boolean;
  sessionExpired?: boolean;
  encryptedSession?: string;
  sessionHint?: string;
}

export interface ScanSourceResult {
  sourceId: string;
  sourceName: string;
  outcome: SyncOutcome;
  method: SyncMethod;
  newCount: number;
  updatedCount: number;
  message: string;
  requiresLogin?: boolean;
  sessionExpired?: boolean;
}

export interface ToastItem {
  id: string;
  message: string;
  tone?: 'default' | 'success' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}
