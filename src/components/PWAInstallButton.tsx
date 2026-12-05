import { Check, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'preferences';
}

export function PWAInstallButton({ variant = 'sidebar' }: PWAInstallButtonProps) {
  const {
    isInstalled,
    canInstallNative,
    isIOS,
    canPrompt,
    showIOSGuide,
    setShowIOSGuide,
    promptInstall,
  } = usePWAInstall();

  if (variant === 'sidebar') {
    if (!canPrompt) return null;

    return (
      <>
        <button
          type="button"
          onClick={() => void promptInstall()}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#14532D] bg-[#ECF2EE] hover:bg-[#DFEAE3] border border-[#14532D]/30 rounded-md transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate whitespace-nowrap">Install Almanac app</span>
        </button>

        {showIOSGuide && <IOSInstallModal onClose={() => setShowIOSGuide(false)} />}
      </>
    );
  }

  return (
    <>
      <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 border border-[#E3DDD1] bg-white rounded-md">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-md bg-[#ECF2EE] text-[#14532D] flex items-center justify-center shrink-0">
            {isInstalled ? <Check className="w-4 h-4" /> : <Smartphone className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-[#1C1917]">
              {isInstalled
                ? 'Installed on this device'
                : 'Add Almanac to your phone, tablet, or desktop'}
            </p>
            <p className="mt-0.5 text-xs text-[#57534E] leading-relaxed">
              {isInstalled
                ? 'Your events and tracked websites stay synced across every device signed into this Google account.'
                : canInstallNative
                  ? 'Install Almanac for one-tap full-screen access and offline reading.'
                  : isIOS
                    ? 'In Safari, add Almanac to your Home Screen for full-screen mobile access.'
                    : 'Sign in with the same Google account on any phone, tablet, or computer—or use your browser menu to install Almanac as an app.'}
            </p>
          </div>
        </div>

        {canPrompt && (
          <button
            type="button"
            onClick={() => void promptInstall()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isIOS && !canInstallNative ? 'How to install' : 'Install app'}</span>
          </button>
        )}
      </div>

      {showIOSGuide && <IOSInstallModal onClose={() => setShowIOSGuide(false)} />}
    </>
  );
}

function IOSInstallModal({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-[#1C1917]/40 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ios-install-title"
    >
      <div className="w-full max-w-sm bg-[#F8F6F1] border border-[#E3DDD1] rounded-md shadow-xl p-6 text-[#1C1917]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono text-[#78716C]">iPhone &amp; iPad</p>
            <h3 id="ios-install-title" className="mt-1 font-serif text-xl font-medium">
              Add Almanac to Home Screen
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install instructions"
            className="p-1 text-[#78716C] hover:text-[#1C1917] rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ol className="mt-4 space-y-3 text-sm text-[#57534E]">
          <li className="flex items-start gap-2.5">
            <span className="font-mono text-xs text-[#14532D] font-semibold mt-0.5">1.</span>
            <span>
              Tap the <Share className="inline w-3.5 h-3.5 mx-0.5 text-[#1C1917]" />{' '}
              <strong className="text-[#1C1917] font-medium">Share</strong> button in Safari&apos;s
              toolbar.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <span className="font-mono text-xs text-[#14532D] font-semibold mt-0.5">2.</span>
            <span>
              Scroll down and tap{' '}
              <strong className="text-[#1C1917] font-medium">Add to Home Screen</strong>.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <span className="font-mono text-xs text-[#14532D] font-semibold mt-0.5">3.</span>
            <span>
              Tap <strong className="text-[#1C1917] font-medium">Add</strong> to launch Almanac in
              full screen anytime.
            </span>
          </li>
        </ol>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] transition-colors cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
