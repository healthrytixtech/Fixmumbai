'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Sun, Moon, Monitor } from 'lucide-react';
import {
  applyTheme,
  readStoredTheme,
  storeTheme,
  resolveTheme,
  THEME_ORDER,
  THEME_LABELS,
  type Theme,
} from '@/lib/theme';

const ICONS: Record<Theme, typeof Sun> = {
  light: Sun,
  dark: Moon,
  system: Monitor,
};

export default function ThemeToggle({ className = '' }: { className?: string }) {
  const [theme, setTheme] = useState<Theme>('system');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setTheme(readStoredTheme());
    setMounted(true);
  }, []);

  // While following the system, track OS changes live.
  useEffect(() => {
    if (theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('system');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [theme]);

  const cycle = useCallback(() => {
    const next = THEME_ORDER[(THEME_ORDER.indexOf(theme) + 1) % THEME_ORDER.length];
    setTheme(next);
    storeTheme(next);
    applyTheme(next);
  }, [theme]);

  // The server cannot know the visitor's theme, so render a stable
  // placeholder until mounted. Same box, so the header never shifts.
  if (!mounted) {
    return (
      <div
        className={`w-9 h-9 rounded-full border border-hairline ${className}`}
        aria-hidden="true"
      />
    );
  }

  const Icon = ICONS[theme];
  const effective = resolveTheme(theme);
  const label =
    theme === 'system'
      ? `Theme: matching system (${effective}). Switch to light.`
      : `Theme: ${THEME_LABELS[theme].toLowerCase()}. Switch to ${THEME_LABELS[
          THEME_ORDER[(THEME_ORDER.indexOf(theme) + 1) % THEME_ORDER.length]
        ].toLowerCase()}.`;

  return (
    <button
      type="button"
      onClick={cycle}
      aria-label={label}
      title={THEME_LABELS[theme]}
      className={`w-9 h-9 rounded-full border border-hairline text-ink-secondary
        hover:text-accent hover:border-hairline-strong hover:bg-surface-info
        flex items-center justify-center transition flex-shrink-0 ${className}`}
    >
      <Icon className="w-4 h-4" aria-hidden="true" />
    </button>
  );
}
