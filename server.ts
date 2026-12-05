import 'dotenv/config';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Load Firebase projectId for Firebase ID token signature verification (zero IAM needed)
interface FirebaseAppletConfig {
  projectId: string;
}
const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig: FirebaseAppletConfig = JSON.parse(
  fs.readFileSync(firebaseConfigPath, 'utf8'),
);
const FIREBASE_PROJECT_ID = firebaseConfig.projectId;

const STANDARD_CATEGORIES = [
  'Tech & Engineering',
  'AI & Data',
  'Design & Culture',
  'Fellowships & Grants',
  'Career & Networking',
  'Workshops & Talks',
  'Research & Academia',
  'Business & Startups',
  'Hackathons & Competitions',
  'Arts & Exhibitions',
  'Local & Community',
  'Other',
] as const;

const VALID_FORMATS = new Set(['in-person', 'online', 'hybrid', 'unspecified']);

// --- Shared Gemini Client (Server-Side Only) ---
function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new HttpError(
      503,
      'Gemini API key is not configured on the server. Please check Settings > Secrets.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// --- Firebase ID Token Verification via Google SecureToken JWKS ---
interface JwkKey {
  kid: string;
  kty: string;
  alg?: string;
  use?: string;
  n: string;
  e: string;
}

const JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let cachedJwks: Map<string, JwkKey> = new Map();
let jwksExpiresAt = 0;

async function getGoogleJwks(forceRefresh = false): Promise<Map<string, JwkKey>> {
  const now = Date.now();
  if (!forceRefresh && cachedJwks.size > 0 && now < jwksExpiresAt) {
    return cachedJwks;
  }
  const resp = await fetch(JWKS_URL, { signal: AbortSignal.timeout(8000) });
  if (!resp.ok) {
    throw new HttpError(503, 'Unable to fetch authentication signing keys.');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.min(Number(maxAgeMatch[1]), 21600) : 3600;
  const body = (await resp.json()) as { keys?: JwkKey[] };
  const map = new Map<string, JwkKey>();
  for (const key of body.keys ?? []) {
    if (key.kid && key.kty === 'RSA') {
      map.set(key.kid, key);
    }
  }
  if (map.size === 0) {
    throw new HttpError(503, 'Authentication signing keys unavailable.');
  }
  cachedJwks = map;
  jwksExpiresAt = now + maxAgeSec * 1000;
  return cachedJwks;
}

function decodeBase64Url(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

interface VerifiedUser {
  uid: string;
  email: string;
}

async function verifyFirebaseIdToken(token: string): Promise<VerifiedUser> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new HttpError(401, 'Invalid authentication token format.');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  let header: { alg?: string; kid?: string };
  let payload: {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  };
  try {
    header = JSON.parse(decodeBase64Url(headerB64).toString('utf8'));
    payload = JSON.parse(decodeBase64Url(payloadB64).toString('utf8'));
  } catch {
    throw new HttpError(401, 'Malformed authentication token.');
  }

  if (header.alg !== 'RS256' || !header.kid) {
    throw new HttpError(401, 'Unsupported authentication token algorithm.');
  }

  let keys = await getGoogleJwks(false);
  let jwk = keys.get(header.kid);
  if (!jwk) {
    keys = await getGoogleJwks(true);
    jwk = keys.get(header.kid);
  }
  if (!jwk) {
    throw new HttpError(401, 'Unrecognized authentication signing key.');
  }

  const publicKey = crypto.createPublicKey({
    key: jwk as unknown as crypto.JsonWebKey,
    format: 'jwk',
  });
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signature = decodeBase64Url(sigB64);
  if (!verifier.verify(publicKey, signature)) {
    throw new HttpError(401, 'Invalid authentication token signature.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
  if (
    payload.aud !== FIREBASE_PROJECT_ID ||
    payload.iss !== expectedIssuer ||
    typeof payload.sub !== 'string' ||
    payload.sub.length === 0 ||
    payload.sub.length > 128 ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 300
  ) {
    throw new HttpError(401, 'Authentication token expired or invalid.');
  }

  if (payload.email_verified !== true) {
    throw new HttpError(403, 'A verified Google account email is required.');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
  };
}

interface AuthedRequest extends Request {
  user?: VerifiedUser;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Please sign in to scan event websites.' });
      return;
    }
    const token = authHeader.slice(7).trim();
    if (!token || token.length > 8192) {
      res.status(401).json({ error: 'Invalid sign-in session token.' });
      return;
    }
    req.user = await verifyFirebaseIdToken(token);
    next();
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(401).json({ error: 'Could not verify your sign-in session.' });
  }
}

// --- Per-User Rate Limiter ---
const rateBucket = new Map<string, number[]>();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 120;

function checkRateLimit(uid: string): boolean {
  const now = Date.now();
  const timestamps = (rateBucket.get(uid) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (timestamps.length >= RATE_MAX_REQUESTS) {
    rateBucket.set(uid, timestamps);
    return false;
  }
  timestamps.push(now);
  rateBucket.set(uid, timestamps);
  return true;
}

// --- Safe Public URL Validation & Guarded Fetch (SSRF Prevention) ---
const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata',
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
]);

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 192 && b === 0) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateIp(ip: string): boolean {
  const kind = net.isIP(ip);
  if (kind === 4) return isPrivateIpv4(ip);
  if (kind === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // ULA
    if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
      return true; // link-local
    }
    if (lower.startsWith('ff')) return true; // multicast
    if (lower.startsWith('::ffff:')) {
      const mapped = lower.slice(7);
      if (net.isIP(mapped) === 4) return isPrivateIpv4(mapped);
    }
    return false;
  }
  return true;
}

async function assertPublicHttpUrl(rawUrl: string): Promise<URL> {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length < 8 || rawUrl.length > 1000) {
    throw new HttpError(400, 'Please enter a valid http:// or https:// website link.');
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new HttpError(400, 'Website link could not be parsed. Include https:// at the start.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new HttpError(400, 'Only standard http:// and https:// website links are supported.');
  }
  if (parsed.username || parsed.password) {
    throw new HttpError(400, 'Website links with embedded credentials are not permitted.');
  }
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (
    !host ||
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    throw new HttpError(400, 'Local or internal network addresses cannot be monitored.');
  }

  if (net.isIP(host) !== 0) {
    if (isPrivateIp(host)) {
      throw new HttpError(400, 'Private or reserved IP addresses cannot be monitored.');
    }
    return parsed;
  }

  let addresses: Array<{ address: string }>;
  try {
    addresses = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new HttpError(422, `Could not resolve hostname "${host}". Check the website link.`);
  }
  if (!addresses || addresses.length === 0) {
    throw new HttpError(422, `Hostname "${host}" did not resolve to a reachable address.`);
  }
  for (const entry of addresses) {
    if (isPrivateIp(entry.address)) {
      throw new HttpError(400, 'This website resolves to a restricted network address.');
    }
  }
  return parsed;
}

const MAX_FETCH_BYTES = 1_500_000;
const MAX_REDIRECTS = 4;

interface DirectFetchResult {
  ok: boolean;
  finalUrl: string;
  contentType: string;
  body: string;
  reason?: string;
  httpStatus?: number;
  redirectedToLogin?: boolean;
  setCookies?: string[];
}

const ALLOWED_EXTRA_AUTH_HEADERS = new Set([
  'apikey',
  'x-api-key',
  'x-auth-token',
  'x-csrf-token',
  'x-xsrf-token',
  'x-supabase-api-key',
  'content-type',
  'origin',
  'referer',
]);

const AUTH_BEARING_EXTRA_HEADERS = new Set([
  'apikey',
  'x-api-key',
  'x-auth-token',
  'x-supabase-api-key',
]);

interface EphemeralAuthHeaders {
  cookie?: string;
  authorization?: string;
  method?: 'GET' | 'POST';
  requestBody?: string;
  extraHeaders?: Record<string, string>;
}

function sanitizeExtraHeaders(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  let count = 0;
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const lower = key.trim().toLowerCase();
    if (!ALLOWED_EXTRA_AUTH_HEADERS.has(lower)) continue;
    const cleanVal = sanitizeHeaderValue(val, 2048);
    if (!cleanVal) continue;
    out[lower] = cleanVal;
    count += 1;
    if (count >= 10) break;
  }
  return count > 0 ? out : undefined;
}

function hasAuthBearingExtraHeader(extraHeaders?: Record<string, string>): boolean {
  if (!extraHeaders) return false;
  return Object.keys(extraHeaders).some((k) => AUTH_BEARING_EXTRA_HEADERS.has(k));
}

// --- Server-Side AES-256-GCM Session Vault (Never persisted in plaintext) ---
// Uses SESSION_ENCRYPTION_KEY when configured; otherwise derives a deterministic
// server-side-only 256-bit key from server secrets so saved sessions survive
// server restarts and Cloud Run scale-to-zero cold starts automatically.
const EPHEMERAL_FALLBACK_VAULT_KEY = crypto.randomBytes(32);

function deriveFallbackServerVaultKey(): Buffer {
  const serverSecret = process.env.GEMINI_API_KEY?.trim();
  if (serverSecret) {
    return crypto
      .createHash('sha256')
      .update(`almanac-session-vault-v2|${FIREBASE_PROJECT_ID}|${serverSecret}`, 'utf8')
      .digest();
  }
  return EPHEMERAL_FALLBACK_VAULT_KEY;
}

function getSessionVaultKey(): Buffer {
  const configured = process.env.SESSION_ENCRYPTION_KEY?.trim();
  if (configured && configured.length >= 8) {
    return crypto.createHash('sha256').update(configured, 'utf8').digest();
  }
  return deriveFallbackServerVaultKey();
}

function getCandidateSessionVaultKeys(): Buffer[] {
  const primary = getSessionVaultKey();
  const fallback = deriveFallbackServerVaultKey();
  if (primary.equals(fallback)) {
    return [primary];
  }
  return [primary, fallback];
}

interface StoredSessionPayload {
  fetchUrl: string;
  origin: string;
  method?: 'GET' | 'POST';
  requestBody?: string;
  cookie?: string;
  authorization?: string;
  extraHeaders?: Record<string, string>;
}

function encryptStoredSession(
  uid: string,
  sourceId: string,
  payload: StoredSessionPayload,
): string {
  const key = getSessionVaultKey();
  const iv = crypto.randomBytes(12);
  const aad = Buffer.from(`${uid}|${sourceId}`, 'utf8');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  const token = `enc:v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
  if (token.length > 16000) {
    throw new HttpError(400, 'Session headers are too large to store. Try trimming unused cookies.');
  }
  return token;
}

function decryptStoredSession(
  uid: string,
  sourceId: string,
  blob: string,
): { payload: StoredSessionPayload; usedFallbackKey: boolean } | null {
  if (typeof blob !== 'string' || !blob.startsWith('enc:v1:') || blob.length > 16000) {
    return null;
  }
  const parts = blob.split(':');
  if (parts.length !== 5) return null;
  const [, , ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, 'base64');
  const tag = Buffer.from(tagB64, 'base64');
  const ciphertext = Buffer.from(dataB64, 'base64');
  if (iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) return null;

  const candidateKeys = getCandidateSessionVaultKeys();
  for (let i = 0; i < candidateKeys.length; i++) {
    const key = candidateKeys[i];
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAAD(Buffer.from(`${uid}|${sourceId}`, 'utf8'));
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
      const parsed = JSON.parse(decrypted) as Partial<StoredSessionPayload>;
      const safeExtra = sanitizeExtraHeaders(parsed.extraHeaders);
      if (
        typeof parsed.fetchUrl !== 'string' ||
        typeof parsed.origin !== 'string' ||
        (!parsed.cookie && !parsed.authorization && !hasAuthBearingExtraHeader(safeExtra))
      ) {
        return null;
      }
      const parsedUrl = new URL(parsed.fetchUrl);
      if (parsedUrl.origin !== parsed.origin) return null;
      const method: 'GET' | 'POST' = parsed.method === 'POST' ? 'POST' : 'GET';
      const requestBody =
        method === 'POST' && typeof parsed.requestBody === 'string' && parsed.requestBody.length <= 6000
          ? parsed.requestBody
          : undefined;
      return {
        payload: {
          fetchUrl: parsed.fetchUrl,
          origin: parsed.origin,
          method,
          requestBody,
          cookie: parsed.cookie ? sanitizeHeaderValue(parsed.cookie, 8192) : undefined,
          authorization: parsed.authorization ? sanitizeHeaderValue(parsed.authorization, 4096) : undefined,
          extraHeaders: safeExtra,
        },
        usedFallbackKey: i > 0,
      };
    } catch {
      // Try next candidate key
    }
  }
  return null;
}

function mergeSetCookies(
  existingCookie: string | undefined,
  setCookies: string[] | undefined,
): { cookie: string | undefined; changed: boolean } {
  if (!setCookies || setCookies.length === 0) {
    return { cookie: existingCookie, changed: false };
  }
  const jar = new Map<string, string>();
  if (existingCookie) {
    for (const part of existingCookie.split(';')) {
      const idx = part.indexOf('=');
      if (idx > 0) {
        const k = part.slice(0, idx).trim();
        const v = part.slice(idx + 1).trim();
        if (k) jar.set(k, v);
      }
    }
  }
  let changed = false;
  for (const rawSet of setCookies) {
    const firstSemi = rawSet.indexOf(';');
    const pair = (firstSemi === -1 ? rawSet : rawSet.slice(0, firstSemi)).trim();
    const attrs = (firstSemi === -1 ? '' : rawSet.slice(firstSemi + 1)).toLowerCase();
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const k = pair.slice(0, eq).trim();
    const v = pair.slice(eq + 1).trim();
    if (!k) continue;
    const isDeleting =
      /max-age\s*=\s*0\b/.test(attrs) ||
      /expires\s*=\s*thu,\s*01\s+jan\s+1970/.test(attrs);
    if (isDeleting) {
      if (jar.has(k)) {
        jar.delete(k);
        changed = true;
      }
    } else if (jar.get(k) !== v) {
      jar.set(k, v);
      changed = true;
    }
  }
  if (!changed) return { cookie: existingCookie, changed: false };
  const merged = Array.from(jar.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
  return { cookie: sanitizeHeaderValue(merged, 8192) || existingCookie, changed: true };
}

function tokenizeCurlArguments(input: string): string[] {
  // Collapse bash / cmd line continuations
  const normalized = input
    .replace(/\\\r?\n/g, ' ')
    .replace(/\^\r?\n/g, ' ')
    .trim();
  const tokens: string[] = [];
  let i = 0;
  const len = normalized.length;
  while (i < len && tokens.length < 400) {
    while (i < len && /\s/.test(normalized[i])) i++;
    if (i >= len) break;
    let tok = '';
    const ch = normalized[i];
    if (ch === "'" || ch === '"') {
      const quote = ch;
      i++;
      while (i < len) {
        if (quote === '"' && normalized[i] === '\\' && i + 1 < len) {
          tok += normalized[i + 1];
          i += 2;
        } else if (normalized[i] === quote) {
          i++;
          break;
        } else {
          tok += normalized[i];
          i++;
        }
      }
    } else {
      while (i < len && !/\s/.test(normalized[i])) {
        if (normalized[i] === '\\' && i + 1 < len) {
          tok += normalized[i + 1];
          i += 2;
        } else {
          tok += normalized[i];
          i++;
        }
      }
    }
    if (tok.length > 0) tokens.push(tok);
  }
  return tokens;
}

function parseCurlCommand(rawCurl: string): {
  url?: string;
  method?: 'GET' | 'POST';
  requestBody?: string;
  cookie?: string;
  authorization?: string;
  extraHeaders?: Record<string, string>;
} {
  const tokens = tokenizeCurlArguments(rawCurl.slice(0, 32_000));
  let url: string | undefined;
  let method: 'GET' | 'POST' | undefined;
  let requestBody: string | undefined;
  let cookie: string | undefined;
  let authorization: string | undefined;
  const extraHeaders: Record<string, string> = {};

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if ((t === '-X' || t === '--request') && i + 1 < tokens.length) {
      const m = tokens[++i].trim().toUpperCase();
      if (m === 'POST' || m === 'GET') method = m;
      continue;
    }
    if (
      (t === '-d' || t === '--data' || t === '--data-raw' || t === '--data-binary' || t === '--data-ascii') &&
      i + 1 < tokens.length
    ) {
      const bodyVal = tokens[++i];
      if (bodyVal && bodyVal.length <= 6000) {
        requestBody = bodyVal;
        if (!method) method = 'POST';
      }
      continue;
    }
    if ((t === '-H' || t === '--header') && i + 1 < tokens.length) {
      const hdr = tokens[++i];
      const colon = hdr.indexOf(':');
      if (colon > 0) {
        const name = hdr.slice(0, colon).trim().toLowerCase();
        const val = sanitizeHeaderValue(hdr.slice(colon + 1), 8192);
        if (name === 'cookie' && val) {
          cookie = val;
        } else if (name === 'authorization' && val) {
          authorization = sanitizeHeaderValue(val, 4096);
        } else if (ALLOWED_EXTRA_AUTH_HEADERS.has(name) && val) {
          extraHeaders[name] = sanitizeHeaderValue(val, 2048);
        }
      }
      continue;
    }
    if ((t === '-b' || t === '--cookie') && i + 1 < tokens.length) {
      const val = sanitizeHeaderValue(tokens[++i], 8192);
      if (val) cookie = val;
      continue;
    }
    if (t === '--url' && i + 1 < tokens.length) {
      const candidate = tokens[++i];
      if (/^https?:\/\//i.test(candidate)) url = candidate;
      continue;
    }
    if (!url && /^https?:\/\//i.test(t)) {
      url = t;
    }
  }

  return {
    url,
    method: method ?? 'GET',
    requestBody: method === 'POST' ? requestBody : undefined,
    cookie,
    authorization,
    extraHeaders: Object.keys(extraHeaders).length > 0 ? extraHeaders : undefined,
  };
}

function sanitizeHeaderValue(val: unknown, maxLen = 8192): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > maxLen) return '';
  // Block CR/LF/NUL control characters to prevent HTTP header injection
  if (/[\r\n\0]/.test(trimmed)) return '';
  return trimmed;
}

function looksLikeLoginUrl(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    const host = u.hostname.toLowerCase();
    const pathLower = u.pathname.toLowerCase();
    if (
      host === 'accounts.google.com' ||
      host.endsWith('.accounts.google.com') ||
      host === 'login.microsoftonline.com' ||
      host.endsWith('.auth0.com') ||
      host.endsWith('.okta.com') ||
      host === 'appleid.apple.com'
    ) {
      return true;
    }
    return /(^|\/)(login|log-in|signin|sign-in|auth\/login|oauth|sso)(\/|$)/i.test(pathLower);
  } catch {
    return false;
  }
}

function looksLikeLoginWallHtml(cleanedText: string, title: string): boolean {
  const sample = `${title}\n${cleanedText.slice(0, 3500)}`.toLowerCase();
  const hasLoginCue =
    sample.includes('sign in with google') ||
    sample.includes('continue with google') ||
    sample.includes('log in with google') ||
    sample.includes('login with google') ||
    sample.includes('sign in to continue') ||
    sample.includes('log in to continue') ||
    sample.includes('please sign in') ||
    sample.includes('please log in') ||
    sample.includes('create an account to') ||
    (sample.includes('sign in') && sample.includes('password') && cleanedText.length < 2500) ||
    (sample.includes('log in') && sample.includes('forgot password') && cleanedText.length < 2500);
  return hasLoginCue && cleanedText.length < 4000;
}

async function guardedFetchPage(
  initialUrl: string,
  ephemeralHeaders?: EphemeralAuthHeaders,
  timeoutMs = 12_000,
): Promise<DirectFetchResult> {
  const initialOrigin = (() => {
    try {
      return new URL(initialUrl).origin;
    } catch {
      return '';
    }
  })();

  let currentUrl = initialUrl;
  let redirectedToLogin = false;
  const collectedSetCookies: string[] = [];
  let rollingCookie = ephemeralHeaders?.cookie;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const validated = await assertPublicHttpUrl(currentUrl);
    if (hop > 0 && looksLikeLoginUrl(validated.toString())) {
      redirectedToLogin = true;
    }
    try {
      const headers: Record<string, string> = {
        'User-Agent': ephemeralHeaders
          ? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36'
          : 'Mozilla/5.0 (compatible; AlmanacEventReader/1.0; +https://almanac.local)',
        Accept:
          'text/html,application/xhtml+xml,application/xml,application/rss+xml,application/atom+xml,application/json;q=0.9,text/plain;q=0.8,*/*;q=0.5',
        'Accept-Language': 'en-US,en;q=0.9',
      };

      // Strictly forward ephemeral session headers ONLY to the original target origin
      if (ephemeralHeaders && validated.origin === initialOrigin) {
        if (rollingCookie) headers.Cookie = rollingCookie;
        if (ephemeralHeaders.authorization) headers.Authorization = ephemeralHeaders.authorization;
        if (ephemeralHeaders.extraHeaders) {
          for (const [k, v] of Object.entries(ephemeralHeaders.extraHeaders)) {
            if (ALLOWED_EXTRA_AUTH_HEADERS.has(k) && v) {
              headers[k] = v;
            }
          }
        }
      }

      const usePost =
        hop === 0 &&
        ephemeralHeaders?.method === 'POST' &&
        validated.origin === initialOrigin;

      const response = await fetch(validated.toString(), {
        method: usePost ? 'POST' : 'GET',
        body: usePost && ephemeralHeaders?.requestBody ? ephemeralHeaders.requestBody : undefined,
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
        headers,
      });

      // Capture same-origin Set-Cookie updates so long-lived sessions auto-refresh & carry across redirects
      if (ephemeralHeaders && validated.origin === initialOrigin) {
        const hdrsWithGetSetCookie = response.headers as Headers & {
          getSetCookie?: () => string[];
        };
        const sc =
          typeof hdrsWithGetSetCookie.getSetCookie === 'function'
            ? hdrsWithGetSetCookie.getSetCookie()
            : [];
        if (sc.length > 0) {
          collectedSetCookies.push(...sc);
          const merged = mergeSetCookies(rollingCookie, sc);
          if (merged.changed) {
            rollingCookie = merged.cookie;
          }
        }
      }

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          return {
            ok: false,
            finalUrl: validated.toString(),
            contentType: '',
            body: '',
            httpStatus: response.status,
            redirectedToLogin,
            setCookies: collectedSetCookies,
            reason: `HTTP ${response.status} redirect without target`,
          };
        }
        const nextUrl = new URL(location, validated.toString()).toString();
        if (looksLikeLoginUrl(nextUrl)) {
          redirectedToLogin = true;
        }
        currentUrl = nextUrl;
        continue;
      }

      if (!response.ok) {
        return {
          ok: false,
          finalUrl: validated.toString(),
          contentType: response.headers.get('content-type') || '',
          body: '',
          httpStatus: response.status,
          redirectedToLogin: redirectedToLogin || response.status === 401 || response.status === 403,
          setCookies: collectedSetCookies,
          reason: `HTTP ${response.status}`,
        };
      }

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      const allowedType =
        !contentType ||
        contentType.includes('text/html') ||
        contentType.includes('application/xhtml') ||
        contentType.includes('xml') ||
        contentType.includes('rss') ||
        contentType.includes('atom') ||
        contentType.includes('json') ||
        contentType.includes('text/plain') ||
        contentType.includes('text/calendar');
      if (!allowedType) {
        return {
          ok: false,
          finalUrl: validated.toString(),
          contentType,
          body: '',
          httpStatus: response.status,
          redirectedToLogin,
          setCookies: collectedSetCookies,
          reason: `Unsupported content type (${contentType.split(';')[0]})`,
        };
      }

      const declaredLen = Number(response.headers.get('content-length') || '0');
      if (declaredLen > MAX_FETCH_BYTES * 2) {
        return {
          ok: false,
          finalUrl: validated.toString(),
          contentType,
          body: '',
          httpStatus: response.status,
          redirectedToLogin,
          setCookies: collectedSetCookies,
          reason: 'Page response exceeded maximum supported size.',
        };
      }

      const reader = response.body?.getReader();
      if (!reader) {
        const text = (await response.text()).slice(0, MAX_FETCH_BYTES);
        return {
          ok: true,
          finalUrl: validated.toString(),
          contentType,
          body: text,
          httpStatus: response.status,
          redirectedToLogin,
          setCookies: collectedSetCookies,
        };
      }

      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          if (totalBytes + value.byteLength > MAX_FETCH_BYTES) {
            const slice = value.subarray(0, MAX_FETCH_BYTES - totalBytes);
            chunks.push(slice);
            totalBytes += slice.byteLength;
            await reader.cancel().catch(() => undefined);
            break;
          }
          chunks.push(value);
          totalBytes += value.byteLength;
        }
      }

      const combined = Buffer.concat(chunks).toString('utf8');
      return {
        ok: true,
        finalUrl: validated.toString(),
        contentType,
        body: combined,
        httpStatus: response.status,
        redirectedToLogin,
        setCookies: collectedSetCookies,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error';
      return {
        ok: false,
        finalUrl: validated.toString(),
        contentType: '',
        body: '',
        redirectedToLogin,
        reason: msg,
      };
    }
  }
  return {
    ok: false,
    finalUrl: currentUrl,
    contentType: '',
    body: '',
    redirectedToLogin,
    reason: 'Too many redirects',
  };
}

// --- HTML / RSS / JSON-LD Pre-Processing ---
function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

function safeResolveHttpUrl(candidate: string | undefined, baseUrl: string): string {
  if (!candidate || typeof candidate !== 'string') return '';
  const trimmed = candidate.trim();
  if (!trimmed) return '';
  if (/^(javascript|data|vbscript|mailto|tel):/i.test(trimmed)) return '';
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return '';
    return resolved.toString().slice(0, 1000);
  } catch {
    return '';
  }
}

const NON_CONTENT_IMAGE_RE =
  /\.(svg|ico)(\?|$)|\/(favicon|apple-touch-icon|android-chrome|mstile|mask-icon)|(?:^|[\/_.-])(favicon|pixel|tracker|spacer|sprite|1x1|blank|transparent|spinner|loader|placeholder)(?:[\/_.-]|$)|(?:^|\/)(?:site-?|brand-?|nav-?|header-?|footer-?)?logo(?:[-_.\d]*(?:dark|light|white|black|sm|small|icon|mark)?)?\.(?:png|jpe?g|webp|gif)(?:\?|$)/i;

function isLikelyContentImageUrl(url: string): boolean {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  if (NON_CONTENT_IMAGE_RE.test(url)) return false;
  return true;
}

function unwrapNextImageUrl(resolved: string, baseUrl: string): string {
  try {
    const parsed = new URL(resolved);
    if (parsed.pathname.endsWith('/_next/image')) {
      const inner = parsed.searchParams.get('url');
      if (inner) {
        const unwrapped = safeResolveHttpUrl(inner, baseUrl);
        if (unwrapped) return unwrapped;
      }
    }
  } catch {
    // Keep original resolved URL
  }
  return resolved;
}

function resolveCandidateImageUrl(raw: string | undefined, baseUrl: string): string {
  if (!raw) return '';
  const cleaned = decodeHtmlEntities(raw).trim();
  if (!cleaned || /^data:/i.test(cleaned) || /^blob:/i.test(cleaned)) return '';
  const resolved = safeResolveHttpUrl(cleaned, baseUrl);
  if (!resolved) return '';
  const unwrapped = unwrapNextImageUrl(resolved, baseUrl);
  return isLikelyContentImageUrl(unwrapped) ? unwrapped : '';
}

function pickBestUrlFromSrcset(srcset: string, baseUrl: string): string {
  if (!srcset) return '';
  const decoded = decodeHtmlEntities(srcset).trim();
  if (!decoded) return '';

  // Split srcset entries without breaking commas inside CDN transform paths (e.g. w_800,h_450)
  const parts = decoded.split(/,\s+(?=(?:https?:\/\/|\/|\.\/))/);
  let bestUrl = '';
  let bestScore = -1;

  for (const part of parts) {
    const tokens = part.trim().split(/\s+/);
    const rawUrl = tokens[0];
    if (!rawUrl) continue;
    const candidate = resolveCandidateImageUrl(rawUrl, baseUrl);
    if (!candidate) continue;

    let score = 0;
    const descriptor = tokens[1] || '';
    const wMatch = descriptor.match(/^(\d+)w$/i);
    const xMatch = descriptor.match(/^(\d+(?:\.\d+)?)x$/i);
    if (wMatch) {
      score = Number(wMatch[1]);
    } else if (xMatch) {
      score = Math.round(Number(xMatch[1]) * 400);
    }
    if (score >= bestScore) {
      bestScore = score;
      bestUrl = candidate;
    }
  }

  return bestUrl;
}

function extractAttrValue(tag: string, attrName: string): string {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const match = tag.match(re);
  return match ? (match[1] ?? match[2] ?? '').trim() : '';
}

function extractBestImgUrlFromTag(imgTag: string, baseUrl: string): string {
  const singleAttrs = ['data-src', 'data-lazy-src', 'data-original', 'data-image', 'data-url'];
  for (const attr of singleAttrs) {
    const val = extractAttrValue(imgTag, attr);
    const candidate = resolveCandidateImageUrl(val, baseUrl);
    if (candidate) return candidate;
  }

  const srcsetAttrs = ['data-srcset', 'srcset'];
  for (const attr of srcsetAttrs) {
    const val = extractAttrValue(imgTag, attr);
    const candidate = pickBestUrlFromSrcset(val, baseUrl);
    if (candidate) return candidate;
  }

  const srcVal = extractAttrValue(imgTag, 'src');
  return resolveCandidateImageUrl(srcVal, baseUrl);
}

function extractJsonLdImageCandidate(node: unknown, baseUrl: string): string {
  if (!node || typeof node !== 'object') return '';
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = extractJsonLdImageCandidate(item, baseUrl);
      if (found) return found;
    }
    return '';
  }

  const record = node as Record<string, unknown>;
  const imgField = record.image ?? record.thumbnailUrl;
  if (typeof imgField === 'string') {
    const candidate = resolveCandidateImageUrl(imgField, baseUrl);
    if (candidate) return candidate;
  } else if (Array.isArray(imgField)) {
    for (const entry of imgField) {
      if (typeof entry === 'string') {
        const candidate = resolveCandidateImageUrl(entry, baseUrl);
        if (candidate) return candidate;
      } else if (entry && typeof entry === 'object' && typeof (entry as { url?: unknown }).url === 'string') {
        const candidate = resolveCandidateImageUrl((entry as { url: string }).url, baseUrl);
        if (candidate) return candidate;
      }
    }
  } else if (imgField && typeof imgField === 'object' && typeof (imgField as { url?: unknown }).url === 'string') {
    const candidate = resolveCandidateImageUrl((imgField as { url: string }).url, baseUrl);
    if (candidate) return candidate;
  }

  if (Array.isArray(record['@graph'])) {
    return extractJsonLdImageCandidate(record['@graph'], baseUrl);
  }
  return '';
}

function extractMetaImageFromHtml(html: string, baseUrl: string): string {
  const headSlice = html.slice(0, 60_000);

  // 1. Check OpenGraph & Twitter card meta tags (attributes in any order)
  const metaMatches = headSlice.match(/<meta\b[^>]*>/gi) || [];
  const prioritizedKeys = [
    'og:image:secure_url',
    'og:image',
    'twitter:image:src',
    'twitter:image',
  ];
  const foundByKey = new Map<string, string>();
  for (const tag of metaMatches) {
    const key = (extractAttrValue(tag, 'property') || extractAttrValue(tag, 'name')).toLowerCase();
    if (!prioritizedKeys.includes(key)) continue;
    const content = extractAttrValue(tag, 'content');
    const candidate = resolveCandidateImageUrl(content, baseUrl);
    if (candidate && !foundByKey.has(key)) {
      foundByKey.set(key, candidate);
    }
  }
  for (const key of prioritizedKeys) {
    const val = foundByKey.get(key);
    if (val) return val;
  }

  // 2. Check <link rel="image_src" href="...">
  const linkMatches = headSlice.match(/<link\b[^>]*>/gi) || [];
  for (const tag of linkMatches) {
    const rel = extractAttrValue(tag, 'rel').toLowerCase();
    if (rel === 'image_src') {
      const href = extractAttrValue(tag, 'href');
      const candidate = resolveCandidateImageUrl(href, baseUrl);
      if (candidate) return candidate;
    }
  }

  // 3. Check JSON-LD "image" field on the detail page
  const ldRegex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let ldMatch: RegExpExecArray | null;
  while ((ldMatch = ldRegex.exec(html.slice(0, 120_000))) !== null) {
    try {
      const parsed = JSON.parse(ldMatch[1].trim());
      const candidate = extractJsonLdImageCandidate(parsed, baseUrl);
      if (candidate) return candidate;
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  return '';
}

function extractPageDigest(raw: string, baseUrl: string, contentType: string): {
  title: string;
  jsonLd: string;
  cleanedText: string;
  contentHash: string;
  looksLikeSpaOrChallenge: boolean;
} {
  if (contentType.includes('json') || contentType.includes('text/calendar') || contentType.includes('text/plain')) {
    const snippet = raw.slice(0, 55_000).trim();
    const contentHash = crypto.createHash('sha256').update(snippet).digest('hex');
    return {
      title: '',
      jsonLd: '',
      cleanedText: snippet,
      contentHash,
      looksLikeSpaOrChallenge: snippet.length < 120,
    };
  }

  // Extract JSON-LD blocks (especially schema.org/Event)
  const jsonLdBlocks: string[] = [];
  const ldRegex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let ldMatch: RegExpExecArray | null;
  while ((ldMatch = ldRegex.exec(raw)) !== null) {
    const block = ldMatch[1].trim();
    if (block.length > 0 && block.length < 30_000) {
      if (/event|startDate|location|itemListElement|hackathon|conference|seminar|exhibition/i.test(block)) {
        jsonLdBlocks.push(block);
      }
    }
    if (jsonLdBlocks.join('\n').length > 22_000) break;
  }

  // Also inspect Next.js SSR __NEXT_DATA__ payloads so event objects & image URLs aren't discarded
  const nextDataMatch = raw.match(
    /<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i,
  );
  if (nextDataMatch?.[1]) {
    try {
      const parsedNext = JSON.parse(nextDataMatch[1].trim()) as {
        props?: { pageProps?: unknown };
      };
      const pageProps = parsedNext?.props?.pageProps;
      if (pageProps && typeof pageProps === 'object') {
        const serialized = JSON.stringify(pageProps);
        if (
          serialized.length > 80 &&
          /event|opportunity|opportunities|hackathon|conference|workshop|fellowship|startDate|deadline|image|thumbnail|banner|cover/i.test(
            serialized,
          )
        ) {
          jsonLdBlocks.push(serialized.slice(0, 18_000));
        }
      }
    } catch {
      // Ignore malformed __NEXT_DATA__
    }
  }

  const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ').trim()).slice(0, 140) : '';

  // Remove non-content tags
  let stripped = raw
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, ' ');

  // Preserve <picture> elements as a single best [IMG: ...] token
  stripped = stripped.replace(/<picture\b[^>]*>([\s\S]*?)<\/picture>/gi, (_m, inner: string) => {
    const imgMatch = inner.match(/<img\b[^>]*>/i);
    if (imgMatch) {
      const fromImg = extractBestImgUrlFromTag(imgMatch[0], baseUrl);
      if (fromImg) return ` [IMG: ${fromImg}] `;
    }
    const sourceMatches = inner.match(/<source\b[^>]*>/gi) || [];
    for (const sTag of sourceMatches) {
      const srcset = extractAttrValue(sTag, 'data-srcset') || extractAttrValue(sTag, 'srcset');
      const fromSrcset = pickBestUrlFromSrcset(srcset, baseUrl);
      if (fromSrcset) return ` [IMG: ${fromSrcset}] `;
    }
    return ' ';
  });

  // Preserve likely event thumbnail / banner image URLs inline (handling data-src, srcset, Next.js /_next/image)
  stripped = stripped.replace(/<img\b[^>]*>/gi, (imgTag: string) => {
    const best = extractBestImgUrlFromTag(imgTag, baseUrl);
    return best ? ` [IMG: ${best}] ` : ' ';
  });

  // Preserve inline CSS background-image URLs used on card hero divs
  stripped = stripped.replace(
    /<([a-z0-9]+)\b[^>]*\bstyle\s*=\s*(?:"([^"]*background-image[^"]*)"|'([^']*background-image[^']*)')[^>]*>/gi,
    (fullTag: string, _tagName: string, styleDouble?: string, styleSingle?: string) => {
      const styleVal = styleDouble ?? styleSingle ?? '';
      const bgMatch = styleVal.match(/background-image\s*:\s*url\(\s*(?:['"]?)([^'")]+)(?:['"]?)\s*\)/i);
      if (!bgMatch?.[1]) return fullTag;
      const best = resolveCandidateImageUrl(bgMatch[1], baseUrl);
      return best ? `${fullTag} [IMG: ${best}] ` : fullTag;
    },
  );

  // Preserve anchor hrefs inline (excluding [IMG: ...] tokens from label length limits)
  stripped = stripped.replace(
    /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi,
    (_m, href: string, inner: string) => {
      const rawLabel = decodeHtmlEntities(inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
      const textOnly = rawLabel.replace(/\[IMG:\s*[^\]]+\]/g, '').replace(/\s+/g, ' ').trim();
      if (!rawLabel || textOnly.length > 260) return ` ${rawLabel} `;
      const resolved = safeResolveHttpUrl(href, baseUrl);
      if (!resolved) return ` ${rawLabel} `;
      return ` ${rawLabel} [URL: ${resolved}] `;
    },
  );

  // Add newlines at major block boundaries for readability
  stripped = stripped
    .replace(/<\/(p|div|li|tr|h[1-6]|article|section|item|entry|header|footer|dd|dt)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const cleanedLines = decodeHtmlEntities(stripped)
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length >= 2);

  const cleanedText = cleanedLines.join('\n').slice(0, 48_000);
  const jsonLd = jsonLdBlocks.join('\n---\n').slice(0, 28_000);

  const combinedForHash = `${jsonLd}\n${cleanedText}`
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\s*(am|pm|utc|gmt)?\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  const contentHash = crypto.createHash('sha256').update(combinedForHash).digest('hex');

  const lower = cleanedText.toLowerCase();
  const looksLikeChallenge =
    (cleanedText.length < 1500 &&
      (lower.includes('just a moment') ||
        lower.includes('enable javascript') ||
        lower.includes('verify you are human') ||
        lower.includes('attention required') ||
        lower.includes('access denied') ||
        lower.includes('captcha'))) ||
    (cleanedText.length < 300 && jsonLd.length < 200);

  return {
    title,
    jsonLd,
    cleanedText,
    contentHash,
    looksLikeSpaOrChallenge: looksLikeChallenge,
  };
}

// --- Normalized Extracted Event Shape ---
interface RawExtractedEvent {
  title?: unknown;
  summary?: unknown;
  eventUrl?: unknown;
  applyUrl?: unknown;
  imageUrl?: unknown;
  category?: unknown;
  tags?: unknown;
  startDate?: unknown;
  endDate?: unknown;
  dateDisplay?: unknown;
  applicationDeadline?: unknown;
  deadlineDisplay?: unknown;
  location?: unknown;
  format?: unknown;
  cost?: unknown;
}

interface NormalizedEvent {
  eventId: string;
  title: string;
  summary: string;
  eventUrl: string;
  applyUrl: string;
  groundingUrl: string;
  imageUrl: string;
  category: string;
  tags: string[];
  startDate: string;
  endDate: string;
  dateDisplay: string;
  applicationDeadline: string;
  deadlineDisplay: string;
  location: string;
  format: 'in-person' | 'online' | 'hybrid' | 'unspecified';
  cost: string;
  contentFingerprint: string;
}

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function cleanIsoDate(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

function normalizeUrlForKey(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    u.hash = '';
    const dropParams = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'ref', 'fbclid', 'gclid'];
    for (const p of dropParams) u.searchParams.delete(p);
    return `${u.hostname.toLowerCase()}${u.pathname.replace(/\/+$/, '')}${u.search}`;
  } catch {
    return rawUrl.toLowerCase().trim();
  }
}

function normalizeExtractedEvents(
  rawEvents: RawExtractedEvent[],
  sourceId: string,
  sourceUrl: string,
  allowedCategories: string[],
  defaultCategory: string,
  fallbackGroundingUrl: string,
): NormalizedEvent[] {
  const categoryMap = new Map<string, string>();
  for (const c of allowedCategories) {
    categoryMap.set(c.toLowerCase(), c);
  }

  const seenIds = new Set<string>();
  const results: NormalizedEvent[] = [];

  for (const item of rawEvents) {
    if (!item || typeof item !== 'object') continue;
    const title = cleanStr(item.title, 220);
    if (!title || title.length < 3) continue;

    const resolvedEventUrl =
      safeResolveHttpUrl(typeof item.eventUrl === 'string' ? item.eventUrl : '', sourceUrl) ||
      sourceUrl.slice(0, 1000);
    const resolvedApplyUrl = safeResolveHttpUrl(
      typeof item.applyUrl === 'string' ? item.applyUrl : '',
      sourceUrl,
    );
    const resolvedImageUrl = resolveCandidateImageUrl(
      typeof item.imageUrl === 'string' ? item.imageUrl : '',
      sourceUrl,
    );

    const rawCat = cleanStr(item.category, 48);
    const matchedCat =
      categoryMap.get(rawCat.toLowerCase()) ||
      (defaultCategory && categoryMap.get(defaultCategory.toLowerCase())) ||
      (rawCat.length >= 2 && rawCat.length <= 48 ? rawCat : 'Other');

    const tagsRaw = Array.isArray(item.tags) ? item.tags : [];
    const tags: string[] = [];
    const tagSeen = new Set<string>();
    for (const t of tagsRaw) {
      const ct = cleanStr(t, 40);
      if (ct && !tagSeen.has(ct.toLowerCase())) {
        tagSeen.add(ct.toLowerCase());
        tags.push(ct);
        if (tags.length >= 4) break;
      }
    }

    const startDate = cleanIsoDate(item.startDate);
    const endDate = cleanIsoDate(item.endDate);
    const dateDisplay = cleanStr(item.dateDisplay, 100) || startDate || 'Date TBA';
    const applicationDeadline = cleanIsoDate(item.applicationDeadline);
    const deadlineDisplay = cleanStr(item.deadlineDisplay, 100) || applicationDeadline;
    const location = cleanStr(item.location, 140) || 'Location TBA';
    const rawFormat = cleanStr(item.format, 24).toLowerCase();
    const format = (VALID_FORMATS.has(rawFormat) ? rawFormat : 'unspecified') as NormalizedEvent['format'];
    const cost = cleanStr(item.cost, 80);
    const summary = cleanStr(item.summary, 1200);

    // Deterministic ID based on source + canonical event URL (if distinct from source listing page) or normalized title + date
    const normEventUrl = normalizeUrlForKey(resolvedEventUrl);
    const normSourceUrl = normalizeUrlForKey(sourceUrl);
    const slugTitle = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .slice(0, 100);
    const identityKey =
      normEventUrl !== normSourceUrl
        ? `${sourceId}|url|${normEventUrl}`
        : `${sourceId}|title|${slugTitle}|${startDate || dateDisplay.toLowerCase().slice(0, 24)}`;

    const eventId = `ev_${crypto.createHash('sha256').update(identityKey).digest('hex').slice(0, 24)}`;
    if (seenIds.has(eventId)) continue;
    seenIds.add(eventId);

    const contentFingerprint = crypto
      .createHash('sha256')
      .update(
        JSON.stringify([
          title,
          summary,
          resolvedEventUrl,
          resolvedApplyUrl,
          startDate,
          endDate,
          dateDisplay,
          applicationDeadline,
          deadlineDisplay,
          location,
          format,
          cost,
        ]),
      )
      .digest('hex')
      .slice(0, 40);

    results.push({
      eventId,
      title,
      summary,
      eventUrl: resolvedEventUrl,
      applyUrl: resolvedApplyUrl,
      groundingUrl: fallbackGroundingUrl.slice(0, 1000),
      imageUrl: resolvedImageUrl,
      category: matchedCat,
      tags,
      startDate,
      endDate,
      dateDisplay,
      applicationDeadline,
      deadlineDisplay,
      location,
      format,
      cost,
      contentFingerprint,
    });

    if (results.length >= 25) break;
  }

  return results;
}

function clearRepeatedSiteImages(events: NormalizedEvent[]): void {
  const counts = new Map<string, number>();
  for (const ev of events) {
    if (!ev.imageUrl) continue;
    counts.set(ev.imageUrl, (counts.get(ev.imageUrl) || 0) + 1);
  }
  for (const ev of events) {
    if (ev.imageUrl && (counts.get(ev.imageUrl) || 0) >= 3) {
      ev.imageUrl = '';
    }
  }
}

async function enrichMissingEventImages(
  events: NormalizedEvent[],
  sourceUrl: string,
  authHeaders?: EphemeralAuthHeaders,
): Promise<NormalizedEvent[]> {
  if (events.length === 0) return events;

  // Step A: Strip generic site-wide logos/banners repeated across 3+ distinct events
  clearRepeatedSiteImages(events);

  const normSource = normalizeUrlForKey(sourceUrl);
  const sourceOrigin = (() => {
    try {
      return new URL(sourceUrl).origin;
    } catch {
      return '';
    }
  })();

  // Always use GET (never replay a listing POST body) and only forward auth headers to same-origin pages
  const safeGetAuthHeaders: EphemeralAuthHeaders | undefined = authHeaders
    ? {
        cookie: authHeaders.cookie,
        authorization: authHeaders.authorization,
        extraHeaders: authHeaders.extraHeaders,
        method: 'GET',
      }
    : undefined;

  // Step B: For up to 8 events missing an image that have a dedicated eventUrl, fetch og:image / twitter:image / JSON-LD image
  const candidates = events
    .filter((ev) => !ev.imageUrl && ev.eventUrl && normalizeUrlForKey(ev.eventUrl) !== normSource)
    .slice(0, 8);

  if (candidates.length === 0) return events;

  let cursor = 0;
  const workerCount = Math.min(3, candidates.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (cursor < candidates.length) {
        const ev = candidates[cursor++];
        try {
          const evOrigin = new URL(ev.eventUrl).origin;
          const headersForPage =
            safeGetAuthHeaders && sourceOrigin && evOrigin === sourceOrigin
              ? safeGetAuthHeaders
              : undefined;
          const page = await guardedFetchPage(ev.eventUrl, headersForPage, 4500);
          if (
            page.ok &&
            page.body &&
            !page.redirectedToLogin &&
            (!page.contentType || page.contentType.includes('html'))
          ) {
            const metaImg = extractMetaImageFromHtml(page.body, page.finalUrl);
            if (metaImg) {
              ev.imageUrl = metaImg;
            }
          }
        } catch {
          // Best-effort enrichment — never block or fail the scan
        }
      }
    }),
  );

  // Step C: Re-check for generic default og:image shared across 3+ distinct event detail pages
  clearRepeatedSiteImages(events);
  return events;
}

function parseJsonFromModelText(text: string | undefined): {
  siteName?: string;
  events: RawExtractedEvent[];
} {
  if (!text) return { events: [] };
  const trimmed = text.trim();
  const candidates: string[] = [trimmed];

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) candidates.push(fenced[1].trim());

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  const firstBracket = trimmed.indexOf('[');
  const lastBracket = trimmed.lastIndexOf(']');
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    candidates.push(trimmed.slice(firstBracket, lastBracket + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (Array.isArray(parsed)) {
        return { events: parsed as RawExtractedEvent[] };
      }
      if (parsed && typeof parsed === 'object') {
        const obj = parsed as { siteName?: unknown; events?: unknown };
        if (Array.isArray(obj.events)) {
          return {
            siteName: typeof obj.siteName === 'string' ? obj.siteName : undefined,
            events: obj.events as RawExtractedEvent[],
          };
        }
      }
    } catch {
      // Try next extraction candidate
    }
  }
  return { events: [] };
}

function classifyGeminiError(err: unknown): HttpError {
  if (err instanceof HttpError) return err;
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED|403/.test(raw)) {
    return new HttpError(
      403,
      'Gemini API key was rejected. Please verify your key in Settings > Secrets.',
    );
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(raw)) {
    return new HttpError(
      429,
      'Gemini API rate limit reached. Please wait a moment before scanning again, or select a higher-quota key in Settings > Secrets.',
    );
  }
  if (/NOT_FOUND|404/.test(raw)) {
    return new HttpError(
      502,
      'The configured AI extraction model could not be reached. Please try again shortly.',
    );
  }
  return new HttpError(502, `AI extraction failed: ${raw.slice(0, 180)}`);
}

const EVENT_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    siteName: {
      type: Type.STRING,
      description: 'Clean human-readable name of the website or publisher.',
    },
    events: {
      type: Type.ARRAY,
      description: 'Real upcoming or currently open events extracted strictly from the page.',
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: 'Exact concise event title.' },
          summary: {
            type: Type.STRING,
            description: '1 to 3 clear sentences summarizing what the event is about and who should attend.',
          },
          eventUrl: {
            type: Type.STRING,
            description: 'Direct http(s) URL to the event page if present on the site, otherwise the source URL.',
          },
          applyUrl: {
            type: Type.STRING,
            description: 'Direct registration or application http(s) URL if distinct and present, else empty string.',
          },
          imageUrl: {
            type: Type.STRING,
            description: 'Direct http(s) cover/thumbnail image URL from [IMG: ...] or JSON-LD for this specific event if present, else empty string.',
          },
          category: {
            type: Type.STRING,
            description: 'Best matching category from the provided list.',
          },
          tags: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Up to 3 concise lowercase topic tags.',
          },
          startDate: {
            type: Type.STRING,
            description: 'ISO date YYYY-MM-DD if known, otherwise empty string.',
          },
          endDate: {
            type: Type.STRING,
            description: 'ISO date YYYY-MM-DD if multi-day and known, otherwise empty string.',
          },
          dateDisplay: {
            type: Type.STRING,
            description: 'Readable date string such as "Jan 18, 2027" or "Ongoing / Rolling".',
          },
          applicationDeadline: {
            type: Type.STRING,
            description: 'ISO date YYYY-MM-DD of application/RSVP cutoff if listed, else empty string.',
          },
          deadlineDisplay: {
            type: Type.STRING,
            description: 'Readable deadline text such as "Closes Jan 10, 2027", else empty string.',
          },
          location: {
            type: Type.STRING,
            description: 'City/venue or "Online" / "Global".',
          },
          format: {
            type: Type.STRING,
            description: 'One of: in-person, online, hybrid, unspecified.',
          },
          cost: {
            type: Type.STRING,
            description: 'Ticket price, "Free", stipend/prize info if noted, else empty string.',
          },
        },
        required: ['title', 'summary', 'category', 'dateDisplay', 'location', 'format'],
      },
    },
  },
  required: ['events'],
};

async function runDirectExtraction(
  ai: GoogleGenAI,
  sourceUrl: string,
  digest: ReturnType<typeof extractPageDigest>,
  allowedCategories: string[],
  defaultCategory: string,
  todayIso: string,
): Promise<{ siteName?: string; events: RawExtractedEvent[] }> {
  const categoryList = allowedCategories.join(', ');
  const prompt = [
    `Today's date is ${todayIso}.`,
    `Source URL: ${sourceUrl}`,
    digest.title ? `Page Title: ${digest.title}` : '',
    defaultCategory ? `Preferred default category hint (use only when fitting): ${defaultCategory}` : '',
    `Allowed categories: ${categoryList}`,
    '',
    'Extract up to 20 real, distinct events, conferences, workshops, hackathons, fellowships, grants, exhibitions, talks, or competitions listed on this page.',
    'Rules:',
    '- NEVER invent, extrapolate, or fabricate events that are not explicitly present in the content below.',
    '- Prioritize upcoming, currently open, or newly published listings; omit clearly expired historical archives unless there are no upcoming events listed.',
    '- Use exact [URL: ...] values from the text for eventUrl / applyUrl.',
    '- For imageUrl, ONLY use an exact [IMG: ...] or structured JSON image URL that directly belongs to that specific event card/item. NEVER reuse a site logo, navigation icon, or another event\'s image; if an event has no dedicated image on this page, leave imageUrl as "".',
    '- Keep summaries crisp, neutral, and editorial (2-3 clear sentences explaining what the event offers and who it is for).',
    '- If the page contains no event listings, return an empty events array.',
    digest.jsonLd ? `\n--- STRUCTURED JSON / NEXT_DATA ---\n${digest.jsonLd}` : '',
    `\n--- PAGE CONTENT ---\n${digest.cleanedText}`,
  ]
    .filter(Boolean)
    .join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        'You are a factual event extraction engine for a daily editorial events dashboard. Return strictly valid JSON matching the schema. Never fabricate events or links.',
      responseMimeType: 'application/json',
      responseSchema: EVENT_RESPONSE_SCHEMA,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  return parseJsonFromModelText(response.text);
}

async function runUrlContextExtraction(
  ai: GoogleGenAI,
  sourceUrl: string,
  allowedCategories: string[],
  defaultCategory: string,
  todayIso: string,
): Promise<{ siteName?: string; events: RawExtractedEvent[]; groundingSources: Array<{ title: string; uri: string }> }> {
  const prompt = [
    `Today's date is ${todayIso}.`,
    `Read the webpage at ${sourceUrl} and extract up to 20 real upcoming or currently open events (conferences, hackathons, workshops, fellowships, exhibitions, talks, meetups, competitions) explicitly listed there.`,
    defaultCategory ? `Default category hint if appropriate: ${defaultCategory}.` : '',
    `Choose each event's category strictly from: ${allowedCategories.join(', ')}.`,
    'Rules:',
    '- Do NOT fabricate or guess events that are not on the page. If unreadable or no events exist, return {"events": []}.',
    '- Include each event\'s dedicated eventUrl and specific cover imageUrl only when explicitly present for that exact event (never guess URLs or reuse a generic site logo; leave imageUrl "" if unsure).',
    '- Respond with ONLY a raw JSON object of shape:',
    '{"siteName":"...","events":[{"title":"","summary":"","eventUrl":"","applyUrl":"","imageUrl":"","category":"","tags":[""],"startDate":"YYYY-MM-DD or empty","endDate":"","dateDisplay":"","applicationDeadline":"YYYY-MM-DD or empty","deadlineDisplay":"","location":"","format":"in-person|online|hybrid|unspecified","cost":""}]}',
  ]
    .filter(Boolean)
    .join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      tools: [{ urlContext: {} }],
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const parsed = parseJsonFromModelText(response.text);
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const groundingSources = chunks
    .map((c) => ({
      title: typeof c.web?.title === 'string' ? c.web.title.slice(0, 120) : '',
      uri: safeResolveHttpUrl(c.web?.uri, sourceUrl),
    }))
    .filter((c) => Boolean(c.uri));

  return { ...parsed, groundingSources };
}

async function runSearchGroundedExtraction(
  ai: GoogleGenAI,
  sourceUrl: string,
  hostname: string,
  allowedCategories: string[],
  defaultCategory: string,
  todayIso: string,
): Promise<{ siteName?: string; events: RawExtractedEvent[]; groundingSources: Array<{ title: string; uri: string }> }> {
  const prompt = [
    `Today's date is ${todayIso}.`,
    `Find the latest real upcoming or currently open events published on ${sourceUrl} (domain: ${hostname}).`,
    defaultCategory ? `Default category hint if appropriate: ${defaultCategory}.` : '',
    `Choose each event's category strictly from: ${allowedCategories.join(', ')}.`,
    'Rules:',
    `- Only include real events hosted or listed on ${hostname} (verify via search).`,
    '- Do NOT fabricate events or placeholder titles. If none are found, return {"events": []}.',
    '- Extract up to 15 distinct listings and respond with ONLY a raw JSON object of shape:',
    '{"siteName":"...","events":[{"title":"","summary":"","eventUrl":"","applyUrl":"","imageUrl":"","category":"","tags":[""],"startDate":"YYYY-MM-DD or empty","endDate":"","dateDisplay":"","applicationDeadline":"YYYY-MM-DD or empty","deadlineDisplay":"","location":"","format":"in-person|online|hybrid|unspecified","cost":""}]}',
  ]
    .filter(Boolean)
    .join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      tools: [{ googleSearch: {} }],
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const parsed = parseJsonFromModelText(response.text);
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const groundingSources = chunks
    .map((c) => ({
      title: typeof c.web?.title === 'string' ? c.web.title.slice(0, 120) : '',
      uri: safeResolveHttpUrl(c.web?.uri, sourceUrl),
    }))
    .filter((c) => Boolean(c.uri));

  return { ...parsed, groundingSources };
}

const ALLOWED_VISION_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);

interface VisionImageInput {
  mimeType: string;
  base64Data: string;
}

async function runVisionExtraction(
  ai: GoogleGenAI,
  sourceUrl: string,
  images: VisionImageInput[],
  allowedCategories: string[],
  defaultCategory: string,
  todayIso: string,
): Promise<{ siteName?: string; events: RawExtractedEvent[] }> {
  const categoryList = allowedCategories.join(', ');
  const prompt = [
    `Today's date is ${todayIso}.`,
    `Source website URL: ${sourceUrl}`,
    defaultCategory ? `Preferred default category hint (use only when fitting): ${defaultCategory}` : '',
    `Allowed categories: ${categoryList}`,
    '',
    'Inspect the attached screenshot(s) from a logged-in event board and extract every distinct event, opportunity, hackathon, workshop, fellowship, talk, or competition visible.',
    'Rules:',
    '- Extract ONLY real events clearly visible in the screenshot(s). Never invent or fabricate events.',
    '- Capture exact titles, dates, application deadlines, locations/format, cost/prizes, topic tags, and a concise 2-3 sentence summary from the visible card details.',
    `- If no direct event URL is printed in the screenshot, leave eventUrl as "${sourceUrl}" and applyUrl/imageUrl as empty strings.`,
    '- Choose each category strictly from the allowed categories list.',
    '- If no events are visible, return {"events": []}.',
  ]
    .filter(Boolean)
    .join('\n');

  const parts = [
    ...images.map((img) => ({
      inlineData: {
        mimeType: img.mimeType,
        data: img.base64Data,
      },
    })),
    { text: prompt },
  ];

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: { parts },
    config: {
      systemInstruction:
        'You are a factual event extraction engine reading screenshots of an opportunities dashboard. Return strictly valid JSON matching the schema. Never fabricate events.',
      responseMimeType: 'application/json',
      responseSchema: EVENT_RESPONSE_SCHEMA,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  return parseJsonFromModelText(response.text);
}

// --- Express App Setup ---
const app = express();
app.disable('x-powered-by');
app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.path === '/api/sources/import-capture') {
    next();
    return;
  }
  express.json({ limit: '128kb' })(req, res, next);
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.post('/api/sources/scan', requireAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.user?.uid;
  if (!uid) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  if (!checkRateLimit(uid)) {
    res.status(429).json({ error: 'Too many scan requests. Please wait a minute and try again.' });
    return;
  }

  try {
    const body = req.body as {
      sourceId?: unknown;
      url?: unknown;
      defaultCategory?: unknown;
      customCategories?: unknown;
      lastContentHash?: unknown;
      force?: unknown;
      encryptedSession?: unknown;
    };

    const sourceId = typeof body.sourceId === 'string' ? body.sourceId.trim() : '';
    if (!sourceId || sourceId.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(sourceId)) {
      throw new HttpError(400, 'Invalid source identifier.');
    }

    const validatedUrl = await assertPublicHttpUrl(typeof body.url === 'string' ? body.url : '');
    const normalizedSourceUrl = validatedUrl.toString();
    const hostname = validatedUrl.hostname.replace(/^www\./i, '');

    const defaultCategory = cleanStr(body.defaultCategory, 48);
    const customCategories = Array.isArray(body.customCategories)
      ? body.customCategories
          .map((c) => cleanStr(c, 48))
          .filter((c) => c.length >= 2)
          .slice(0, 15)
      : [];
    const allowedCategories = Array.from(new Set([...STANDARD_CATEGORIES, ...customCategories]));
    const lastContentHash = cleanStr(body.lastContentHash, 128);
    const force = body.force === true;
    const todayIso = new Date().toISOString().slice(0, 10);

    const ai = getGeminiClient();

    // --- Automated Authenticated Scan Path (using Server-Encrypted Persistent Session) ---
    const encryptedSessionInput =
      typeof body.encryptedSession === 'string' ? body.encryptedSession.trim() : '';
    if (encryptedSessionInput.length > 0) {
      const decryptedResult = decryptStoredSession(uid, sourceId, encryptedSessionInput);
      if (!decryptedResult) {
        res.status(422).json({
          requiresLogin: true,
          sessionExpired: true,
          error: `Saved login session for ${hostname} could not be unlocked (encryption key changed). Reconnect once to resume automatic daily checks.`,
        });
        return;
      }
      const { payload: storedSession, usedFallbackKey } = decryptedResult;

      const validatedTarget = await assertPublicHttpUrl(storedSession.fetchUrl);
      const authFetch = await guardedFetchPage(validatedTarget.toString(), {
        cookie: storedSession.cookie,
        authorization: storedSession.authorization,
        method: storedSession.method,
        requestBody: storedSession.requestBody,
        extraHeaders: storedSession.extraHeaders,
      });

      const { cookie: mergedCookie, changed: cookiesRotated } = mergeSetCookies(
        storedSession.cookie,
        authFetch.setCookies,
      );
      const refreshedEncryptedSession =
        cookiesRotated || usedFallbackKey
          ? encryptStoredSession(uid, sourceId, {
              ...storedSession,
              cookie: mergedCookie,
            })
          : undefined;

      const isDefiniteAuthFailure =
        Boolean(authFetch.redirectedToLogin) ||
        authFetch.httpStatus === 401 ||
        authFetch.httpStatus === 403;

      if (isDefiniteAuthFailure) {
        res.status(422).json({
          requiresLogin: true,
          sessionExpired: true,
          error: `Your saved session for ${hostname} expired (${authFetch.reason || 'redirected to login'}). Reconnect once to resume automatic daily checks.`,
        });
        return;
      }

      // Transient network/timeout/5xx error: keep the saved session connected so it retries later
      if (!authFetch.ok || !authFetch.body) {
        res.status(502).json({
          requiresLogin: false,
          sessionExpired: false,
          error: `Temporary issue reaching ${hostname} (${authFetch.reason || 'request failed'}). Your saved session is still connected and will retry on the next check.`,
        });
        return;
      }

      const digest = extractPageDigest(authFetch.body, authFetch.finalUrl, authFetch.contentType);
      if (looksLikeLoginWallHtml(digest.cleanedText, digest.title)) {
        res.status(422).json({
          requiresLogin: true,
          sessionExpired: true,
          error: `Your saved session for ${hostname} returned a login page. Reconnect once to resume automatic daily checks.`,
        });
        return;
      }
      if (digest.looksLikeSpaOrChallenge) {
        res.status(502).json({
          requiresLogin: false,
          sessionExpired: false,
          error: `${hostname} temporarily returned an empty shell or bot check. Your saved session is still connected — try checking again shortly.`,
        });
        return;
      }

      if (!force && lastContentHash && digest.contentHash === lastContentHash) {
        res.json({
          outcome: 'unchanged',
          method: 'unchanged',
          contentHash: digest.contentHash.slice(0, 128),
          siteName: cleanStr(digest.title, 120),
          events: [],
          groundingSources: [],
          encryptedSession: refreshedEncryptedSession,
          message: 'Auto-checked signed-in page — no new changes since last visit.',
        });
        return;
      }

      const extracted = await runDirectExtraction(
        ai,
        authFetch.finalUrl,
        digest,
        allowedCategories,
        defaultCategory,
        todayIso,
      );
      const events = await enrichMissingEventImages(
        normalizeExtractedEvents(
          extracted.events,
          sourceId,
          normalizedSourceUrl,
          allowedCategories,
          defaultCategory,
          '',
        ),
        normalizedSourceUrl,
        {
          cookie: mergedCookie || storedSession.cookie,
          authorization: storedSession.authorization,
          extraHeaders: storedSession.extraHeaders,
        },
      );

      res.json({
        outcome: events.length > 0 ? 'updated' : 'unchanged',
        method: 'authenticated-fetch',
        contentHash: digest.contentHash.slice(0, 128),
        siteName: cleanStr(extracted.siteName || digest.title, 120),
        events,
        groundingSources: [],
        encryptedSession: refreshedEncryptedSession,
        message:
          events.length > 0
            ? `Auto-synced ${events.length} event${events.length === 1 ? '' : 's'} using saved session.`
            : 'Auto-checked signed-in page — no new upcoming events found.',
      });
      return;
    }

    // Stage 1: Guarded direct fetch for fast content-hash change detection & HTML/JSON-LD extraction
    const fetchResult = await guardedFetchPage(normalizedSourceUrl);
    let contentHash = lastContentHash;
    let method: 'direct' | 'url-context' | 'search-grounding' | 'unchanged' = 'direct';
    let rawEvents: RawExtractedEvent[] = [];
    let siteName = '';
    let groundingSources: Array<{ title: string; uri: string }> = [];
    let detectedLoginWall = Boolean(fetchResult.redirectedToLogin);

    if (fetchResult.ok && fetchResult.body.length > 0) {
      const digest = extractPageDigest(
        fetchResult.body,
        fetchResult.finalUrl,
        fetchResult.contentType,
      );
      siteName = digest.title;

      if (looksLikeLoginWallHtml(digest.cleanedText, digest.title)) {
        detectedLoginWall = true;
      }

      if (!digest.looksLikeSpaOrChallenge && !detectedLoginWall) {
        contentHash = digest.contentHash;
        if (!force && lastContentHash && digest.contentHash === lastContentHash) {
          res.json({
            outcome: 'unchanged',
            method: 'unchanged',
            contentHash,
            siteName,
            events: [],
            groundingSources: [],
            message: 'No page changes detected since last check.',
          });
          return;
        }

        const extracted = await runDirectExtraction(
          ai,
          fetchResult.finalUrl,
          digest,
          allowedCategories,
          defaultCategory,
          todayIso,
        );
        rawEvents = extracted.events;
        if (extracted.siteName) siteName = cleanStr(extracted.siteName, 120);
        method = 'direct';
      }
    }

    // Stage 2: URL Context fallback (for JS-rendered SPAs or pages declining plain HTTP fetches)
    if (rawEvents.length === 0) {
      try {
        const ctxResult = await runUrlContextExtraction(
          ai,
          normalizedSourceUrl,
          allowedCategories,
          defaultCategory,
          todayIso,
        );
        if (ctxResult.events.length > 0) {
          rawEvents = ctxResult.events;
          if (ctxResult.siteName) siteName = cleanStr(ctxResult.siteName, 120);
          groundingSources = ctxResult.groundingSources;
          method = 'url-context';
          contentHash = crypto
            .createHash('sha256')
            .update(JSON.stringify(rawEvents.map((e) => [e.title, e.startDate, e.eventUrl])))
            .digest('hex');
        }
      } catch (ctxErr) {
        const classified = classifyGeminiError(ctxErr);
        if (classified.status === 403 || classified.status === 429) {
          throw classified;
        }
      }
    }

    // Stage 3: Google Search grounding fallback scoped to the exact site domain
    if (rawEvents.length === 0 && !detectedLoginWall) {
      try {
        const searchResult = await runSearchGroundedExtraction(
          ai,
          normalizedSourceUrl,
          hostname,
          allowedCategories,
          defaultCategory,
          todayIso,
        );
        if (searchResult.events.length > 0) {
          rawEvents = searchResult.events;
          if (searchResult.siteName) siteName = cleanStr(searchResult.siteName, 120);
          groundingSources = searchResult.groundingSources;
          method = 'search-grounding';
          contentHash = crypto
            .createHash('sha256')
            .update(JSON.stringify(rawEvents.map((e) => [e.title, e.startDate, e.eventUrl])))
            .digest('hex');
        }
      } catch (searchErr) {
        const classified = classifyGeminiError(searchErr);
        if (classified.status === 403 || classified.status === 429) {
          throw classified;
        }
      }
    }

    const fallbackGroundingUrl = groundingSources[0]?.uri || '';
    const resolvedSourceBase = fetchResult.ok ? fetchResult.finalUrl : normalizedSourceUrl;
    const events = await enrichMissingEventImages(
      normalizeExtractedEvents(
        rawEvents,
        sourceId,
        resolvedSourceBase,
        allowedCategories,
        defaultCategory,
        fallbackGroundingUrl,
      ),
      resolvedSourceBase,
    );

    if (events.length === 0 && detectedLoginWall) {
      res.status(422).json({
        requiresLogin: true,
        error: `${hostname} is behind a login page (such as Google sign-in). Use "Sync logged-in page" to clip, paste, or screenshot your signed-in view.`,
      });
      return;
    }

    if (events.length === 0 && !fetchResult.ok) {
      res.status(422).json({
        requiresLogin: fetchResult.httpStatus === 401 || fetchResult.httpStatus === 403,
        error: `Could not read events from ${hostname} (${fetchResult.reason || 'blocked or empty page'}). If this site requires login, use "Sync logged-in page".`,
      });
      return;
    }

    res.json({
      outcome: events.length > 0 ? 'updated' : 'unchanged',
      method,
      contentHash: contentHash.slice(0, 128),
      siteName: cleanStr(siteName, 120),
      events,
      groundingSources: groundingSources.slice(0, 5),
      message:
        events.length > 0
          ? `Scanned ${events.length} event${events.length === 1 ? '' : 's'} via ${method}.`
          : 'Page checked — no upcoming public listings found. If events require sign-in, use "Sync logged-in page".',
    });
  } catch (err) {
    const httpErr = classifyGeminiError(err);
    res.status(httpErr.status).json({ error: httpErr.message });
  }
});

// Connect & verify a persistent encrypted login session once for automatic daily background checks
app.post('/api/sources/connect-session', requireAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.user?.uid;
  if (!uid) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  if (!checkRateLimit(uid)) {
    res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' });
    return;
  }

  try {
    const body = req.body as {
      sourceId?: unknown;
      url?: unknown;
      apiUrl?: unknown;
      curlCommand?: unknown;
      cookieHeader?: unknown;
      authHeader?: unknown;
      defaultCategory?: unknown;
      customCategories?: unknown;
    };

    const sourceId = typeof body.sourceId === 'string' ? body.sourceId.trim() : '';
    if (!sourceId || sourceId.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(sourceId)) {
      throw new HttpError(400, 'Invalid source identifier.');
    }

    const validatedSourceUrl = await assertPublicHttpUrl(typeof body.url === 'string' ? body.url : '');
    const normalizedSourceUrl = validatedSourceUrl.toString();

    const parsedCurl =
      typeof body.curlCommand === 'string' && body.curlCommand.trim().length > 0
        ? parseCurlCommand(body.curlCommand)
        : {};

    const rawApiUrl = typeof body.apiUrl === 'string' ? body.apiUrl.trim() : '';
    const candidateFetchUrl = parsedCurl.url || rawApiUrl || normalizedSourceUrl;
    const validatedFetchUrl = await assertPublicHttpUrl(candidateFetchUrl);
    const targetHostname = validatedFetchUrl.hostname.replace(/^www\./i, '');

    const cookie =
      sanitizeHeaderValue(body.cookieHeader, 8192) ||
      (parsedCurl.cookie ? sanitizeHeaderValue(parsedCurl.cookie, 8192) : '');
    const authorization =
      sanitizeHeaderValue(body.authHeader, 4096) ||
      (parsedCurl.authorization ? sanitizeHeaderValue(parsedCurl.authorization, 4096) : '');
    const extraHeaders = sanitizeExtraHeaders(parsedCurl.extraHeaders);
    const requestMethod: 'GET' | 'POST' = parsedCurl.method === 'POST' ? 'POST' : 'GET';
    const requestBody =
      requestMethod === 'POST' && parsedCurl.requestBody ? parsedCurl.requestBody : undefined;

    if (!cookie && !authorization && !hasAuthBearingExtraHeader(extraHeaders)) {
      throw new HttpError(
        400,
        'No session Cookie, Authorization, or API token header was found. Paste "Copy as cURL" from your signed-in browser tab (DevTools -> Network) or enter a Cookie / Authorization header.',
      );
    }

    const defaultCategory = cleanStr(body.defaultCategory, 48);
    const customCategories = Array.isArray(body.customCategories)
      ? body.customCategories
          .map((c) => cleanStr(c, 48))
          .filter((c) => c.length >= 2)
          .slice(0, 15)
      : [];
    const allowedCategories = Array.from(new Set([...STANDARD_CATEGORIES, ...customCategories]));
    const todayIso = new Date().toISOString().slice(0, 10);
    const ai = getGeminiClient();

    // Verify live access immediately before encrypting and saving the session
    const fetchResult = await guardedFetchPage(validatedFetchUrl.toString(), {
      cookie: cookie || undefined,
      authorization: authorization || undefined,
      method: requestMethod,
      requestBody,
      extraHeaders,
    });

    if (!fetchResult.ok || !fetchResult.body || fetchResult.redirectedToLogin) {
      throw new HttpError(
        422,
        `Could not verify signed-in access to ${targetHostname} (${fetchResult.reason || 'redirected to login'}). Make sure you copied a request from after signing in with Google.`,
      );
    }

    const digest = extractPageDigest(fetchResult.body, fetchResult.finalUrl, fetchResult.contentType);
    if (digest.looksLikeSpaOrChallenge || looksLikeLoginWallHtml(digest.cleanedText, digest.title)) {
      throw new HttpError(
        422,
        `${targetHostname} returned a login screen or empty client-side app shell. For SPAs like Cordy, open DevTools → Network → Fetch/XHR, right-click the request that returns the opportunities JSON list, choose "Copy as cURL", and paste it here!`,
      );
    }

    const extracted = await runDirectExtraction(
      ai,
      fetchResult.finalUrl,
      digest,
      allowedCategories,
      defaultCategory,
      todayIso,
    );
    const { cookie: mergedCookie } = mergeSetCookies(cookie || undefined, fetchResult.setCookies);
    const events = await enrichMissingEventImages(
      normalizeExtractedEvents(
        extracted.events,
        sourceId,
        normalizedSourceUrl,
        allowedCategories,
        defaultCategory,
        '',
      ),
      normalizedSourceUrl,
      {
        cookie: mergedCookie || cookie || undefined,
        authorization: authorization || undefined,
        extraHeaders,
      },
    );
    const encryptedSession = encryptStoredSession(uid, sourceId, {
      fetchUrl: validatedFetchUrl.toString(),
      origin: validatedFetchUrl.origin,
      method: requestMethod,
      requestBody,
      cookie: mergedCookie || undefined,
      authorization: authorization || undefined,
      extraHeaders,
    });

    const authKind =
      mergedCookie && authorization
        ? 'Cookie + Bearer'
        : authorization
          ? 'Bearer token'
          : mergedCookie
            ? 'Session cookie'
            : 'API token';
    const sessionHint = cleanStr(`Auto-sync connected · ${targetHostname} (${authKind})`, 160);

    res.json({
      outcome: events.length > 0 ? 'updated' : 'unchanged',
      method: 'authenticated-fetch',
      contentHash: digest.contentHash.slice(0, 128),
      siteName: cleanStr(extracted.siteName || digest.title, 120),
      events,
      groundingSources: [],
      encryptedSession,
      sessionHint,
      message:
        events.length > 0
          ? `Connected & auto-synced ${events.length} event${events.length === 1 ? '' : 's'} — Almanac will now check automatically.`
          : 'Session connected & verified — Almanac will now check automatically for new events.',
    });
  } catch (err) {
    const httpErr = classifyGeminiError(err);
    res.status(httpErr.status).json({ error: httpErr.message });
  }
});

// Dedicated larger JSON parser ONLY for logged-in page captures / screenshots
app.post(
  '/api/sources/import-capture',
  express.json({ limit: '10mb' }),
  requireAuth,
  async (req: AuthedRequest, res: Response) => {
    const uid = req.user?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (!checkRateLimit(uid)) {
      res.status(429).json({ error: 'Too many import requests. Please wait a minute and try again.' });
      return;
    }

    try {
      const body = req.body as {
        sourceId?: unknown;
        url?: unknown;
        mode?: unknown;
        defaultCategory?: unknown;
        customCategories?: unknown;
        content?: unknown;
        images?: unknown;
        cookieHeader?: unknown;
        authHeader?: unknown;
      };

      const sourceId = typeof body.sourceId === 'string' ? body.sourceId.trim() : '';
      if (!sourceId || sourceId.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(sourceId)) {
        throw new HttpError(400, 'Invalid source identifier.');
      }

      const mode = typeof body.mode === 'string' ? body.mode.trim() : '';
      if (
        mode !== 'browser-clip' &&
        mode !== 'pasted-content' &&
        mode !== 'screenshot-vision' &&
        mode !== 'authenticated-fetch'
      ) {
        throw new HttpError(400, 'Unsupported import mode.');
      }

      const validatedUrl = await assertPublicHttpUrl(typeof body.url === 'string' ? body.url : '');
      const normalizedSourceUrl = validatedUrl.toString();
      const hostname = validatedUrl.hostname.replace(/^www\./i, '');

      const defaultCategory = cleanStr(body.defaultCategory, 48);
      const customCategories = Array.isArray(body.customCategories)
        ? body.customCategories
            .map((c) => cleanStr(c, 48))
            .filter((c) => c.length >= 2)
            .slice(0, 15)
        : [];
      const allowedCategories = Array.from(new Set([...STANDARD_CATEGORIES, ...customCategories]));
      const todayIso = new Date().toISOString().slice(0, 10);
      const ai = getGeminiClient();

      let rawEvents: RawExtractedEvent[] = [];
      let siteName = '';
      let contentHash = '';
      let baseUrlForResolve = normalizedSourceUrl;

      if (mode === 'screenshot-vision') {
        const rawImgs = Array.isArray(body.images) ? body.images : [];
        if (rawImgs.length === 0 || rawImgs.length > 4) {
          throw new HttpError(400, 'Please attach between 1 and 4 screenshots (PNG, JPG, or WebP).');
        }
        const validatedImages: VisionImageInput[] = [];
        for (const item of rawImgs) {
          if (!item || typeof item !== 'object') {
            throw new HttpError(400, 'Invalid screenshot payload.');
          }
          const mimeType = typeof (item as { mimeType?: unknown }).mimeType === 'string'
            ? (item as { mimeType: string }).mimeType.toLowerCase().trim()
            : '';
          let base64Data = typeof (item as { data?: unknown }).data === 'string'
            ? (item as { data: string }).data.trim()
            : '';
          if (base64Data.startsWith('data:')) {
            const commaIdx = base64Data.indexOf(',');
            if (commaIdx !== -1) base64Data = base64Data.slice(commaIdx + 1);
          }
          if (!ALLOWED_VISION_MIMES.has(mimeType)) {
            throw new HttpError(400, 'Only PNG, JPEG, and WebP screenshots are supported.');
          }
          if (!base64Data || base64Data.length > 4_800_000 || !/^[A-Za-z0-9+/=\s]+$/.test(base64Data)) {
            throw new HttpError(400, 'Screenshot file is invalid or exceeds the 3.5 MB limit.');
          }
          validatedImages.push({ mimeType, base64Data: base64Data.replace(/\s+/g, '') });
        }

        const extracted = await runVisionExtraction(
          ai,
          normalizedSourceUrl,
          validatedImages,
          allowedCategories,
          defaultCategory,
          todayIso,
        );
        rawEvents = extracted.events;
        siteName = cleanStr(extracted.siteName, 120);
        contentHash = crypto
          .createHash('sha256')
          .update(JSON.stringify(rawEvents.map((e) => [e.title, e.startDate, e.location])))
          .digest('hex');
      } else if (mode === 'authenticated-fetch') {
        const cookie = sanitizeHeaderValue(body.cookieHeader, 8192);
        const authorization = sanitizeHeaderValue(body.authHeader, 4096);
        if (!cookie && !authorization) {
          throw new HttpError(
            400,
            'Provide a one-time Cookie or Authorization header to perform an authenticated fetch.',
          );
        }

        const fetchResult = await guardedFetchPage(normalizedSourceUrl, {
          cookie: cookie || undefined,
          authorization: authorization || undefined,
        });
        if (!fetchResult.ok || !fetchResult.body) {
          throw new HttpError(
            422,
            `Authenticated fetch to ${hostname} returned ${fetchResult.reason || 'an empty response'}. For Google-login single-page apps like Cordy, use the 1-Click Browser Clipper or Screenshot tab instead.`,
          );
        }

        baseUrlForResolve = fetchResult.finalUrl;
        const digest = extractPageDigest(
          fetchResult.body,
          fetchResult.finalUrl,
          fetchResult.contentType,
        );
        siteName = digest.title;
        if (digest.looksLikeSpaOrChallenge || looksLikeLoginWallHtml(digest.cleanedText, digest.title)) {
          throw new HttpError(
            422,
            `${hostname} still rendered a login wall or client-side JS shell. Use the 1-Click Browser Clipper, Paste HTML, or Screenshot tab to capture your signed-in view directly.`,
          );
        }

        const extracted = await runDirectExtraction(
          ai,
          fetchResult.finalUrl,
          digest,
          allowedCategories,
          defaultCategory,
          todayIso,
        );
        rawEvents = extracted.events;
        if (extracted.siteName) siteName = cleanStr(extracted.siteName, 120);
        contentHash = digest.contentHash;
      } else {
        // mode === 'browser-clip' | 'pasted-content'
        const rawContent = typeof body.content === 'string' ? body.content.trim() : '';
        if (rawContent.length < 20) {
          throw new HttpError(
            400,
            'Please paste the clipped page capture, copied page text, or upload a saved HTML file.',
          );
        }
        const boundedContent = rawContent.slice(0, 750_000);

        let digestInput = boundedContent;
        let contentType = 'text/plain';
        let clipTitle = '';

        // Parse structured Almanac Browser Clipper payload if present
        if (boundedContent.startsWith('ALMANAC_CAPTURE_V1:')) {
          try {
            const parsed = JSON.parse(boundedContent.slice('ALMANAC_CAPTURE_V1:'.length)) as {
              url?: unknown;
              title?: unknown;
              text?: unknown;
              html?: unknown;
            };
            const clipUrl = safeResolveHttpUrl(
              typeof parsed.url === 'string' ? parsed.url : '',
              normalizedSourceUrl,
            );
            if (clipUrl) baseUrlForResolve = clipUrl;
            clipTitle = cleanStr(parsed.title, 140);
            if (typeof parsed.text === 'string' && parsed.text.trim().length > 20) {
              digestInput = parsed.text.trim();
              contentType = 'text/plain';
            } else if (typeof parsed.html === 'string' && parsed.html.trim().length > 20) {
              digestInput = parsed.html;
              contentType = 'text/html';
            }
          } catch {
            // Fall through to plain/HTML processing
          }
        } else if (/<(?:html|body|div|article|section|a\s+href|img\s+src)\b/i.test(boundedContent.slice(0, 8000))) {
          contentType = 'text/html';
        }

        const digest =
          contentType === 'text/html'
            ? extractPageDigest(digestInput, baseUrlForResolve, 'text/html')
            : {
                title: clipTitle,
                jsonLd: '',
                cleanedText: digestInput.slice(0, 55_000),
                contentHash: crypto.createHash('sha256').update(digestInput.slice(0, 55_000)).digest('hex'),
                looksLikeSpaOrChallenge: false,
              };

        siteName = digest.title || clipTitle;
        const extracted = await runDirectExtraction(
          ai,
          baseUrlForResolve,
          digest,
          allowedCategories,
          defaultCategory,
          todayIso,
        );
        rawEvents = extracted.events;
        if (extracted.siteName) siteName = cleanStr(extracted.siteName, 120);
        contentHash = digest.contentHash;
      }

      const events = await enrichMissingEventImages(
        normalizeExtractedEvents(
          rawEvents,
          sourceId,
          baseUrlForResolve,
          allowedCategories,
          defaultCategory,
          '',
        ),
        baseUrlForResolve,
      );

      if (events.length === 0) {
        res.status(422).json({
          error:
            'No event listings were found in that capture. Make sure the opportunities list has finished loading in your logged-in tab before clipping, copying, or taking a screenshot.',
        });
        return;
      }

      res.json({
        outcome: 'updated',
        method: mode,
        contentHash: contentHash.slice(0, 128),
        siteName: cleanStr(siteName, 120),
        events,
        groundingSources: [],
        message: `Extracted ${events.length} event${events.length === 1 ? '' : 's'} from logged-in capture.`,
      });
    } catch (err) {
      const httpErr = classifyGeminiError(err);
      res.status(httpErr.status).json({ error: httpErr.message });
    }
  },
);

// Catch unknown /api routes with JSON instead of SPA HTML
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Global Express JSON error handler so malformed inputs or unexpected exceptions never crash the server
app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  if (req.path.startsWith('/api/')) {
    const isSyntaxErr =
      err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400;
    if (isSyntaxErr) {
      res.status(400).json({ error: 'Invalid JSON request payload.' });
      return;
    }
    const httpErr = classifyGeminiError(err);
    console.error('API route error:', err instanceof Error ? err.message : String(err));
    res.status(httpErr.status).json({ error: httpErr.message });
    return;
  }
  next(err);
});

process.on('unhandledRejection', (reason) => {
  console.error(
    'Almanac server caught unhandled rejection:',
    reason instanceof Error ? reason.message : String(reason),
  );
});

process.on('uncaughtExceptionMonitor', (err) => {
  console.error('Almanac server uncaught exception monitor:', err.message);
});

// Mount Vite in dev or serve built SPA in production
async function startServer(): Promise<void> {
  const httpServer = http.createServer(app);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtmlPath = path.resolve(distDir, 'index.html');
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          if (
            filePath.endsWith('index.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexHtmlPath);
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Almanac server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Almanac server:', err);
  process.exit(1);
});
