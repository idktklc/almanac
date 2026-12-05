import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clipboard,
  ClipboardPaste,
  Code2,
  Eye,
  EyeOff,
  FileCode2,
  ImagePlus,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unlink,
  Upload,
  X,
} from 'lucide-react';
import type { CaptureImportPayload, ConnectSessionPayload } from '../lib/firestoreApi';
import { normalizeWebsiteUrl, safeHref } from '../lib/validation';
import type { CheckIntervalHours, EventSource } from '../types';

type ImportTab = 'autosync' | 'clipper' | 'paste' | 'screenshots';

interface AttachedImage {
  id: string;
  name: string;
  mimeType: string;
  data: string; // raw base64 without data URL prefix
  previewUrl: string;
}

interface ImportCapturedModalProps {
  open: boolean;
  sources: EventSource[];
  initialSourceId: string | null;
  onClose: () => void;
  onImport: (
    target: { sourceId: string } | { newUrl: string; newName?: string },
    payload: CaptureImportPayload,
  ) => Promise<string | void>;
  onConnectSession: (
    target: { sourceId: string } | { newUrl: string; newName?: string },
    payload: ConnectSessionPayload,
  ) => Promise<string | void>;
  onDisconnectSession: (source: EventSource) => Promise<void>;
}

// Compact browser clipper bookmarklet that runs inside the user's already-logged-in tab
// (e.g. Cordy, university portals, member hubs), preserves links & event cover images,
// and copies a structured ALMANAC_CAPTURE_V1 payload to clipboard without sending credentials.
const BOOKMARKLET_SCRIPT =
  "javascript:(()=>{try{const r=(u)=>{try{const x=new URL(u,location.href);return /^https?:$/.test(x.protocol)?x.href:''}catch{return ''}};const skip=/\\.(svg|ico)(\\?|$)|favicon|pixel|spacer|1x1/i;const out=[];const seen=new Set();const addImg=(s)=>{if(s&&!skip.test(s)&&!seen.has('i:'+s)){seen.add('i:'+s);out.push('[IMG: '+s+']');}};const walk=(el)=>{if(!el||el.nodeType!==1)return;const tag=el.tagName;if(/^(SCRIPT|STYLE|NOSCRIPT|SVG|IFRAME)$/.test(tag))return;const st=getComputedStyle(el);if(st.display==='none'||st.visibility==='hidden')return;if(tag==='IMG'){addImg(r(el.currentSrc||el.getAttribute('src')||el.getAttribute('data-src')||''));return;}if(tag==='A'){const h=r(el.getAttribute('href')||'');el.querySelectorAll('img').forEach((im)=>addImg(r(im.currentSrc||im.getAttribute('src')||im.getAttribute('data-src')||'')));const t=(el.innerText||'').replace(/\\s+/g,' ').trim();if(t&&h){out.push(t+' [URL: '+h+']');return;}}if(st.backgroundImage&&st.backgroundImage.startsWith('url(')){const m=st.backgroundImage.match(/url\\([\"']?([^\"')]+)[\"']?\\)/);if(m)addImg(r(m[1]));}for(const c of el.childNodes){if(c.nodeType===3){const t=c.textContent.replace(/\\s+/g,' ').trim();if(t)out.push(t);}else if(c.nodeType===1){walk(c);}}if(/^(ARTICLE|SECTION|LI|TR|DIV|P|H[1-6])$/.test(tag))out.push('\\n');};walk(document.body);const text=out.join(' ').replace(/ *\\n+ */g,'\\n').replace(/\\n{3,}/g,'\\n\\n').trim().slice(0,55000);const payload='ALMANAC_CAPTURE_V1:'+JSON.stringify({url:location.href,title:document.title,text});const done=(ok)=>{const b=document.createElement('div');b.textContent=ok?'Copied page for Almanac — switch back and paste!':'Press Ctrl+C to copy captured text';b.style.cssText='position:fixed;top:16px;right:16px;z-index:2147483647;background:#14532D;color:#fff;padding:10px 14px;border-radius:6px;font:500 13px/1.4 system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.22)';document.body.appendChild(b);setTimeout(()=>b.remove(),3200);};if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(payload).then(()=>done(true),()=>{const ta=document.createElement('textarea');ta.value=payload;document.body.appendChild(ta);ta.select();document.execCommand('copy');ta.remove();done(true);});}else{const ta=document.createElement('textarea');ta.value=payload;document.body.appendChild(ta);ta.select();document.execCommand('copy');ta.remove();done(true);}}catch(e){alert('Almanac clipper error: '+e.message);}})();";

const MAX_IMAGE_BYTES = 3_500_000;
const ALLOWED_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);

const AUTO_SYNC_CADENCE_OPTIONS: Array<{ value: CheckIntervalHours; label: string }> = [
  { value: 6, label: 'Every 6 hours' },
  { value: 12, label: 'Every 12 hours' },
  { value: 24, label: 'Daily (recommended)' },
];

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.readAsDataURL(file);
  });
}

function extractUrlFromCurlText(raw: string): { url: string; suggestedName: string } | null {
  const match = raw.match(/['"]?(https?:\/\/[^\s'"]+)['"]?/i);
  if (!match) return null;
  try {
    const parsed = new URL(match[1]);
    // Prefer root origin if the cURL points at an internal /api/ or /graphql endpoint
    const isApiEndpoint = /^\/(api|graphql|v\d+|rest|rpc)\b/i.test(parsed.pathname);
    const displayUrl = isApiEndpoint ? parsed.origin : parsed.toString();
    const normalized = normalizeWebsiteUrl(displayUrl);
    if (!normalized.ok) return null;
    return { url: normalized.url, suggestedName: normalized.suggestedName };
  } catch {
    return null;
  }
}

function extractMetaFromClipperText(raw: string): { url: string; suggestedName: string } | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('ALMANAC_CAPTURE_V1:')) return null;
  try {
    const parsed = JSON.parse(trimmed.slice('ALMANAC_CAPTURE_V1:'.length)) as {
      url?: unknown;
      title?: unknown;
    };
    if (typeof parsed.url !== 'string') return null;
    const normalized = normalizeWebsiteUrl(parsed.url);
    if (!normalized.ok) return null;
    const cleanTitle =
      typeof parsed.title === 'string'
        ? parsed.title.replace(/\s+/g, ' ').trim().slice(0, 80)
        : '';
    return {
      url: normalized.url,
      suggestedName: cleanTitle || normalized.suggestedName,
    };
  } catch {
    return null;
  }
}

export function ImportCapturedModal({
  open,
  sources,
  initialSourceId,
  onClose,
  onImport,
  onConnectSession,
  onDisconnectSession,
}: ImportCapturedModalProps) {
  const [activeTab, setActiveTab] = useState<ImportTab>('autosync');
  const [selectedSourceId, setSelectedSourceId] = useState<string>('__new__');
  const [newUrl, setNewUrl] = useState('');
  const [newName, setNewName] = useState('');

  // Auto-Sync Session states (cleared immediately on submit/close)
  const [curlCommand, setCurlCommand] = useState('');
  const [showManualFields, setShowManualFields] = useState(false);
  const [apiUrl, setApiUrl] = useState('');
  const [cookieHeader, setCookieHeader] = useState('');
  const [authHeader, setAuthHeader] = useState('');
  const [showSecrets, setShowSecrets] = useState(false);
  const [cadenceHours, setCadenceHours] = useState<CheckIntervalHours>(24);
  const [disconnecting, setDisconnecting] = useState(false);

  // Clipper & Paste states
  const [clipText, setClipText] = useState('');
  const [copiedScript, setCopiedScript] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);

  // Screenshot Vision state
  const [images, setImages] = useState<AttachedImage[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [batchSuccessNote, setBatchSuccessNote] = useState<string | null>(null);

  const htmlFileInputRef = useRef<HTMLInputElement | null>(null);
  const imgFileInputRef = useRef<HTMLInputElement | null>(null);
  const wasOpenRef = useRef(false);
  const sourcesRef = useRef(sources);
  sourcesRef.current = sources;

  const clearFormInputs = useCallback(() => {
    setCurlCommand('');
    setApiUrl('');
    setCookieHeader('');
    setAuthHeader('');
    setShowSecrets(false);
    setClipText('');
    setPasteText('');
    setUploadedFileName(null);
    setImages([]);
  }, []);

  const handleCloseModal = useCallback(() => {
    if (submitting || disconnecting) return;
    clearFormInputs();
    setBatchSuccessNote(null);
    onClose();
  }, [submitting, disconnecting, clearFormInputs, onClose]);

  // Initialize ONLY when modal opens (never wipe inputs when live Firestore sources update!)
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    const currentSources = sourcesRef.current;
    let initialId = '__new__';
    if (initialSourceId && currentSources.some((s) => s.id === initialSourceId)) {
      initialId = initialSourceId;
    } else {
      // Prioritize an expired or unconnected login-gated site; otherwise start ready to add another!
      const expired = currentSources.find((s) => s.sessionStatus === 'expired');
      const unconnectedLogin = currentSources.find(
        (s) => s.accessMode === 'login-required' && s.sessionStatus !== 'connected',
      );
      if (expired) {
        initialId = expired.id;
      } else if (unconnectedLogin) {
        initialId = unconnectedLogin.id;
      } else {
        initialId = '__new__';
      }
    }
    setSelectedSourceId(initialId);

    const matchedSource = currentSources.find((s) => s.id === initialId);
    const initialCadence: CheckIntervalHours =
      matchedSource && [6, 12, 24].includes(matchedSource.checkIntervalHours)
        ? matchedSource.checkIntervalHours
        : 24;

    setActiveTab('autosync');
    setNewUrl('');
    setNewName('');
    setShowManualFields(false);
    setCadenceHours(initialCadence);
    setCopiedScript(false);
    setError(null);
    setBatchSuccessNote(null);
    clearFormInputs();
  }, [open, initialSourceId, clearFormInputs]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleCloseModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, handleCloseModal]);

  const appendImageFiles = useCallback(async (files: FileList | File[]) => {
    setError(null);
    const list = Array.from(files);
    const next: AttachedImage[] = [];
    for (const file of list) {
      if (!ALLOWED_MIMES.has(file.type)) {
        setError('Only PNG, JPEG, and WebP screenshots are supported.');
        continue;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        setError(`"${file.name}" exceeds the 3.5 MB per-screenshot limit.`);
        continue;
      }
      try {
        const dataUrl = await readFileAsDataUrl(file);
        const commaIdx = dataUrl.indexOf(',');
        const rawBase64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : dataUrl;
        next.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: file.name || 'Pasted screenshot.png',
          mimeType: file.type,
          data: rawBase64,
          previewUrl: dataUrl,
        });
      } catch {
        setError('Could not read one of the screenshots.');
      }
    }
    if (next.length > 0) {
      setImages((prev) => [...prev, ...next].slice(0, 4));
    }
  }, []);

  // Support direct Ctrl+V / Cmd+V screenshot paste when Screenshot tab is active
  useEffect(() => {
    if (!open || activeTab !== 'screenshots') return;
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const imageFiles: File[] = [];
      for (const item of Array.from(items)) {
        if (item.kind === 'file' && ALLOWED_MIMES.has(item.type)) {
          const f = item.getAsFile();
          if (f) imageFiles.push(f);
        }
      }
      if (imageFiles.length > 0) {
        e.preventDefault();
        void appendImageFiles(imageFiles);
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [open, activeTab, appendImageFiles]);

  if (!open) return null;

  const loginSources = sources.filter(
    (s) =>
      s.accessMode === 'login-required' ||
      s.sessionStatus === 'connected' ||
      s.sessionStatus === 'expired',
  );
  const publicSources = sources.filter(
    (s) =>
      s.accessMode !== 'login-required' &&
      s.sessionStatus !== 'connected' &&
      s.sessionStatus !== 'expired',
  );
  const connectedCount = loginSources.filter(
    (s) => s.sessionStatus === 'connected' && Boolean(s.encryptedSession),
  ).length;

  const activeSource =
    selectedSourceId !== '__new__'
      ? sources.find((s) => s.id === selectedSourceId) ?? null
      : null;

  const activeHref = activeSource ? safeHref(activeSource.url) : null;
  const isSourceConnected = Boolean(
    activeSource && activeSource.sessionStatus === 'connected' && activeSource.encryptedSession,
  );
  const isSourceExpired = Boolean(activeSource && activeSource.sessionStatus === 'expired');

  const handleSelectTarget = (nextId: string) => {
    setSelectedSourceId(nextId);
    const nextSrc = sources.find((s) => s.id === nextId);
    if (nextSrc && [6, 12, 24].includes(nextSrc.checkIntervalHours)) {
      setCadenceHours(nextSrc.checkIntervalHours);
    }
    setError(null);
  };

  const applyAutoFillFromCurl = (rawText: string) => {
    if (selectedSourceId !== '__new__') return;
    const extracted = extractUrlFromCurlText(rawText);
    if (!extracted) return;
    if (!newUrl.trim()) setNewUrl(extracted.url);
    if (!newName.trim()) setNewName(extracted.suggestedName);
  };

  const applyAutoFillFromClip = (rawText: string) => {
    if (selectedSourceId !== '__new__') return;
    const extracted = extractMetaFromClipperText(rawText);
    if (!extracted) return;
    if (!newUrl.trim()) setNewUrl(extracted.url);
    if (!newName.trim()) setNewName(extracted.suggestedName);
  };

  const handlePasteCurlFromClipboard = async () => {
    setError(null);
    try {
      const text = await navigator.clipboard.readText();
      if (!text || text.trim().length < 10) {
        setError('Clipboard looks empty. Use "Copy as cURL" in your browser DevTools Network tab first.');
        return;
      }
      const trimmed = text.trim();
      setCurlCommand(trimmed);
      applyAutoFillFromCurl(trimmed);
    } catch {
      setError('Browser blocked automatic clipboard read — click inside the box below and press Ctrl+V / Cmd+V.');
    }
  };

  const handleDisconnectCurrentSource = async () => {
    if (!activeSource || disconnecting) return;
    setDisconnecting(true);
    setError(null);
    try {
      await onDisconnectSession(activeSource);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to disconnect saved session.');
    } finally {
      setDisconnecting(false);
    }
  };

  const handleCopyBookmarklet = async () => {
    try {
      await navigator.clipboard.writeText(BOOKMARKLET_SCRIPT);
      setCopiedScript(true);
      window.setTimeout(() => setCopiedScript(false), 3000);
    } catch {
      setError('Clipboard access was blocked. Copy the script manually.');
    }
  };

  const handleReadClipboardIntoClipper = async () => {
    setError(null);
    try {
      const text = await navigator.clipboard.readText();
      if (!text || text.trim().length < 20) {
        setError('Your clipboard looks empty. Click the Almanac Clipper bookmark on your logged-in tab first.');
        return;
      }
      setClipText(text);
      applyAutoFillFromClip(text);
    } catch {
      setError('Browser blocked automatic clipboard read — click inside the box below and press Ctrl+V / Cmd+V.');
    }
  };

  const handleHtmlUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2_000_000) {
      setError('File is larger than 2 MB. Save the page as "Webpage, HTML Only" or copy the visible text.');
      return;
    }
    try {
      const text = await file.text();
      setPasteText(text);
      setUploadedFileName(file.name);
    } catch {
      setError('Could not read the uploaded file.');
    } finally {
      if (htmlFileInputRef.current) htmlFileInputRef.current.value = '';
    }
  };

  const handleImageFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void appendImageFiles(e.target.files);
    }
    if (imgFileInputRef.current) imgFileInputRef.current.value = '';
  };

  const executeSync = async (keepOpenForAnother: boolean) => {
    setError(null);
    setBatchSuccessNote(null);

    let target: { sourceId: string } | { newUrl: string; newName?: string };
    let displayLabel = '';

    if (selectedSourceId === '__new__') {
      // Try auto-extracting URL from cURL or Clipper if the user pasted directly without typing a URL
      let effectiveUrl = newUrl.trim();
      let effectiveName = newName.trim();
      if (!effectiveUrl && activeTab === 'autosync' && curlCommand.trim()) {
        const fromCurl = extractUrlFromCurlText(curlCommand.trim());
        if (fromCurl) {
          effectiveUrl = fromCurl.url;
          if (!effectiveName) effectiveName = fromCurl.suggestedName;
        }
      } else if (!effectiveUrl && activeTab === 'clipper' && clipText.trim()) {
        const fromClip = extractMetaFromClipperText(clipText.trim());
        if (fromClip) {
          effectiveUrl = fromClip.url;
          if (!effectiveName) effectiveName = fromClip.suggestedName;
        }
      }

      const parsed = normalizeWebsiteUrl(effectiveUrl);
      if (!parsed.ok) {
        setError(parsed.error);
        return;
      }
      displayLabel = effectiveName || parsed.suggestedName;
      target = { newUrl: parsed.url, newName: displayLabel };
    } else if (activeSource) {
      displayLabel = activeSource.name;
      target = { sourceId: activeSource.id };
    } else {
      setError('Please select a website or enter a new website URL.');
      return;
    }

    if (activeTab === 'autosync') {
      const trimmedCurl = curlCommand.trim();
      const trimmedCookie = cookieHeader.trim();
      const trimmedAuth = authHeader.trim();
      const trimmedApiUrl = apiUrl.trim();

      if (!trimmedCurl && !trimmedCookie && !trimmedAuth) {
        setError(
          'Paste a "Copy as cURL" command from your signed-in browser tab, or expand the manual fields to enter a Cookie or Authorization header.',
        );
        return;
      }

      if (trimmedApiUrl) {
        const parsedApi = normalizeWebsiteUrl(trimmedApiUrl);
        if (!parsedApi.ok) {
          setError(`Data endpoint URL is invalid: ${parsedApi.error}`);
          return;
        }
      }

      const connectPayload: ConnectSessionPayload = {
        curlCommand: trimmedCurl || undefined,
        apiUrl: trimmedApiUrl || undefined,
        cookieHeader: trimmedCookie || undefined,
        authHeader: trimmedAuth || undefined,
        checkIntervalHours: cadenceHours,
      };

      setSubmitting(true);
      try {
        const summary = await onConnectSession(target, connectPayload);
        clearFormInputs();
        if (keepOpenForAnother) {
          setSelectedSourceId('__new__');
          setNewUrl('');
          setNewName('');
          setBatchSuccessNote(
            summary || `Connected ${displayLabel} — ready to add your next login-gated website.`,
          );
        } else {
          onClose();
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Could not verify this signed-in session. Make sure you copied a request from your signed-in opportunities page.',
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    let payload: CaptureImportPayload;
    if (activeTab === 'clipper') {
      if (clipText.trim().length < 20) {
        setError('Paste the captured page from the Browser Clipper before extracting.');
        return;
      }
      payload = { mode: 'browser-clip', content: clipText.trim() };
    } else if (activeTab === 'paste') {
      if (pasteText.trim().length < 20) {
        setError('Paste copied event text or upload a saved HTML page first.');
        return;
      }
      payload = { mode: 'pasted-content', content: pasteText.trim() };
    } else {
      if (images.length === 0) {
        setError('Attach or paste at least one screenshot of the logged-in event board.');
        return;
      }
      payload = {
        mode: 'screenshot-vision',
        images: images.map((img) => ({ mimeType: img.mimeType, data: img.data })),
      };
    }

    setSubmitting(true);
    try {
      const summary = await onImport(target, payload);
      clearFormInputs();
      if (keepOpenForAnother) {
        setSelectedSourceId('__new__');
        setNewUrl('');
        setNewName('');
        setBatchSuccessNote(
          summary || `Synced ${displayLabel} — ready to add another login-gated website.`,
        );
      } else {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to extract events from this capture.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void executeSync(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-captured-title"
    >
      <div
        className="fixed inset-0 bg-[#1C1917]/35 backdrop-blur-[1px]"
        onClick={handleCloseModal}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-2xl bg-white border border-[#E3DDD1] rounded-lg overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E3DDD1] flex items-start justify-between gap-4 bg-[#F8F6F1]/70">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[#14532D] mb-1">
              <Lock className="w-3.5 h-3.5" />
              <span>Login-gated websites</span>
              {loginSources.length > 0 && (
                <span className="font-mono text-[#78716C] font-normal tabular-nums">
                  · {connectedCount} of {loginSources.length} auto-syncing
                </span>
              )}
            </div>
            <h2 id="import-captured-title" className="font-serif text-xl font-medium text-[#1C1917]">
              Connect &amp; sync any number of login-gated sites
            </h2>
            <p className="mt-1 text-xs text-[#57534E]">
              Each website stores its own isolated encrypted session so Cordy, university portals, and member hubs all check automatically alongside your public websites.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCloseModal}
            aria-label="Close sync dialog"
            className="p-1.5 text-[#57534E] hover:text-[#1C1917] rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-5">
          {/* Batch confirmation banner when adding multiple sites in a row */}
          {batchSuccessNote && (
            <div
              role="status"
              className="p-3 bg-[#ECF2EE] border border-[#14532D]/25 rounded-md flex items-center justify-between gap-3 text-xs text-[#14532D]"
            >
              <span className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{batchSuccessNote}</span>
              </span>
              <button
                type="button"
                onClick={() => setBatchSuccessNote(null)}
                aria-label="Dismiss confirmation"
                className="p-0.5 hover:opacity-75 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Multi-site quick switcher + Add New button */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#57534E]">
                Choose a website or add another
              </span>
              {activeHref && (
                <a
                  href={activeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#14532D] hover:underline"
                >
                  <span>Open {activeSource?.domain} in new tab</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
              )}
            </div>

            {/* Quick switcher strip for all login-gated websites + "+ Add new website" */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleSelectTarget('__new__')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                  selectedSourceId === '__new__'
                    ? 'border-[#14532D] bg-[#14532D] text-white'
                    : 'border-[#14532D]/35 bg-[#ECF2EE] text-[#14532D] hover:bg-[#DFEAE3]'
                }`}
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Add new login-gated site</span>
              </button>

              {loginSources.map((src) => {
                const isSelected = selectedSourceId === src.id;
                const connected = src.sessionStatus === 'connected' && Boolean(src.encryptedSession);
                const expired = src.sessionStatus === 'expired';
                return (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => handleSelectTarget(src.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md border transition-colors max-w-[220px] cursor-pointer ${
                      isSelected
                        ? 'border-[#14532D] bg-[#ECF2EE] text-[#14532D] font-semibold'
                        : 'border-[#E3DDD1] bg-[#F8F6F1] text-[#57534E] hover:text-[#1C1917] hover:border-[#CFC7B7]'
                    }`}
                  >
                    {connected ? (
                      <CheckCircle2 className="w-3 h-3 text-[#14532D] shrink-0" />
                    ) : expired ? (
                      <AlertTriangle className="w-3 h-3 text-[#B45309] shrink-0" />
                    ) : (
                      <Lock className="w-3 h-3 text-[#78716C] shrink-0" />
                    )}
                    <span className="truncate">{src.name}</span>
                  </button>
                );
              })}
            </div>

            {/* Optional dropdown if user also wants to switch an existing public website to login-gated */}
            {publicSources.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <label htmlFor="capture-source-select" className="text-[11.5px] text-[#78716C] shrink-0">
                  Or pick from all tracked websites:
                </label>
                <select
                  id="capture-source-select"
                  value={selectedSourceId}
                  onChange={(e) => handleSelectTarget(e.target.value)}
                  className="flex-1 min-w-[200px] px-2.5 py-1.5 text-xs text-[#1C1917] bg-[#F8F6F1] border border-[#E3DDD1] rounded-md focus:border-[#14532D] focus:bg-white cursor-pointer"
                >
                  <option value="__new__">+ Add a new login-gated website…</option>
                  {loginSources.length > 0 && (
                    <optgroup label="Login-gated websites">
                      {loginSources.map((src) => {
                        const statusNote =
                          src.sessionStatus === 'connected' && src.encryptedSession
                            ? ' — Auto-sync connected'
                            : src.sessionStatus === 'expired'
                              ? ' — Session expired'
                              : ' — Needs setup';
                        return (
                          <option key={src.id} value={src.id}>
                            {src.name} ({src.domain}){statusNote}
                          </option>
                        );
                      })}
                    </optgroup>
                  )}
                  <optgroup label="Public websites (convert to login-gated)">
                    {publicSources.map((src) => (
                      <option key={src.id} value={src.id}>
                        {src.name} ({src.domain})
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>
            )}

            {selectedSourceId === '__new__' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label htmlFor="capture-new-url" className="block text-xs text-[#57534E] mb-1">
                    Website URL
                  </label>
                  <input
                    id="capture-new-url"
                    type="text"
                    value={newUrl}
                    onChange={(e) => {
                      setNewUrl(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="https://portal.example.com/events"
                    className="w-full px-3 py-2 text-sm bg-[#F8F6F1] border border-[#E3DDD1] rounded-md text-[#1C1917] placeholder:text-[#78716C] focus:border-[#14532D] focus:bg-white"
                  />
                  <p className="mt-1 text-[11px] text-[#78716C]">
                    Auto-filled if you paste a cURL command or Browser Clipper capture below.
                  </p>
                </div>
                <div>
                  <label htmlFor="capture-new-name" className="block text-xs text-[#57534E] mb-1">
                    Display name (optional)
                  </label>
                  <input
                    id="capture-new-name"
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Cordy, Handshake, NUS Portal"
                    className="w-full px-3 py-2 text-sm bg-[#F8F6F1] border border-[#E3DDD1] rounded-md text-[#1C1917] placeholder:text-[#78716C] focus:border-[#14532D] focus:bg-white"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 4-Method Tabs */}
          <div
            role="tablist"
            aria-label="Sync method"
            className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-[#F1EDE5] border border-[#E3DDD1] rounded-md"
          >
            {(
              [
                ['autosync', 'Auto-Sync Once', KeyRound],
                ['clipper', '1-Click Clipper', Code2],
                ['paste', 'Paste / HTML', FileCode2],
                ['screenshots', 'Screenshots', ImagePlus],
              ] as const
            ).map(([id, label, Icon]) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setActiveTab(id);
                    setError(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-white text-[#14532D] shadow-xs'
                      : 'text-[#57534E] hover:text-[#1C1917]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {/* Tab 1: Persistent Encrypted Auto-Sync Session (Connect Once -> Auto-Check Daily) */}
          {activeTab === 'autosync' && (
            <div className="space-y-4">
              {isSourceConnected && activeSource && (
                <div className="p-3.5 bg-[#ECF2EE] border border-[#14532D]/25 rounded-md flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#14532D] flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Auto-sync session connected for {activeSource.name}</span>
                    </p>
                    <p className="text-[11.5px] text-[#57534E] mt-0.5 truncate">
                      {activeSource.sessionHint || 'Encrypted session active'} · checks automatically without re-login.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDisconnectCurrentSource()}
                    disabled={disconnecting || submitting}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#991B1B] bg-white border border-[#991B1B]/25 hover:bg-[#FBEFEF] rounded-md transition-colors disabled:opacity-60 cursor-pointer shrink-0"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                    <span>{disconnecting ? 'Disconnecting…' : 'Disconnect'}</span>
                  </button>
                </div>
              )}

              {isSourceExpired && activeSource && (
                <div className="p-3.5 bg-[#FEF7E8] border border-[#D97706]/30 rounded-md flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
                  <div className="text-xs text-[#78350F] leading-relaxed">
                    <p className="font-semibold">Previous session expired on {activeSource.domain}</p>
                    <p className="mt-0.5">
                      Sign into {activeSource.name} in your browser and paste a fresh <strong>Copy as cURL</strong> below to resume automatic checks. Your other connected websites are unaffected.
                    </p>
                  </div>
                </div>
              )}

              <div className="p-4 bg-[#F8F6F1] border border-[#E3DDD1] rounded-md space-y-2.5">
                <p className="text-xs font-semibold text-[#1C1917]">
                  Connect once after signing in — supports GET, POST/GraphQL &amp; token APIs
                </p>
                <ol className="text-xs text-[#57534E] space-y-1.5 list-decimal list-inside leading-relaxed">
                  <li>
                    Sign into <strong className="text-[#1C1917]">{activeSource?.name || 'your website'}</strong> in a browser tab and open its events or opportunities page.
                  </li>
                  <li>
                    Press <kbd className="px-1.5 py-0.5 bg-white border border-[#E3DDD1] rounded font-mono text-[11px]">F12</kbd> (DevTools) → <strong className="text-[#1C1917]">Network</strong> tab → click <strong className="text-[#1C1917]">Doc</strong> and refresh once (make sure <strong className="text-[#1C1917]">Type</strong> is <code className="font-mono text-[11px]">document</code>; if the site loads events separately via an API, check <strong className="text-[#1C1917]">Fetch/XHR</strong> instead).
                  </li>
                  <li>
                    Right-click that <code className="font-mono text-[11px]">document</code> request → <strong className="text-[#1C1917]">Copy</strong> → <strong className="text-[#1C1917]">Copy as cURL (bash)</strong>, then paste below.
                  </li>
                </ol>
                <p className="text-[11.5px] text-[#57534E] flex items-start gap-1.5 pt-1 border-t border-[#E3DDD1]/80">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#14532D] shrink-0 mt-0.5" />
                  <span>
                    Each website&apos;s session is encrypted independently on the server and checked automatically whenever you open Almanac.
                  </span>
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="autosync-curl-textarea" className="text-xs font-medium text-[#57534E]">
                    Paste &ldquo;Copy as cURL&rdquo; command (recommended)
                  </label>
                  <button
                    type="button"
                    onClick={() => void handlePasteCurlFromClipboard()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#14532D] bg-[#ECF2EE] hover:bg-[#DFEAE3] rounded-md transition-colors cursor-pointer"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    <span>Paste from clipboard</span>
                  </button>
                </div>
                <textarea
                  id="autosync-curl-textarea"
                  rows={4}
                  autoComplete="off"
                  spellCheck={false}
                  value={curlCommand}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setCurlCommand(nextVal);
                    applyAutoFillFromCurl(nextVal);
                    if (error) setError(null);
                  }}
                  placeholder={`curl 'https://example.com/api/opportunities' -H 'cookie: ...' -H 'authorization: Bearer ...'`}
                  className="w-full px-3.5 py-2.5 text-xs font-mono bg-[#F8F6F1] border border-[#E3DDD1] rounded-md text-[#1C1917] placeholder:text-[#78716C] focus:border-[#14532D] focus:bg-white resize-y"
                />
              </div>

              {/* Automatic check cadence */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div>
                  <label htmlFor="autosync-cadence-select" className="block text-xs font-medium text-[#1C1917]">
                    Automatic check frequency
                  </label>
                  <p className="text-[11px] text-[#78716C]">
                    Runs automatically whenever you open Almanac and on schedule.
                  </p>
                </div>
                <select
                  id="autosync-cadence-select"
                  value={cadenceHours}
                  onChange={(e) => setCadenceHours(Number(e.target.value) as CheckIntervalHours)}
                  className="px-3 py-1.5 text-xs font-medium text-[#1C1917] bg-[#F8F6F1] border border-[#E3DDD1] rounded-md focus:border-[#14532D] focus:bg-white cursor-pointer"
                >
                  {AUTO_SYNC_CADENCE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Collapsible manual headers fallback */}
              <div className="border-t border-[#E3DDD1] pt-3">
                <button
                  type="button"
                  onClick={() => setShowManualFields((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#57534E] hover:text-[#1C1917] cursor-pointer"
                >
                  {showManualFields ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                  <span>Or enter API endpoint URL &amp; Cookie / Authorization header manually</span>
                </button>

                {showManualFields && (
                  <div className="mt-3 space-y-3 pl-1">
                    <div>
                      <label htmlFor="autosync-api-url" className="block text-xs font-medium text-[#57534E] mb-1">
                        Optional API / feed URL (defaults to website URL above)
                      </label>
                      <input
                        id="autosync-api-url"
                        type="text"
                        autoComplete="off"
                        value={apiUrl}
                        onChange={(e) => setApiUrl(e.target.value)}
                        placeholder="https://example.com/api/opportunities"
                        className="w-full px-3 py-2 text-xs font-mono bg-[#F8F6F1] border border-[#E3DDD1] rounded-md text-[#1C1917] placeholder:text-[#78716C] focus:border-[#14532D] focus:bg-white"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label htmlFor="session-cookie-input" className="text-xs font-medium text-[#57534E]">
                          Cookie header (optional)
                        </label>
                        <button
                          type="button"
                          onClick={() => setShowSecrets((v) => !v)}
                          className="inline-flex items-center gap-1 text-[11px] text-[#57534E] hover:text-[#1C1917] cursor-pointer"
                        >
                          {showSecrets ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                          <span>{showSecrets ? 'Hide' : 'Show'}</span>
                        </button>
                      </div>
                      <input
                        id="session-cookie-input"
                        type={showSecrets ? 'text' : 'password'}
                        autoComplete="off"
                        value={cookieHeader}
                        onChange={(e) => setCookieHeader(e.target.value)}
                        placeholder="session_id=...; ..."
                        className="w-full px-3 py-2 text-xs font-mono bg-[#F8F6F1] border border-[#E3DDD1] rounded-md text-[#1C1917] placeholder:text-[#78716C] focus:border-[#14532D] focus:bg-white"
                      />
                    </div>

                    <div>
                      <label htmlFor="session-auth-input" className="block text-xs font-medium text-[#57534E] mb-1">
                        Authorization header (optional)
                      </label>
                      <input
                        id="session-auth-input"
                        type={showSecrets ? 'text' : 'password'}
                        autoComplete="off"
                        value={authHeader}
                        onChange={(e) => setAuthHeader(e.target.value)}
                        placeholder="Bearer eyJ..."
                        className="w-full px-3 py-2 text-xs font-mono bg-[#F8F6F1] border border-[#E3DDD1] rounded-md text-[#1C1917] placeholder:text-[#78716C] focus:border-[#14532D] focus:bg-white"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Tab 2: 1-Click Browser Clipper */}
          {activeTab === 'clipper' && (
            <div className="space-y-4">
              <div className="p-4 bg-[#F8F6F1] border border-[#E3DDD1] rounded-md space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#1C1917]">
                    Works on any logged-in website (auto-detects URL, images &amp; links)
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleCopyBookmarklet()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#14532D] text-white hover:bg-[#0F3F22] rounded-md transition-colors cursor-pointer"
                  >
                    {copiedScript ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Copied clipper script</span>
                      </>
                    ) : (
                      <>
                        <Clipboard className="w-3.5 h-3.5" />
                        <span>Copy clipper script</span>
                      </>
                    )}
                  </button>
                </div>
                <ol className="text-xs text-[#57534E] space-y-1.5 list-decimal list-inside leading-relaxed">
                  <li>
                    <strong className="text-[#1C1917]">One-time setup:</strong> Click <em>Copy clipper script</em>, create a browser bookmark named <span className="font-mono text-[#1C1917]">Clip to Almanac</span>, and paste the script as its URL.
                  </li>
                  <li>
                    <strong className="text-[#1C1917]">Use on any portal:</strong> Open any signed-in event board, scroll so cards load, and click your <span className="font-mono text-[#1C1917]">Clip to Almanac</span> bookmark.
                  </li>
                  <li>
                    <strong className="text-[#1C1917]">Paste below:</strong> Click <em>Paste from clipboard</em> — Almanac auto-fills the site link and extracts every event without storing credentials.
                  </li>
                </ol>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="clipper-textarea" className="text-xs font-medium text-[#57534E]">
                    Clipped page capture
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleReadClipboardIntoClipper()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#14532D] bg-[#ECF2EE] hover:bg-[#DFEAE3] rounded-md transition-colors cursor-pointer"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    <span>Paste from clipboard</span>
                  </button>
                </div>
                <textarea
                  id="clipper-textarea"
                  rows={5}
                  value={clipText}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setClipText(nextVal);
                    applyAutoFillFromClip(nextVal);
                    if (error) setError(null);
                  }}
                  placeholder="Click 'Paste from clipboard' or press Ctrl+V / Cmd+V here after clicking your Clip to Almanac bookmark…"
                  className="w-full px-3.5 py-2.5 text-xs font-mono bg-[#F8F6F1] border border-[#E3DDD1] rounded-md text-[#1C1917] placeholder:text-[#78716C] focus:border-[#14532D] focus:bg-white resize-y"
                />
                {clipText.trim().length > 0 && (
                  <p className="text-[11.5px] font-mono text-[#14532D]">
                    {clipText.trim().startsWith('ALMANAC_CAPTURE_V1:')
                      ? `Structured Almanac capture detected (${clipText.length.toLocaleString()} chars)`
                      : `Captured content ready (${clipText.length.toLocaleString()} chars)`}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Tab 3: Paste Page Text or Upload Saved HTML */}
          {activeTab === 'paste' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[#57534E]">
                  Press <kbd className="px-1.5 py-0.5 bg-[#F1EDE5] border border-[#E3DDD1] rounded font-mono text-[11px]">Ctrl+A</kbd> then <kbd className="px-1.5 py-0.5 bg-[#F1EDE5] border border-[#E3DDD1] rounded font-mono text-[11px]">Ctrl+C</kbd> on your logged-in page and paste below, or upload a saved <span className="font-mono">.html</span> file (<kbd className="px-1.5 py-0.5 bg-[#F1EDE5] border border-[#E3DDD1] rounded font-mono text-[11px]">Ctrl+S</kbd>).
                </p>
                <input
                  ref={htmlFileInputRef}
                  type="file"
                  accept=".html,.htm,.txt,.json,text/html,text/plain,application/json"
                  onChange={(e) => void handleHtmlUpload(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => htmlFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1C1917] bg-white border border-[#CFC7B7] hover:border-[#14532D] rounded-md transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload .html / .txt</span>
                </button>
              </div>

              {uploadedFileName && (
                <div className="flex items-center justify-between px-3 py-2 bg-[#ECF2EE] text-[#14532D] text-xs rounded-md">
                  <span className="truncate font-medium">Loaded file: {uploadedFileName}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setPasteText('');
                      setUploadedFileName(null);
                    }}
                    className="underline ml-2 shrink-0 cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              )}

              <textarea
                rows={7}
                value={pasteText}
                onChange={(e) => {
                  setPasteText(e.target.value);
                  setUploadedFileName(null);
                  if (error) setError(null);
                }}
                placeholder="Paste copied page text or HTML source from any signed-in event listing page…"
                className="w-full px-3.5 py-2.5 text-xs bg-[#F8F6F1] border border-[#E3DDD1] rounded-md text-[#1C1917] placeholder:text-[#78716C] focus:border-[#14532D] focus:bg-white resize-y"
              />
              {pasteText.length > 0 && (
                <p className="text-[11.5px] font-mono text-[#78716C]">
                  {pasteText.length.toLocaleString()} characters ready for AI extraction
                </p>
              )}
            </div>
          )}

          {/* Tab 4: Multimodal Screenshot Vision */}
          {activeTab === 'screenshots' && (
            <div className="space-y-3">
              <p className="text-xs text-[#57534E] leading-relaxed">
                Take screenshots of any signed-in event board and press{' '}
                <kbd className="px-1.5 py-0.5 bg-[#F1EDE5] border border-[#E3DDD1] rounded font-mono text-[11px]">Ctrl+V</kbd>{' '}
                directly here, or upload up to 4 images. Gemini Vision reads every visible opportunity card and deadline.
              </p>

              <input
                ref={imgFileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                onChange={handleImageFileChange}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => imgFileInputRef.current?.click()}
                disabled={images.length >= 4}
                className="w-full py-7 px-4 border border-dashed border-[#CFC7B7] hover:border-[#14532D] bg-[#F8F6F1] hover:bg-[#F1EDE5]/70 rounded-md flex flex-col items-center justify-center gap-2 text-center transition-colors disabled:opacity-50 cursor-pointer"
              >
                <ImagePlus className="w-6 h-6 text-[#14532D]" />
                <span className="text-xs font-medium text-[#1C1917]">
                  {images.length >= 4
                    ? 'Maximum 4 screenshots attached'
                    : 'Click to upload screenshots, or press Ctrl+V to paste'}
                </span>
                <span className="text-[11px] text-[#78716C]">
                  PNG, JPG, or WebP · up to 4 images (max 3.5 MB each)
                </span>
              </button>

              {images.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                  {images.map((img) => (
                    <div
                      key={img.id}
                      className="relative group border border-[#E3DDD1] rounded-md overflow-hidden bg-[#F1EDE5] aspect-[4/3]"
                    >
                      <img
                        src={img.previewUrl}
                        alt={img.name}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setImages((prev) => prev.filter((item) => item.id !== img.id))}
                        aria-label={`Remove ${img.name}`}
                        className="absolute top-1.5 right-1.5 p-1 bg-[#1C1917]/80 text-white rounded hover:bg-[#991B1B] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="text-xs text-[#991B1B] bg-[#FBEFEF] border border-[#991B1B]/25 px-3.5 py-2.5 rounded-md leading-relaxed"
            >
              {error}
            </p>
          )}

          {/* Footer actions — supports rapid multi-site onboarding ("... & add another") */}
          <div className="pt-3 border-t border-[#E3DDD1] flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={handleCloseModal}
              disabled={submitting || disconnecting}
              className="px-3.5 py-2 text-sm font-medium text-[#57534E] hover:text-[#1C1917] rounded-md cursor-pointer"
            >
              Done
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void executeSync(true)}
                disabled={submitting || disconnecting}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-[#14532D] bg-[#ECF2EE] hover:bg-[#DFEAE3] border border-[#14532D]/30 rounded-md disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{activeTab === 'autosync' ? 'Connect & add another' : 'Sync & add another'}</span>
              </button>

              <button
                type="submit"
                disabled={submitting || disconnecting}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
              >
                {submitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>{activeTab === 'autosync' ? 'Verifying & connecting…' : 'Extracting events…'}</span>
                  </>
                ) : activeTab === 'autosync' ? (
                  <span>{isSourceConnected || isSourceExpired ? 'Update & close' : 'Connect & close'}</span>
                ) : (
                  <span>Extract &amp; close</span>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
