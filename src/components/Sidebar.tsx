import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bookmark,
  CheckCircle2,
  Eye,
  Globe,
  Inbox,
  Layers,
  LogOut,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { safeHref } from '../lib/validation';
import type { AppView, UserProfile } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  counts: {
    unseen: number;
    seen: number;
    all: number;
    saved: number;
    applied: number;
    sources: number;
  };
  profile: UserProfile | null;
  user?: User | null;
  onSignOut: () => Promise<void>;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeView,
  onSelectView,
  counts,
  profile,
  user,
  onSignOut,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [avatarFailed, setAvatarFailed] = useState(false);

  const opportunityItems: Array<{
    id: AppView;
    label: string;
    count: number;
    icon: typeof Inbox;
  }> = [
    { id: 'unseen', label: 'Unseen', count: counts.unseen, icon: Inbox },
    { id: 'archive', label: 'Seen', count: counts.seen, icon: Eye },
    { id: 'all', label: 'All events', count: counts.all, icon: Layers },
    { id: 'saved', label: 'Saved', count: counts.saved, icon: Bookmark },
    { id: 'applied', label: 'Applied', count: counts.applied, icon: CheckCircle2 },
  ];

  const manageItems: Array<{
    id: AppView;
    label: string;
    count?: number;
    icon: typeof Globe;
  }> = [
    { id: 'sources', label: 'Websites', count: counts.sources, icon: Globe },
    { id: 'preferences', label: 'Preferences', icon: SlidersHorizontal },
  ];

  const handleNavClick = (view: AppView) => {
    onSelectView(view);
    onCloseMobile();
  };

  const accountName =
    profile?.displayName ||
    user?.displayName ||
    profile?.email?.split('@')[0] ||
    user?.email?.split('@')[0] ||
    'Account';
  const accountEmail = profile?.email || user?.email || '';
  const avatarUrl = safeHref(profile?.photoUrl || user?.photoURL || '');

  useEffect(() => {
    setAvatarFailed(false);
  }, [avatarUrl]);

  const initials = (accountName || accountEmail || 'A')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join('');

  const content = (
    <div className="flex flex-col h-full bg-[#F1EDE5] border-r border-[#E3DDD1] text-[#1C1917]">
      {/* Brand header */}
      <div className="h-[60px] px-5 flex items-center justify-between border-b border-[#E3DDD1] shrink-0">
        <button
          type="button"
          onClick={() => handleNavClick('unseen')}
          className="font-serif text-[21px] font-semibold tracking-tight text-[#1C1917] whitespace-nowrap cursor-pointer"
        >
          Almanac
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 text-[#57534E] hover:text-[#1C1917] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Clean two-group navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
        <div>
          <p className="px-3 mb-2 text-xs font-medium text-[#78716C]">Opportunities</p>
          <nav aria-label="Opportunity views" className="space-y-1">
            {opportunityItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full flex items-center justify-between px-3 py-2 text-sm rounded-md transition-colors duration-150 cursor-pointer ${
                    isActive
                      ? 'bg-white text-[#1C1917] font-semibold shadow-[0_1px_0_rgba(28,25,23,0.06)]'
                      : 'text-[#57534E] hover:text-[#1C1917] hover:bg-[#E8E2D6]/60 font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-[#14532D]' : 'text-[#78716C]'
                      }`}
                    />
                    <span className="truncate whitespace-nowrap">{item.label}</span>
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums ml-2 shrink-0 ${
                      item.id === 'unseen' && item.count > 0
                        ? 'text-[#14532D] font-semibold'
                        : isActive
                          ? 'text-[#1C1917]'
                          : 'text-[#78716C]'
                    }`}
                  >
                    {item.count}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-5 border-t border-[#E3DDD1]">
          <p className="px-3 mb-2 text-xs font-medium text-[#78716C]">Manage</p>
          <nav aria-label="Workspace settings" className="space-y-1">
            {manageItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full flex items-center justify-between px-3 py-2 text-sm rounded-md transition-colors duration-150 cursor-pointer ${
                    isActive
                      ? 'bg-white text-[#1C1917] font-semibold shadow-[0_1px_0_rgba(28,25,23,0.06)]'
                      : 'text-[#57534E] hover:text-[#1C1917] hover:bg-[#E8E2D6]/60 font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-[#14532D]' : 'text-[#78716C]'
                      }`}
                    />
                    <span className="truncate whitespace-nowrap">{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && (
                    <span className="font-mono text-xs tabular-nums text-[#78716C] ml-2 shrink-0">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Reader account & install footer */}
      <div className="p-3 border-t border-[#E3DDD1] shrink-0 space-y-2">
        <PWAInstallButton variant="sidebar" />
        <div className="flex items-center justify-between gap-2 px-2 py-1.5">
          <div className="flex items-center gap-2.5 min-w-0">
            {avatarUrl && !avatarFailed ? (
              <img
                src={avatarUrl}
                alt={accountName}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-7 h-7 rounded-full object-cover border border-[#CFC7B7] shrink-0"
              />
            ) : (
              <div className="w-7 h-7 rounded-full bg-[#14532D] text-white text-[11px] font-medium flex items-center justify-center shrink-0">
                {initials}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#1C1917] truncate">
                {accountName}
              </p>
              <p className="text-[11px] text-[#78716C] truncate">{accountEmail}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onSignOut()}
            title="Sign out"
            aria-label="Sign out"
            className="p-1.5 text-[#78716C] hover:text-[#1C1917] hover:bg-[#E8E2D6] rounded-md transition-colors shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sticky sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 sticky top-0 h-screen">
        {content}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#1C1917]/30 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[264px] max-w-[85vw] h-full">{content}</aside>
        </div>
      )}
    </>
  );
}
