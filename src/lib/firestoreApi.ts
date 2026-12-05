import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  OperationType,
  type AggregatedEvent,
  type ApplicationStatus,
  type CheckIntervalHours,
  type EventSource,
  type ScanApiResponse,
  type ScanSourceResult,
  type ScrollDwellMs,
  type SourceAccessMode,
  type SourceStatus,
  type UserProfile,
} from '../types';
import { auth, db, handleFirestoreError, isAuthOrPermissionError } from './firebase';
import {
  generateSafeDocId,
  LIMITS,
  normalizeWebsiteUrl,
  safeHref,
  sanitizeCategoryLabel,
  truncate,
  truncateMultiline,
} from './validation';

const MAX_BATCH_WRITES = 400;

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const displayName = truncate(
    user.displayName || user.email?.split('@')[0] || 'Reader',
    LIMITS.displayName,
  );
  const email = truncate(user.email || '', LIMITS.email);
  const photoUrl = safeHref(user.photoURL)?.slice(0, LIMITS.photoUrl) || '';

  const runEnsure = async (): Promise<UserProfile> => {
    const snap = await getDoc(ref);

    if (!snap.exists()) {
      const payload = {
        ownerId: user.uid,
        displayName,
        email,
        photoUrl,
        autoMarkOnScroll: true,
        scrollDwellMs: 700 as ScrollDwellMs,
        autoSyncOnVisit: true,
        pinnedCategories: [] as string[],
        customCategories: [] as string[],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      return {
        ...payload,
        createdAt: null,
        updatedAt: null,
      };
    }

    const existing = snap.data() as UserProfile;
    if (
      existing.displayName !== displayName ||
      existing.email !== email ||
      existing.photoUrl !== photoUrl
    ) {
      // Non-critical display metadata refresh — never block workspace access if this fails
      try {
        await updateDoc(ref, {
          displayName,
          email,
          photoUrl,
          updatedAt: serverTimestamp(),
        });
      } catch (syncErr) {
        console.warn('Non-critical profile display sync skipped:', syncErr);
      }
    }
    return {
      ...existing,
      displayName: existing.displayName || displayName,
      email: existing.email || email,
      photoUrl: existing.photoUrl || photoUrl,
    };
  };

  try {
    // Ensure Firebase Auth ID token is ready before initial Firestore read/write
    await user.getIdToken(false).catch(() => undefined);
    return await runEnsure();
  } catch (err) {
    if (isAuthOrPermissionError(err)) {
      try {
        await user.getIdToken(true);
        return await runEnsure();
      } catch (retryErr) {
        handleFirestoreError(retryErr, OperationType.WRITE, path);
      }
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserPreferences(
  uid: string,
  patch: Partial<
    Pick<
      UserProfile,
      'autoMarkOnScroll' | 'scrollDwellMs' | 'autoSyncOnVisit' | 'pinnedCategories' | 'customCategories'
    >
  >,
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const safePatch: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (typeof patch.autoMarkOnScroll === 'boolean') {
    safePatch.autoMarkOnScroll = patch.autoMarkOnScroll;
  }
  if (patch.scrollDwellMs && [400, 700, 1200].includes(patch.scrollDwellMs)) {
    safePatch.scrollDwellMs = patch.scrollDwellMs;
  }
  if (typeof patch.autoSyncOnVisit === 'boolean') {
    safePatch.autoSyncOnVisit = patch.autoSyncOnVisit;
  }
  if (Array.isArray(patch.pinnedCategories)) {
    safePatch.pinnedCategories = Array.from(
      new Set(patch.pinnedCategories.map(sanitizeCategoryLabel).filter(Boolean)),
    ).slice(0, LIMITS.maxCategories);
  }
  if (Array.isArray(patch.customCategories)) {
    safePatch.customCategories = Array.from(
      new Set(patch.customCategories.map(sanitizeCategoryLabel).filter(Boolean)),
    ).slice(0, LIMITS.maxCategories);
  }

  try {
    await updateDoc(ref, safePatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export interface CreateSourceInput {
  url: string;
  name?: string;
  notes?: string;
  accessMode?: SourceAccessMode;
  checkIntervalHours: CheckIntervalHours;
  defaultCategory?: string;
}

export async function createSource(uid: string, input: CreateSourceInput): Promise<EventSource> {
  const normalized = normalizeWebsiteUrl(input.url);
  if (!normalized.ok) {
    throw new Error(normalized.error);
  }
  const sourceId = generateSafeDocId('src');
  const path = `users/${uid}/sources/${sourceId}`;
  const ref = doc(db, 'users', uid, 'sources', sourceId);
  const name = truncate(input.name || normalized.suggestedName, LIMITS.sourceName) || normalized.domain;
  const notes = truncateMultiline(input.notes, LIMITS.notes);
  const defaultCategory = sanitizeCategoryLabel(input.defaultCategory || '');
  const accessMode: SourceAccessMode = input.accessMode === 'login-required' ? 'login-required' : 'public';
  const checkIntervalHours: CheckIntervalHours =
    accessMode === 'login-required'
      ? 0
      : [0, 6, 12, 24].includes(input.checkIntervalHours)
        ? input.checkIntervalHours
        : 24;

  const payload = {
    ownerId: uid,
    url: normalized.url,
    domain: normalized.domain,
    name,
    notes,
    status: 'active' as SourceStatus,
    accessMode,
    checkIntervalHours,
    defaultCategory,
    lastCheckedAt: null,
    lastUpdatedAt: null,
    lastContentHash: '',
    lastSyncSummary:
      accessMode === 'login-required'
        ? 'Login-gated · ready to sync from your signed-in browser'
        : 'Pending first check',
    eventCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
    return {
      id: sourceId,
      ...payload,
      createdAt: null,
      updatedAt: null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export interface UpdateSourceInput {
  url: string;
  name: string;
  notes: string;
  accessMode?: SourceAccessMode;
  checkIntervalHours: CheckIntervalHours;
  defaultCategory: string;
  status: SourceStatus;
}

export async function updateSourceDetails(
  uid: string,
  sourceId: string,
  input: UpdateSourceInput,
): Promise<void> {
  const normalized = normalizeWebsiteUrl(input.url);
  if (!normalized.ok) {
    throw new Error(normalized.error);
  }
  const accessMode: SourceAccessMode = input.accessMode === 'login-required' ? 'login-required' : 'public';
  const path = `users/${uid}/sources/${sourceId}`;
  const ref = doc(db, 'users', uid, 'sources', sourceId);
  try {
    await updateDoc(ref, {
      url: normalized.url,
      domain: normalized.domain,
      name: truncate(input.name || normalized.suggestedName, LIMITS.sourceName) || normalized.domain,
      notes: truncateMultiline(input.notes, LIMITS.notes),
      accessMode,
      checkIntervalHours: [0, 6, 12, 24].includes(input.checkIntervalHours)
        ? input.checkIntervalHours
        : accessMode === 'login-required'
          ? 0
          : 24,
      defaultCategory: sanitizeCategoryLabel(input.defaultCategory || ''),
      status: input.status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function setSourceStatus(
  uid: string,
  sourceId: string,
  status: SourceStatus,
): Promise<void> {
  const path = `users/${uid}/sources/${sourceId}`;
  const ref = doc(db, 'users', uid, 'sources', sourceId);
  try {
    await updateDoc(ref, {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSource(
  uid: string,
  sourceId: string,
  removeAssociatedEvents: boolean,
): Promise<void> {
  const sourcePath = `users/${uid}/sources/${sourceId}`;
  try {
    if (removeAssociatedEvents) {
      const evQuery = query(
        collection(db, 'users', uid, 'events'),
        where('ownerId', '==', uid),
        where('sourceId', '==', sourceId),
        limit(400),
      );
      const evSnap = await getDocs(evQuery);
      if (!evSnap.empty) {
        const batch = writeBatch(db);
        evSnap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    }

    const logQuery = query(
      collection(db, 'users', uid, 'syncLogs'),
      where('ownerId', '==', uid),
      where('sourceId', '==', sourceId),
      limit(100),
    );
    const logSnap = await getDocs(logQuery);
    if (!logSnap.empty) {
      const batch = writeBatch(db);
      logSnap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }

    await deleteDoc(doc(db, 'users', uid, 'sources', sourceId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, sourcePath);
  }
}

const RETRYABLE_HTTP_STATUSES = new Set([408, 429, 502, 503, 504]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function authedPostWithRetry(
  user: User,
  url: string,
  payload: Record<string, unknown>,
  maxNetworkRetries = 2,
): Promise<Response> {
  let token = await user.getIdToken(false);
  let didRefreshToken = false;
  let attempt = 0;

  while (true) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      // Automatically recover from a stale mobile/tab auth token without prompting
      if (response.status === 401 && !didRefreshToken) {
        didRefreshToken = true;
        token = await user.getIdToken(true);
        continue;
      }

      if (RETRYABLE_HTTP_STATUSES.has(response.status) && attempt < maxNetworkRetries) {
        attempt += 1;
        await sleep(500 * attempt);
        continue;
      }

      return response;
    } catch (err) {
      if (attempt < maxNetworkRetries) {
        attempt += 1;
        await sleep(600 * attempt);
        continue;
      }
      throw err;
    }
  }
}

export async function scanAndSyncSource(
  uid: string,
  source: EventSource,
  existingSourceEvents: AggregatedEvent[],
  customCategories: string[],
  force = false,
): Promise<ScanSourceResult> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.uid !== uid) {
    throw new Error('Please sign in again to scan websites.');
  }

  let response: Response;
  try {
    response = await authedPostWithRetry(currentUser, '/api/sources/scan', {
      sourceId: source.id,
      url: source.url,
      defaultCategory: source.defaultCategory,
      customCategories: customCategories.slice(0, LIMITS.maxCategories),
      lastContentHash: force ? '' : source.lastContentHash,
      force,
      encryptedSession:
        source.sessionStatus === 'connected' && source.encryptedSession
          ? source.encryptedSession
          : undefined,
    });
  } catch {
    const errMsg = 'Network error while reaching the scanning service.';
    await recordSourceScanError(uid, source, errMsg);
    return {
      sourceId: source.id,
      sourceName: source.name,
      outcome: 'error',
      method: 'direct',
      newCount: 0,
      updatedCount: 0,
      message: errMsg,
    };
  }

  let data: ScanApiResponse & { error?: string };
  try {
    data = (await response.json()) as ScanApiResponse & { error?: string };
  } catch {
    const errMsg = `Scan failed with HTTP ${response.status}.`;
    await recordSourceScanError(uid, source, errMsg);
    return {
      sourceId: source.id,
      sourceName: source.name,
      outcome: 'error',
      method: 'direct',
      newCount: 0,
      updatedCount: 0,
      message: errMsg,
    };
  }

  if (!response.ok) {
    const errMsg = truncate(data.error || `Scan failed (HTTP ${response.status}).`, LIMITS.syncSummary);
    await recordSourceScanError(
      uid,
      source,
      errMsg,
      Boolean(data.requiresLogin),
      Boolean(data.sessionExpired),
    );
    return {
      sourceId: source.id,
      sourceName: source.name,
      outcome: 'error',
      method: source.sessionStatus === 'connected' ? 'authenticated-fetch' : 'direct',
      newCount: 0,
      updatedCount: 0,
      message: errMsg,
      requiresLogin: Boolean(data.requiresLogin),
      sessionExpired: Boolean(data.sessionExpired),
    };
  }

  return persistScannedEventsBatch(uid, source, existingSourceEvents, data);
}

export interface ConnectSessionPayload {
  curlCommand?: string;
  apiUrl?: string;
  cookieHeader?: string;
  authHeader?: string;
  checkIntervalHours?: CheckIntervalHours;
}

export async function connectPersistentSessionAndSync(
  uid: string,
  source: EventSource,
  existingSourceEvents: AggregatedEvent[],
  customCategories: string[],
  input: ConnectSessionPayload,
): Promise<ScanSourceResult> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.uid !== uid) {
    throw new Error('Please sign in again to connect a session.');
  }

  const response = await authedPostWithRetry(currentUser, '/api/sources/connect-session', {
    sourceId: source.id,
    url: source.url,
    apiUrl: input.apiUrl,
    curlCommand: input.curlCommand,
    cookieHeader: input.cookieHeader,
    authHeader: input.authHeader,
    defaultCategory: source.defaultCategory,
    customCategories: customCategories.slice(0, LIMITS.maxCategories),
  });

  let data: ScanApiResponse & { error?: string };
  try {
    data = (await response.json()) as ScanApiResponse & { error?: string };
  } catch {
    throw new Error(`Connection failed with HTTP ${response.status}.`);
  }

  if (!response.ok) {
    throw new Error(data.error || `Connection failed (HTTP ${response.status}).`);
  }

  const nextCadence: CheckIntervalHours =
    input.checkIntervalHours && [6, 12, 24].includes(input.checkIntervalHours)
      ? input.checkIntervalHours
      : source.checkIntervalHours > 0
        ? source.checkIntervalHours
        : 24;

  return persistScannedEventsBatch(uid, source, existingSourceEvents, data, {
    accessMode: 'login-required',
    sessionStatus: 'connected',
    sessionHint: data.sessionHint,
    encryptedSession: data.encryptedSession,
    checkIntervalHours: nextCadence,
  });
}

export async function disconnectSourceSession(uid: string, sourceId: string): Promise<void> {
  const path = `users/${uid}/sources/${sourceId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'sources', sourceId), {
      sessionStatus: 'none',
      sessionHint: '',
      encryptedSession: '',
      checkIntervalHours: 0,
      lastSyncSummary: 'Session disconnected · manual signed-in sync only',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export interface CaptureImportPayload {
  mode: 'browser-clip' | 'pasted-content' | 'screenshot-vision' | 'authenticated-fetch';
  content?: string;
  images?: Array<{ mimeType: string; data: string }>;
  cookieHeader?: string;
  authHeader?: string;
}

export async function importCaptureAndSyncSource(
  uid: string,
  source: EventSource,
  existingSourceEvents: AggregatedEvent[],
  customCategories: string[],
  capture: CaptureImportPayload,
): Promise<ScanSourceResult> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.uid !== uid) {
    throw new Error('Please sign in again to import events.');
  }

  const response = await authedPostWithRetry(currentUser, '/api/sources/import-capture', {
    sourceId: source.id,
    url: source.url,
    mode: capture.mode,
    defaultCategory: source.defaultCategory,
    customCategories: customCategories.slice(0, LIMITS.maxCategories),
    content: capture.content,
    images: capture.images,
    cookieHeader: capture.cookieHeader,
    authHeader: capture.authHeader,
  });

  let data: ScanApiResponse & { error?: string };
  try {
    data = (await response.json()) as ScanApiResponse & { error?: string };
  } catch {
    throw new Error(`Import failed with HTTP ${response.status}.`);
  }

  if (!response.ok) {
    throw new Error(data.error || `Import failed (HTTP ${response.status}).`);
  }

  return persistScannedEventsBatch(uid, source, existingSourceEvents, data, {
    accessMode: 'login-required',
  });
}

interface SessionPatchOptions {
  accessMode?: SourceAccessMode;
  sessionStatus?: 'none' | 'connected' | 'expired';
  sessionHint?: string;
  encryptedSession?: string;
  checkIntervalHours?: CheckIntervalHours;
}

async function persistScannedEventsBatch(
  uid: string,
  source: EventSource,
  existingSourceEvents: AggregatedEvent[],
  data: ScanApiResponse,
  sessionOptions?: SessionPatchOptions,
): Promise<ScanSourceResult> {
  const existingById = new Map<string, AggregatedEvent>();
  const existingImageCounts = new Map<string, number>();
  for (const ev of existingSourceEvents) {
    existingById.set(ev.id, ev);
    if (ev.imageUrl) {
      existingImageCounts.set(ev.imageUrl, (existingImageCounts.get(ev.imageUrl) || 0) + 1);
    }
  }

  const batch = writeBatch(db);
  let newCount = 0;
  let updatedCount = 0;

  for (const incoming of data.events) {
    const eventUrl = safeHref(incoming.eventUrl) || source.url;
    const applyUrl = safeHref(incoming.applyUrl) || '';
    const groundingUrl = safeHref(incoming.groundingUrl) || '';
    const imageUrl = safeHref(incoming.imageUrl) || '';
    const tags = Array.isArray(incoming.tags)
      ? incoming.tags.map((t) => truncate(t, LIMITS.tag)).filter(Boolean).slice(0, LIMITS.maxTags)
      : [];
    const title = truncate(incoming.title, LIMITS.title);
    if (!title) continue;

    const category = sanitizeCategoryLabel(incoming.category || source.defaultCategory || 'Other') || 'Other';
    const format = ['in-person', 'online', 'hybrid', 'unspecified'].includes(incoming.format)
      ? incoming.format
      : 'unspecified';

    const existing = existingById.get(incoming.eventId);
    const evRef = doc(db, 'users', uid, 'events', incoming.eventId);

    if (!existing) {
      newCount += 1;
      batch.set(evRef, {
        ownerId: uid,
        sourceId: source.id,
        sourceName: truncate(source.name, LIMITS.sourceName),
        sourceDomain: truncate(source.domain, LIMITS.domain),
        sourceUrl: source.url,
        title,
        summary: truncate(incoming.summary, LIMITS.summary),
        eventUrl: eventUrl.slice(0, LIMITS.url),
        applyUrl: applyUrl.slice(0, LIMITS.url),
        groundingUrl: groundingUrl.slice(0, LIMITS.url),
        imageUrl: imageUrl.slice(0, LIMITS.url),
        category,
        tags,
        startDate: truncate(incoming.startDate, LIMITS.isoDate),
        endDate: truncate(incoming.endDate, LIMITS.isoDate),
        dateDisplay: truncate(incoming.dateDisplay, LIMITS.dateDisplay) || 'Date TBA',
        applicationDeadline: truncate(incoming.applicationDeadline, LIMITS.isoDate),
        deadlineDisplay: truncate(incoming.deadlineDisplay, LIMITS.dateDisplay),
        location: truncate(incoming.location, LIMITS.location) || 'Location TBA',
        format,
        cost: truncate(incoming.cost, LIMITS.cost),
        seen: false,
        seenAt: null,
        saved: false,
        savedAt: null,
        applicationStatus: 'none' as ApplicationStatus,
        appliedAt: null,
        userNote: '',
        contentFingerprint: truncate(incoming.contentFingerprint, LIMITS.contentHash) || incoming.eventId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const incomingImage = imageUrl.slice(0, LIMITS.url);
      const existingImage = existing.imageUrl || '';
      const existingWasRepeatedLogo =
        Boolean(existingImage) && (existingImageCounts.get(existingImage) || 0) >= 3;
      const nextImageUrl = incomingImage || (existingWasRepeatedLogo ? '' : existingImage);
      const imageChanged = nextImageUrl !== existingImage;

      if (existing.contentFingerprint !== incoming.contentFingerprint || imageChanged) {
        updatedCount += 1;
        // Only update AI-extracted fields — preserve user's seen, saved, applicationStatus, and note!
        batch.update(evRef, {
          sourceName: truncate(source.name, LIMITS.sourceName),
          title,
          summary: truncate(incoming.summary, LIMITS.summary),
          eventUrl: eventUrl.slice(0, LIMITS.url),
          applyUrl: applyUrl.slice(0, LIMITS.url),
          groundingUrl: groundingUrl.slice(0, LIMITS.url),
          imageUrl: nextImageUrl,
          category,
          tags,
          startDate: truncate(incoming.startDate, LIMITS.isoDate),
          endDate: truncate(incoming.endDate, LIMITS.isoDate),
          dateDisplay: truncate(incoming.dateDisplay, LIMITS.dateDisplay) || 'Date TBA',
          applicationDeadline: truncate(incoming.applicationDeadline, LIMITS.isoDate),
          deadlineDisplay: truncate(incoming.deadlineDisplay, LIMITS.dateDisplay),
          location: truncate(incoming.location, LIMITS.location) || 'Location TBA',
          format,
          cost: truncate(incoming.cost, LIMITS.cost),
          contentFingerprint: truncate(incoming.contentFingerprint, LIMITS.contentHash) || existing.contentFingerprint,
          updatedAt: serverTimestamp(),
        });
      }
    }
  }

  const hasChanges = newCount > 0 || updatedCount > 0;
  const totalCount = Math.min(10_000, existingSourceEvents.length + newCount);
  let summaryText = 'No new events';
  if (newCount > 0 && updatedCount > 0) {
    summaryText = `${newCount} new, ${updatedCount} updated`;
  } else if (newCount > 0) {
    summaryText = `${newCount} new event${newCount === 1 ? '' : 's'} added`;
  } else if (updatedCount > 0) {
    summaryText = `${updatedCount} event${updatedCount === 1 ? '' : 's'} updated`;
  } else if (data.events.length === 0 && existingSourceEvents.length === 0) {
    summaryText = 'Checked — no upcoming events found';
  } else if (data.events.length > 0 && !hasChanges) {
    summaryText = `Checked ${data.events.length} events — all already tracked`;
  }

  const sourceRef = doc(db, 'users', uid, 'sources', source.id);
  const sourcePatch: Record<string, unknown> = {
    status: 'active',
    lastCheckedAt: serverTimestamp(),
    lastContentHash: truncate(data.contentHash || source.lastContentHash, LIMITS.contentHash),
    lastSyncSummary: truncate(summaryText, LIMITS.syncSummary),
    eventCount: totalCount,
    updatedAt: serverTimestamp(),
  };
  if (sessionOptions?.accessMode) {
    sourcePatch.accessMode = sessionOptions.accessMode;
  }
  if (sessionOptions?.sessionStatus) {
    sourcePatch.sessionStatus = sessionOptions.sessionStatus;
  }
  if (typeof sessionOptions?.sessionHint === 'string') {
    sourcePatch.sessionHint = truncate(sessionOptions.sessionHint, 160);
  }
  if (typeof sessionOptions?.encryptedSession === 'string' && sessionOptions.encryptedSession) {
    sourcePatch.encryptedSession = sessionOptions.encryptedSession;
  } else if (typeof data.encryptedSession === 'string' && data.encryptedSession) {
    // Persist silently refreshed cookies from automatic session check
    sourcePatch.encryptedSession = data.encryptedSession;
  }
  if (typeof sessionOptions?.checkIntervalHours === 'number') {
    sourcePatch.checkIntervalHours = sessionOptions.checkIntervalHours;
  }
  if (hasChanges) {
    sourcePatch.lastUpdatedAt = serverTimestamp();
  }
  batch.update(sourceRef, sourcePatch);

  const logId = generateSafeDocId('log');
  const logRef = doc(db, 'users', uid, 'syncLogs', logId);
  batch.set(logRef, {
    ownerId: uid,
    sourceId: source.id,
    sourceName: truncate(source.name, LIMITS.sourceName),
    method: data.method,
    outcome: hasChanges ? 'updated' : 'unchanged',
    newCount,
    updatedCount,
    message: truncate(summaryText, LIMITS.logMessage),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/events`);
  }

  return {
    sourceId: source.id,
    sourceName: source.name,
    outcome: hasChanges ? 'updated' : 'unchanged',
    method: data.method,
    newCount,
    updatedCount,
    message: summaryText,
  };
}

async function recordSourceScanError(
  uid: string,
  source: EventSource,
  message: string,
  requiresLogin = false,
  sessionExpired = false,
): Promise<void> {
  const safeMsg = truncate(message, LIMITS.syncSummary) || 'Unable to check website.';
  const batch = writeBatch(db);
  const patch: Record<string, unknown> = {
    status: requiresLogin || sessionExpired ? 'active' : 'error',
    lastCheckedAt: serverTimestamp(),
    lastSyncSummary: safeMsg,
    updatedAt: serverTimestamp(),
  };
  if (requiresLogin || sessionExpired) {
    patch.accessMode = 'login-required';
  }
  if (sessionExpired) {
    patch.sessionStatus = 'expired';
  }
  batch.update(doc(db, 'users', uid, 'sources', source.id), patch);
  const logId = generateSafeDocId('log');
  batch.set(doc(db, 'users', uid, 'syncLogs', logId), {
    ownerId: uid,
    sourceId: source.id,
    sourceName: truncate(source.name, LIMITS.sourceName),
    method: sessionExpired ? 'authenticated-fetch' : 'direct',
    outcome: 'error',
    newCount: 0,
    updatedCount: 0,
    message: safeMsg,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/sources/${source.id}`);
  }
}

export async function batchSetEventsSeen(
  uid: string,
  eventIds: string[],
  seen: boolean,
): Promise<void> {
  const uniqueIds = Array.from(new Set(eventIds)).filter(Boolean);
  if (uniqueIds.length === 0) return;
  const path = `users/${uid}/events`;

  const commitAll = async (): Promise<void> => {
    for (let i = 0; i < uniqueIds.length; i += MAX_BATCH_WRITES) {
      const slice = uniqueIds.slice(i, i + MAX_BATCH_WRITES);
      const batch = writeBatch(db);
      for (const id of slice) {
        batch.update(doc(db, 'users', uid, 'events', id), {
          seen,
          seenAt: seen ? serverTimestamp() : null,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  };

  try {
    await commitAll();
  } catch (err) {
    if (isAuthOrPermissionError(err) && auth.currentUser?.uid === uid) {
      try {
        await auth.currentUser.getIdToken(true);
        await commitAll();
        return;
      } catch (retryErr) {
        handleFirestoreError(retryErr, OperationType.UPDATE, path);
      }
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function setEventSaved(
  uid: string,
  eventId: string,
  saved: boolean,
): Promise<void> {
  const path = `users/${uid}/events/${eventId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'events', eventId), {
      saved,
      savedAt: saved ? serverTimestamp() : null,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function setEventApplicationStatus(
  uid: string,
  eventId: string,
  status: ApplicationStatus,
  alsoSave?: boolean,
): Promise<void> {
  const path = `users/${uid}/events/${eventId}`;
  try {
    if (typeof alsoSave === 'boolean') {
      await updateDoc(doc(db, 'users', uid, 'events', eventId), {
        saved: alsoSave,
        savedAt: alsoSave ? serverTimestamp() : null,
        applicationStatus: status,
        appliedAt: status === 'applied' ? serverTimestamp() : null,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', uid, 'events', eventId), {
        applicationStatus: status,
        appliedAt: status === 'applied' ? serverTimestamp() : null,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function setEventNote(
  uid: string,
  eventId: string,
  note: string,
): Promise<void> {
  const path = `users/${uid}/events/${eventId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'events', eventId), {
      userNote: truncateMultiline(note, LIMITS.userNote),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function setEventCategory(
  uid: string,
  eventId: string,
  category: string,
): Promise<void> {
  const clean = sanitizeCategoryLabel(category);
  if (!clean) return;
  const path = `users/${uid}/events/${eventId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'events', eventId), {
      category: clean,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteEvent(uid: string, eventId: string): Promise<void> {
  const path = `users/${uid}/events/${eventId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'events', eventId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
