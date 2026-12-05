import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 sm:right-auto sm:max-w-md z-50 flex items-center gap-2.5 px-3.5 py-2.5 bg-[#FBF4E8] border border-[#92400E]/35 text-[#78350F] rounded-md shadow-md text-xs"
    >
      <WifiOff className="w-4 h-4 shrink-0 text-[#92400E]" />
      <span className="leading-snug">
        You&apos;re offline — showing cached events. Changes will sync automatically when you
        reconnect.
      </span>
    </div>
  );
}
