import { Component, type ErrorInfo, type ReactNode } from 'react';
import { extractFriendlyErrorMessage } from '../lib/firebase';

const CHUNK_RELOAD_GUARD_KEY = 'almanac_auto_reload_ts';
const RELOAD_COOLDOWN_MS = 60_000;

export function isChunkLoadError(error: unknown): boolean {
  const msg = error instanceof Error ? `${error.name}: ${error.message}` : String(error ?? '');
  return (
    /ChunkLoadError/i.test(msg) ||
    /Loading chunk [\d\w-]+ failed/i.test(msg) ||
    /Failed to fetch dynamically imported module/i.test(msg) ||
    /Importing a module script failed/i.test(msg) ||
    /Unable to preload CSS/i.test(msg)
  );
}

export function triggerGuardedAutoReload(): boolean {
  try {
    const lastTs = Number(window.sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY) || '0');
    const now = Date.now();
    if (Number.isFinite(lastTs) && now - lastTs < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, String(now));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
  autoRetryCount: number;
  resetKey: number;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
    autoRetryCount: 0,
    resetKey: 0,
  };

  private retryTimer: number | null = null;

  static getDerivedStateFromError(error: Error): Partial<State> {
    return {
      hasError: true,
      message: extractFriendlyErrorMessage(error),
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Almanac boundary caught error:', error, info.componentStack);

    // 1. Stale JS/CSS chunk after an app update -> reload once automatically without prompting
    if (isChunkLoadError(error) && triggerGuardedAutoReload()) {
      return;
    }

    // 2. Transient render glitch -> attempt one silent in-place recovery before showing fallback UI
    if (this.state.autoRetryCount < 1) {
      this.retryTimer = window.setTimeout(() => {
        this.setState((prev) => ({
          hasError: false,
          message: '',
          autoRetryCount: prev.autoRetryCount + 1,
          resetKey: prev.resetKey + 1,
        }));
      }, 150);
    }
  }

  componentWillUnmount(): void {
    if (this.retryTimer !== null) {
      window.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  handleTryAgain = (): void => {
    this.setState((prev) => ({
      hasError: false,
      message: '',
      resetKey: prev.resetKey + 1,
    }));
  };

  handleReload = (): void => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      if (this.state.autoRetryCount < 1) {
        return (
          <div className="min-h-screen bg-[#F8F6F1] text-[#1C1917] flex items-center justify-center p-6">
            <div className="text-center">
              <p className="font-serif text-2xl font-medium text-[#1C1917]">Almanac</p>
              <p className="mt-2 text-xs font-mono text-[#78716C]">Restoring your view…</p>
            </div>
          </div>
        );
      }

      return (
        <div className="min-h-screen bg-[#F8F6F1] text-[#1C1917] flex items-center justify-center p-6">
          <div className="max-w-lg w-full border border-[#E3DDD1] bg-white rounded-md p-8">
            <p className="text-xs font-mono text-[#78716C] mb-3">Almanac</p>
            <h1 className="font-serif text-2xl font-medium text-[#1C1917] mb-3">
              Something interrupted your dispatch
            </h1>
            <p className="text-sm text-[#57534E] leading-relaxed mb-6 break-words">
              {this.state.message}
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={this.handleTryAgain}
                className="px-4 py-2 text-sm font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] transition-colors whitespace-nowrap cursor-pointer"
              >
                Try again
              </button>
              <button
                type="button"
                onClick={this.handleReload}
                className="px-4 py-2 text-sm font-medium text-[#1C1917] border border-[#CFC7B7] bg-white hover:border-[#14532D] rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                Reload page
              </button>
            </div>
          </div>
        </div>
      );
    }

    return <div key={this.state.resetKey}>{this.props.children}</div>;
  }
}
