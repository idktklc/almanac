import { useState, type FormEvent } from 'react';
import { Plus, Star, X } from 'lucide-react';
import { SCROLL_DWELL_OPTIONS, STANDARD_CATEGORIES } from '../lib/constants';
import { LIMITS, sanitizeCategoryLabel } from '../lib/validation';
import type { ScrollDwellMs, UserProfile } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface PreferencesViewProps {
  profile: UserProfile;
  onUpdate: (
    patch: Partial<
      Pick<
        UserProfile,
        'autoMarkOnScroll' | 'scrollDwellMs' | 'autoSyncOnVisit' | 'pinnedCategories' | 'customCategories'
      >
    >,
  ) => Promise<void>;
}

export function PreferencesView({ profile, onUpdate }: PreferencesViewProps) {
  const [newCategory, setNewCategory] = useState('');
  const [catError, setCatError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const allCategories = Array.from(
    new Set([...STANDARD_CATEGORIES, ...profile.customCategories]),
  );

  const handleTogglePin = async (category: string) => {
    const isPinned = profile.pinnedCategories.includes(category);
    const next = isPinned
      ? profile.pinnedCategories.filter((c) => c !== category)
      : [...profile.pinnedCategories, category].slice(0, LIMITS.maxCategories);
    await onUpdate({ pinnedCategories: next });
  };

  const handleAddCustomCategory = async (e: FormEvent) => {
    e.preventDefault();
    setCatError(null);
    const clean = sanitizeCategoryLabel(newCategory);
    if (clean.length < 2) {
      setCatError('Enter at least 2 characters for a category name.');
      return;
    }
    if (profile.customCategories.length >= LIMITS.maxCategories) {
      setCatError(`You can define up to ${LIMITS.maxCategories} custom categories.`);
      return;
    }
    if (allCategories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      setCatError('That category already exists.');
      return;
    }
    setSaving(true);
    try {
      await onUpdate({
        customCategories: [...profile.customCategories, clean],
      });
      setNewCategory('');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveCustomCategory = async (category: string) => {
    await onUpdate({
      customCategories: profile.customCategories.filter((c) => c !== category),
      pinnedCategories: profile.pinnedCategories.filter((c) => c !== category),
    });
  };

  return (
    <div className="max-w-[760px] mx-auto px-5 sm:px-8 py-8 sm:py-10">
      <div className="pb-6 border-b border-[#E3DDD1]">
        <h1 className="font-serif text-[28px] sm:text-[34px] font-medium leading-[1.15] text-[#1C1917]">
          Preferences
        </h1>
        <p className="mt-2 text-sm text-[#57534E]">
          Tune how Almanac marks scrolled events as seen, checks websites, and organizes your interests.
        </p>
      </div>

      {/* Reading & scroll tracking */}
      <section className="py-7 border-b border-[#E3DDD1] space-y-5">
        <div className="flex items-start justify-between gap-6">
          <div>
            <h2 className="font-serif text-xl font-medium text-[#1C1917]">
              Auto-mark as seen on scroll
            </h2>
            <p className="mt-1 text-sm text-[#57534E] max-w-[54ch] leading-relaxed">
              Automatically record events as seen when you scroll past them so they do not reappear
              on your next visit. Items fade softly in place during your current reading pass.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={profile.autoMarkOnScroll}
            onClick={() => void onUpdate({ autoMarkOnScroll: !profile.autoMarkOnScroll })}
            className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
              profile.autoMarkOnScroll ? 'bg-[#14532D]' : 'bg-[#CFC7B7]'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transform transition-transform mt-0.5 ${
                profile.autoMarkOnScroll ? 'translate-x-5.5' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>

        <div className={profile.autoMarkOnScroll ? 'opacity-100' : 'opacity-50 pointer-events-none'}>
          <p className="text-xs font-medium text-[#78716C] mb-2.5">Scroll reading sensitivity</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {SCROLL_DWELL_OPTIONS.map((opt) => {
              const selected = profile.scrollDwellMs === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => void onUpdate({ scrollDwellMs: opt.value as ScrollDwellMs })}
                  className={`text-left p-3.5 border rounded-md transition-colors cursor-pointer ${
                    selected
                      ? 'border-[#14532D] bg-[#ECF2EE]/60'
                      : 'border-[#E3DDD1] bg-white hover:border-[#CFC7B7]'
                  }`}
                >
                  <p className="text-xs font-mono font-medium text-[#1C1917] tabular-nums">
                    {opt.label}
                  </p>
                  <p className="mt-1 text-xs text-[#57534E] leading-snug">{opt.description}</p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Automated sync */}
      <section className="py-7 border-b border-[#E3DDD1]">
        <div className="flex items-start justify-between gap-6">
          <div>
            <h2 className="font-serif text-xl font-medium text-[#1C1917]">
              Auto-scan websites on open &amp; sign-in
            </h2>
            <p className="mt-1 text-sm text-[#57534E] max-w-[54ch] leading-relaxed">
              Whenever you open or sign into Almanac, automatically check all active public and
              connected websites for new events right away (unchanged pages skip extra AI work).
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={profile.autoSyncOnVisit}
            onClick={() => void onUpdate({ autoSyncOnVisit: !profile.autoSyncOnVisit })}
            className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
              profile.autoSyncOnVisit ? 'bg-[#14532D]' : 'bg-[#CFC7B7]'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transform transition-transform mt-0.5 ${
                profile.autoSyncOnVisit ? 'translate-x-5.5' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>
      </section>

      {/* Cross-device app install */}
      <section className="py-7 border-b border-[#E3DDD1]">
        <h2 className="font-serif text-xl font-medium text-[#1C1917]">
          Access on any device
        </h2>
        <p className="mt-1 text-sm text-[#57534E] max-w-[58ch] leading-relaxed">
          Install Almanac as an app on your phone, tablet, or computer for offline reading and
          instant syncing across devices.
        </p>
        <PWAInstallButton variant="preferences" />
      </section>

      {/* Pinned interest shortcut */}
      <section className="py-7 border-b border-[#E3DDD1]">
        <h2 className="font-serif text-xl font-medium text-[#1C1917]">
          Pinned interests shortcut
        </h2>
        <p className="mt-1 text-sm text-[#57534E] max-w-[58ch] leading-relaxed">
          All events stay visible under <span className="font-medium text-[#1C1917]">All categories</span> by
          default. Star categories below to unlock a one-click <span className="font-medium text-[#1C1917]">My interests</span> filter in the category bar.
        </p>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2">
          {allCategories.map((cat) => {
            const pinned = profile.pinnedCategories.includes(cat);
            return (
              <button
                key={cat}
                type="button"
                onClick={() => void handleTogglePin(cat)}
                aria-pressed={pinned}
                className={`flex items-center justify-between px-3.5 py-2.5 text-sm border rounded-md transition-colors cursor-pointer ${
                  pinned
                    ? 'border-[#14532D] bg-[#ECF2EE] text-[#14532D] font-medium'
                    : 'border-[#E3DDD1] bg-white text-[#57534E] hover:text-[#1C1917] hover:border-[#CFC7B7]'
                }`}
              >
                <span className="truncate">{cat}</span>
                <Star className={`w-3.5 h-3.5 shrink-0 ${pinned ? 'fill-[#14532D] text-[#14532D]' : 'text-[#CFC7B7]'}`} />
              </button>
            );
          })}
        </div>
      </section>

      {/* Custom AI categories */}
      <section className="py-7">
        <h2 className="font-serif text-xl font-medium text-[#1C1917]">
          Custom categories
        </h2>
        <p className="mt-1 text-sm text-[#57534E] max-w-[58ch] leading-relaxed">
          Define your own interest labels (for example, Climate Tech, Robotics, or Indie Film).
          The AI classifier uses them whenever scanning your websites.
        </p>

        <form onSubmit={(e) => void handleAddCustomCategory(e)} className="mt-4 flex gap-2 max-w-md">
          <input
            type="text"
            maxLength={LIMITS.category}
            value={newCategory}
            onChange={(e) => {
              setNewCategory(e.target.value);
              if (catError) setCatError(null);
            }}
            placeholder="e.g. Climate Tech"
            className="flex-1 px-3.5 py-2 text-sm text-[#1C1917] bg-white border border-[#E3DDD1] rounded-md placeholder:text-[#78716C] focus:border-[#14532D]"
          />
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-[#14532D] text-white rounded-md hover:bg-[#0F3F22] disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add</span>
          </button>
        </form>
        {catError && <p className="mt-2 text-xs text-[#991B1B]">{catError}</p>}

        {profile.customCategories.length > 0 && (
          <ul className="mt-4 divide-y divide-[#E3DDD1] border-t border-b border-[#E3DDD1] max-w-md">
            {profile.customCategories.map((cat) => (
              <li key={cat} className="py-2.5 flex items-center justify-between text-sm text-[#1C1917]">
                <span>{cat}</span>
                <button
                  type="button"
                  onClick={() => void handleRemoveCustomCategory(cat)}
                  aria-label={`Remove custom category ${cat}`}
                  className="p-1 text-[#78716C] hover:text-[#991B1B] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
