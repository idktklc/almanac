import { Fragment, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  KeyRound,
  Lock,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Unlink,
} from 'lucide-react';
import { CHECK_INTERVAL_OPTIONS } from '../lib/constants';
import { formatRelativeTime, formatShortDateTime, safeHref } from '../lib/validation';
import type { EventSource, SyncLog } from '../types';

interface SourcesViewProps {
  sources: EventSource[];
  syncLogs: SyncLog[];
  scanningSourceIds: Set<string>;
  onOpenAddModal: () => void;
  onOpenImportCapture: (sourceId?: string) => void;
  onEditSource: (source: EventSource) => void;
  onScanSource: (source: EventSource, force?: boolean) => Promise<void>;
  onDisconnectSession: (source: EventSource) => Promise<void>;
  onScanAll: (force?: boolean) => Promise<void>;
  onTogglePause: (source: EventSource) => Promise<void>;
  onDeleteSource: (source: EventSource, removeEvents: boolean) => Promise<void>;
  isBulkScanning: boolean;
}

export function SourcesView({
  sources,
  syncLogs,
  scanningSourceIds,
  onOpenAddModal,
  onOpenImportCapture,
  onEditSource,
  onScanSource,
  onDisconnectSession,
  onScanAll,
  onTogglePause,
  onDeleteSource,
  isBulkScanning,
}: SourcesViewProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<EventSource | null>(null);
  const [removeEventsChecked, setRemoveEventsChecked] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [disconnectingId, setDisconnectingId] = useState<string | null>(null);
  const [sourceFilterTab, setSourceFilterTab] = useState<'all' | 'public' | 'login' | 'attention'>('all');

  const isLoginGatedSource = (s: EventSource) =>
    s.accessMode === 'login-required' ||
    s.sessionStatus === 'connected' ||
    s.sessionStatus === 'expired';

  const activeCount = sources.filter((s) => s.status === 'active').length;
  const pausedCount = sources.filter((s) => s.status === 'paused').length;
  const loginGatedCount = sources.filter(isLoginGatedSource).length;
  const connectedLoginCount = sources.filter(
    (s) => s.sessionStatus === 'connected' && Boolean(s.encryptedSession),
  ).length;
  const publicCount = sources.length - loginGatedCount;
  const errorCount = sources.filter((s) => s.status === 'error' || s.sessionStatus === 'expired').length;
  const totalEvents = sources.reduce((acc, s) => acc + (s.eventCount || 0), 0);

  const visibleSources = sources.filter((s) => {
    if (sourceFilterTab === 'public') return !isLoginGatedSource(s);
    if (sourceFilterTab === 'login') return isLoginGatedSource(s);
    if (sourceFilterTab === 'attention') return s.status === 'error' || s.sessionStatus === 'expired';
    return true;
  });

  const hasAutoCheckableSources = sources.some(
    (s) =>
      s.accessMode !== 'login-required' ||
      (s.sessionStatus === 'connected' && Boolean(s.encryptedSession)),
  );

  const intervalLabel = (hrs: number) =>
    CHECK_INTERVAL_OPTIONS.find((o) => o.value === hrs)?.shortLabel ?? `${hrs}h`;

  const logsForSource = (sourceId: string) =>
    syncLogs.filter((l) => l.sourceId === sourceId).slice(0, 8);

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await onDeleteSource(pendingDelete, removeEventsChecked);
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleDisconnect = async (src: EventSource) => {
    setDisconnectingId(src.id);
    try {
      await onDisconnectSession(src);
    } finally {
      setDisconnectingId(null);
    }
  };

  return (
    <div className="max-w-[1040px] mx-auto px-5 sm:px-8 py-8 sm:py-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#E3DDD1]">
        <div>
          <h1 className="font-serif text-[28px] sm:text-[34px] font-medium leading-[1.15] text-[#1C1917]">
            Monitored websites
          </h1>
          <p className="mt-2 text-sm text-[#57534E] font-mono tabular-nums">
            {activeCount} active
            {loginGatedCount > 0
              ? ` (${connectedLoginCount}/${loginGatedCount} login-gated auto-syncing)`
              : ''}
            {pausedCount > 0 ? ` · ${pausedCount} paused` : ''}
            {errorCount > 0 ? ` · ${errorCount} attention needed` : ''} · {totalEvents} tracked events
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenImportCapture()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#14532D] border border-[#14532D]/35 bg-[#ECF2EE] hover:bg-[#DFEAE3] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Sync logged-in sites</span>
          </button>
          {hasAutoCheckableSources && (
            <button
              type="button"
              onClick={() => void onScanAll(true)}
              disabled={isBulkScanning}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1C1917] border border-[#CFC7B7] bg-white hover:border-[#14532D] rounded-md disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isBulkScanning ? 'animate-spin' : ''}`} />
              <span>{isBulkScanning ? 'Checking…' : 'Force re-scan all'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenAddModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add website</span>
          </button>
        </div>
      </div>

      {/* Filter bar for managing many public and login-gated websites */}
      {sources.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 py-4 border-b border-[#E3DDD1]">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F1EDE5] border border-[#E3DDD1] rounded-md">
            {(
              [
                ['all', 'All', sources.length],
                ['public', 'Public', publicCount],
                ['login', 'Login-gated', loginGatedCount],
                ...(errorCount > 0 ? ([['attention', 'Needs attention', errorCount]] as const) : []),
              ] as Array<['all' | 'public' | 'login' | 'attention', string, number]>
            ).map(([id, label, count]) => {
              const active = sourceFilterTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSourceFilterTab(id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white text-[#1C1917] shadow-xs'
                      : 'text-[#57534E] hover:text-[#1C1917]'
                  }`}
                >
                  <span>{label}</span>
                  <span className="font-mono text-[11px] text-[#78716C] tabular-nums">{count}</span>
                </button>
              );
            })}
          </div>

          {sourceFilterTab === 'login' && (
            <button
              type="button"
              onClick={() => onOpenImportCapture()}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#14532D] hover:underline whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Connect another login-gated website</span>
            </button>
          )}
        </div>
      )}

      {sources.length === 0 ? (
        <div className="py-16 text-center border-b border-[#E3DDD1]">
          <p className="font-serif italic text-2xl text-[#1C1917]">No websites added yet.</p>
          <p className="mt-2 text-sm text-[#57534E] max-w-md mx-auto leading-relaxed">
            Add links to conference calendars, hackathon hubs, fellowship directories, or login-gated portals. Almanac watches them for updates automatically.
          </p>
          <button
            type="button"
            onClick={onOpenAddModal}
            className="mt-6 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add your first website</span>
          </button>
        </div>
      ) : visibleSources.length === 0 ? (
        <div className="py-14 text-center border-b border-[#E3DDD1]">
          <p className="font-serif italic text-xl text-[#1C1917]">
            No websites in this filter yet.
          </p>
          <p className="mt-1.5 text-sm text-[#57534E]">
            {sourceFilterTab === 'login'
              ? 'Connect any number of Google-login or member-only event sites.'
              : 'Try switching back to All websites.'}
          </p>
          {sourceFilterTab === 'login' && (
            <button
              type="button"
              onClick={() => onOpenImportCapture()}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] transition-colors cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Add login-gated website</span>
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[740px]">
            <thead>
              <tr className="border-b border-[#E3DDD1] text-xs font-medium text-[#78716C]">
                <th className="py-3 pr-4 font-medium">Website</th>
                <th className="py-3 px-3 font-medium">Cadence</th>
                <th className="py-3 px-3 font-medium">Last checked</th>
                <th className="py-3 px-3 font-medium">Latest update</th>
                <th className="py-3 px-3 font-medium text-right">Events</th>
                <th className="py-3 pl-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3DDD1] text-sm">
              {visibleSources.map((src) => {
                const isScanning = scanningSourceIds.has(src.id);
                const isExpanded = expandedId === src.id;
                const href = safeHref(src.url);
                const logs = isExpanded ? logsForSource(src.id) : [];
                const isConnectedSession =
                  src.sessionStatus === 'connected' && Boolean(src.encryptedSession);
                const isExpiredSession = src.sessionStatus === 'expired';
                const isDisconnecting = disconnectingId === src.id;

                return (
                  <Fragment key={src.id}>
                    <tr className="hover:bg-[#F1EDE5]/50 transition-colors">
                      <td className="py-3.5 pr-4 align-top">
                        <div className="flex items-start gap-2">
                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : src.id)}
                            aria-expanded={isExpanded}
                            aria-label={`Toggle check history for ${src.name}`}
                            className="mt-0.5 p-0.5 text-[#78716C] hover:text-[#1C1917] cursor-pointer"
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronRight className="w-4 h-4" />
                            )}
                          </button>
                          <div className="min-w-0">
                            <p className="font-medium text-[#1C1917] leading-snug flex flex-wrap items-center gap-1.5">
                              <span>{src.name}</span>
                              {isConnectedSession ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-normal text-[#14532D]">
                                  <KeyRound className="w-3 h-3" />
                                  <span>Auto-sync connected</span>
                                </span>
                              ) : isExpiredSession ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-normal text-[#B45309]">
                                  <AlertTriangle className="w-3 h-3" />
                                  <span>Session expired</span>
                                </span>
                              ) : src.accessMode === 'login-required' ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-normal text-[#57534E]">
                                  <Lock className="w-3 h-3" />
                                  <span>Login-gated</span>
                                </span>
                              ) : null}
                              {src.status === 'paused' && (
                                <span className="text-xs font-normal text-[#78716C]">
                                  · Paused
                                </span>
                              )}
                            </p>
                            {href ? (
                              <a
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs text-[#78716C] hover:text-[#14532D] mt-0.5 break-all"
                              >
                                <span className="truncate max-w-[260px]">{src.domain}</span>
                                <ArrowUpRight className="w-3 h-3 shrink-0" />
                              </a>
                            ) : (
                              <span className="text-xs text-[#78716C]">{src.domain}</span>
                            )}
                            {isConnectedSession && src.sessionHint && (
                              <span className="block text-[11px] font-mono text-[#14532D]/85 mt-0.5 truncate max-w-[280px]">
                                {src.sessionHint}
                              </span>
                            )}
                            {src.defaultCategory && (
                              <span className="block text-[11px] text-[#78716C] mt-0.5">
                                Hint: {src.defaultCategory}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 align-top font-mono text-xs text-[#57534E] tabular-nums whitespace-nowrap">
                        {isConnectedSession
                          ? intervalLabel(src.checkIntervalHours || 24)
                          : src.accessMode === 'login-required'
                            ? 'Manual sync'
                            : intervalLabel(src.checkIntervalHours)}
                      </td>

                      <td className="py-3.5 px-3 align-top font-mono text-xs text-[#57534E] tabular-nums whitespace-nowrap">
                        {isScanning ? 'Scanning…' : formatRelativeTime(src.lastCheckedAt)}
                      </td>

                      <td className="py-3.5 px-3 align-top text-xs max-w-[240px]">
                        {isExpiredSession ? (
                          <div className="space-y-1">
                            <span className="text-[#B45309] leading-snug block">
                              {src.lastSyncSummary || 'Saved session expired — reconnect once'}
                            </span>
                            <button
                              type="button"
                              onClick={() => onOpenImportCapture(src.id)}
                              className="text-[11px] font-medium text-[#14532D] hover:underline cursor-pointer"
                            >
                              Reconnect session once →
                            </button>
                          </div>
                        ) : src.status === 'error' ? (
                          <div className="space-y-1">
                            <span className="text-[#991B1B] leading-snug block">
                              Error: {src.lastSyncSummary || 'Could not reach page'}
                            </span>
                            <button
                              type="button"
                              onClick={() => onOpenImportCapture(src.id)}
                              className="text-[11px] font-medium text-[#14532D] hover:underline cursor-pointer"
                            >
                              Behind a login? Connect auto-sync →
                            </button>
                          </div>
                        ) : (
                          <span className="text-[#57534E] leading-snug block">
                            {src.lastSyncSummary || 'Pending first check'}
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-3 align-top text-right font-mono text-xs text-[#1C1917] tabular-nums">
                        {src.eventCount}
                      </td>

                      <td className="py-3.5 pl-3 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {isConnectedSession ? (
                            <>
                              <button
                                type="button"
                                onClick={() => void onScanSource(src, true)}
                                disabled={isScanning}
                                title="Check signed-in page automatically now"
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#14532D] hover:bg-[#ECF2EE] rounded disabled:opacity-50 transition-colors cursor-pointer"
                              >
                                <RefreshCw className={`w-3 h-3 ${isScanning ? 'animate-spin' : ''}`} />
                                <span>Check</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenImportCapture(src.id)}
                                title="Manage or reconnect saved session"
                                aria-label={`Manage session for ${src.name}`}
                                className="p-1.5 text-[#14532D] hover:bg-[#ECF2EE] rounded cursor-pointer"
                              >
                                <KeyRound className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : isExpiredSession ? (
                            <button
                              type="button"
                              onClick={() => onOpenImportCapture(src.id)}
                              title="Reconnect saved session once"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#92400E] bg-[#FEF7E8] hover:bg-[#FDECC8] border border-[#D97706]/30 rounded transition-colors cursor-pointer"
                            >
                              <KeyRound className="w-3 h-3" />
                              <span>Reconnect</span>
                            </button>
                          ) : src.accessMode === 'login-required' ? (
                            <button
                              type="button"
                              onClick={() => onOpenImportCapture(src.id)}
                              title="Connect auto-sync or clip from your logged-in browser tab"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#14532D] bg-[#ECF2EE] hover:bg-[#DFEAE3] rounded transition-colors cursor-pointer"
                            >
                              <Lock className="w-3 h-3" />
                              <span>Connect / Sync</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void onScanSource(src, true)}
                              disabled={isScanning}
                              title="Check website now"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#14532D] hover:bg-[#ECF2EE] rounded disabled:opacity-50 transition-colors cursor-pointer"
                            >
                              <RefreshCw className={`w-3 h-3 ${isScanning ? 'animate-spin' : ''}`} />
                              <span>Check</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void onTogglePause(src)}
                            title={src.status === 'paused' ? 'Resume monitoring' : 'Pause monitoring'}
                            aria-label={src.status === 'paused' ? 'Resume monitoring' : 'Pause monitoring'}
                            className="p-1.5 text-[#78716C] hover:text-[#1C1917] hover:bg-[#E8E2D6] rounded cursor-pointer"
                          >
                            {src.status === 'paused' ? (
                              <Play className="w-3.5 h-3.5" />
                            ) : (
                              <Pause className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditSource(src)}
                            title="Edit website"
                            aria-label={`Edit ${src.name}`}
                            className="p-1.5 text-[#78716C] hover:text-[#1C1917] hover:bg-[#E8E2D6] rounded cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPendingDelete(src);
                              setRemoveEventsChecked(true);
                            }}
                            title="Remove website"
                            aria-label={`Remove ${src.name}`}
                            className="p-1.5 text-[#78716C] hover:text-[#991B1B] hover:bg-[#FBEFEF] rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-[#F1EDE5]/40">
                        <td colSpan={6} className="px-10 py-4 space-y-3">
                          {isConnectedSession && (
                            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E3DDD1]">
                              <div className="text-xs text-[#57534E]">
                                <span className="font-medium text-[#14532D]">Persistent encrypted session active</span>
                                {src.sessionHint ? ` · ${src.sessionHint}` : ''}
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => onOpenImportCapture(src.id)}
                                  className="text-xs font-medium text-[#14532D] hover:underline cursor-pointer"
                                >
                                  Update session
                                </button>
                                <span className="text-[#CFC7B7]">·</span>
                                <button
                                  type="button"
                                  onClick={() => void handleDisconnect(src)}
                                  disabled={isDisconnecting}
                                  className="inline-flex items-center gap-1 text-xs font-medium text-[#991B1B] hover:underline disabled:opacity-60 cursor-pointer"
                                >
                                  <Unlink className="w-3 h-3" />
                                  <span>{isDisconnecting ? 'Disconnecting…' : 'Disconnect session'}</span>
                                </button>
                              </div>
                            </div>
                          )}

                          {src.notes && (
                            <p className="text-xs text-[#57534E]">Note: {src.notes}</p>
                          )}

                          <div>
                            <p className="text-xs font-medium text-[#78716C] mb-2">
                              Recent check history
                            </p>
                            {logs.length === 0 ? (
                              <p className="text-xs text-[#78716C]">No checks recorded yet.</p>
                            ) : (
                              <ul className="divide-y divide-[#E3DDD1] text-xs">
                                {logs.map((log) => (
                                  <li
                                    key={log.id}
                                    className="py-1.5 flex flex-wrap items-center justify-between gap-3"
                                  >
                                    <span className="font-mono text-[#78716C] tabular-nums">
                                      {formatShortDateTime(log.createdAt)}
                                    </span>
                                    <span
                                      className={`flex-1 ${
                                        log.outcome === 'error'
                                          ? 'text-[#991B1B]'
                                          : log.outcome === 'updated'
                                            ? 'text-[#14532D] font-medium'
                                            : 'text-[#57534E]'
                                      }`}
                                    >
                                      {log.message}
                                    </span>
                                    <span className="font-mono text-[11px] text-[#78716C]">
                                      {log.method}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Delete confirmation modal */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-source-title"
        >
          <div
            className="fixed inset-0 bg-[#1C1917]/30 backdrop-blur-[1px]"
            onClick={() => !deleting && setPendingDelete(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md bg-white border border-[#E3DDD1] rounded-md p-6">
            <h2 id="delete-source-title" className="font-serif text-xl font-medium text-[#1C1917]">
              Remove {pendingDelete.name}?
            </h2>
            <p className="mt-2 text-sm text-[#57534E] leading-relaxed">
              Almanac will stop checking <span className="font-mono text-xs">{pendingDelete.domain}</span> for new events{pendingDelete.encryptedSession ? ' and delete its saved encrypted session' : ''}.
            </p>
            <label className="mt-4 flex items-start gap-2.5 text-sm text-[#1C1917] cursor-pointer">
              <input
                type="checkbox"
                checked={removeEventsChecked}
                onChange={(e) => setRemoveEventsChecked(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#991B1B]"
              />
              <span>Also delete events previously collected from this website</span>
            </label>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                disabled={deleting}
                className="px-4 py-2 text-sm text-[#57534E] hover:text-[#1C1917] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                disabled={deleting}
                className="px-4 py-2 text-sm font-medium bg-[#991B1B] text-white rounded-md hover:bg-[#7F1D1D] disabled:opacity-60 cursor-pointer"
              >
                {deleting ? 'Removing…' : 'Remove website'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
