'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { PlusCircle, MapPin, Info, Menu, X, Shield, Trees, HelpCircle, Flame, ClipboardList, Wind, Camera } from 'lucide-react';
import { APP_BASE_PATH } from '@/lib/base-path';
import { useCitySelection } from '@/components/green/CitySelection';
import ThemeToggle from '@/components/theme/ThemeToggle';
import { DEFAULT_CITY } from '@/lib/green/config';

export default function Header() {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Green Density is the only page that surfaces the Add Photo Evidence action
  // in the navbar instead of the Report Issue button. Match the canonical route
  // the same way GreenSidebar does, so the app works with and without basePath.
  const onGreenPage = pathname === '/green' || pathname === `${APP_BASE_PATH}/green`;

  // The selected city is app-wide state. Navigation links carry it so the
  // address bar always reflects the city you are looking at.
  const { cityId } = useCitySelection();
  const withCity = (href: string) =>
    cityId === DEFAULT_CITY.id ? href : `${href}${href.includes('?') ? '&' : '?'}city=${cityId}`;

  // Navigation Items
  const navItems = [
    { href: '/map', label: 'Map', icon: MapPin },
    { href: '/air-quality', label: '💨 Air Quality', icon: Wind },
    { href: '/heat-stress', label: '🌡️ WBGT Heat Map', icon: Flame },
    { href: '/green', label: '🌿 Green Density', icon: Trees },
    { href: '/reports', label: 'Reports', icon: ClipboardList },
    { href: '/about', label: 'About', icon: Info },
    { href: '/how-it-works', label: 'How It Works', icon: HelpCircle },
  ];

  const isActive = (path: string) => pathname === path;

  return (
    <header className="sticky top-0 z-50 bg-surface-card/95 backdrop-blur-md border-b border-hairline text-ink shadow-card">
      <div className="max-w-[1536px] w-full mx-auto px-3 sm:px-5 lg:px-6">
        <div className="flex items-center justify-between h-14 sm:h-16 gap-2">
          {/* Brand Logo — PriSEHAT Pulse */}
          <Link href="/" className="flex items-center gap-2 sm:gap-2.5 group min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-neelam-deep dark:bg-neelam-800 flex items-center justify-center text-white shadow-card transition group-hover:scale-105 flex-shrink-0 relative overflow-hidden">
              <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 12h3.5l2.5-6 4 12 2.5-6h4.5" />
                <circle cx="17.5" cy="8.5" r="2" fill="#D97706" stroke="none" />
              </svg>
            </div>
            <div className="flex flex-col min-w-0">
              <span className="leading-none text-base sm:text-lg font-extrabold font-heading tracking-tight text-ink whitespace-nowrap">
                PriSEHAT <span className="text-accent">Pulse</span>
              </span>
              <span className="hidden sm:inline-block text-[9px] text-ink-muted font-bold tracking-widest uppercase truncate">
                CIVIC &amp; ENVIRONMENTAL INTELLIGENCE
              </span>
            </div>
          </Link>

          {/* Clean Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-1.5 2xl:gap-2 flex-shrink-0">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={withCity(item.href)}
                className={`px-3 2xl:px-4 py-2 rounded-full text-sm font-bold transition flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 ${
                  isActive(item.href)
                    ? 'bg-surface-info text-accent border border-accent/25'
                    : 'text-ink-secondary hover:text-ink hover:bg-surface-info'
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          {/* Primary Action CTA Based on Active Page */}
          {onGreenPage ? (
            /* Green Density: Add Photo Evidence (emerald) */
            <div className="hidden md:flex items-center gap-3 flex-shrink-0">
              <ThemeToggle />
              <button
                type="button"
                className="bg-jade hover:bg-[#19624A] text-white font-bold text-sm px-4 2xl:px-5 py-2.5 rounded-full shadow-card shadow-jade/25 flex items-center gap-2 transition active:scale-95 whitespace-nowrap"
                onClick={() => window.dispatchEvent(new CustomEvent('open-photo-evidence-modal', { detail: { mode: 'upload' } }))}
                aria-label="Add photo evidence"
              >
                <Camera className="w-4 h-4 flex-shrink-0" />
                Add Photo Evidence
              </button>
            </div>
          ) : (
            /* All other pages: Report Issue (red) */
            <div className="hidden md:flex items-center gap-3 flex-shrink-0">
              <ThemeToggle />
              <Link
                href="/report"
                className="bg-amber-brand hover:bg-amber-hover text-amber-on font-extrabold text-sm px-4 2xl:px-6 py-2.5 rounded-full shadow-card shadow-amber-brand/25 flex items-center gap-2 transition active:scale-95 whitespace-nowrap"
              >
                <PlusCircle className="w-4 h-4 flex-shrink-0" />
                REPORT ISSUE
              </Link>
            </div>
          )}

          {/* Mobile Toggle */}
          <div className="flex md:hidden items-center gap-1.5 sm:gap-2 flex-shrink-0">
            <ThemeToggle className="!w-8 !h-8" />
            {onGreenPage ? (
              <button
                type="button"
                className="bg-jade hover:bg-[#19624A] active:scale-95 text-white font-bold text-xs px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-full flex items-center gap-1 shadow-sm transition whitespace-nowrap"
                onClick={() => window.dispatchEvent(new CustomEvent('open-photo-evidence-modal', { detail: { mode: 'upload' } }))}
                aria-label="Add photo evidence"
              >
                <Camera className="w-3.5 h-3.5 flex-shrink-0" />
                <span>PHOTO</span>
              </button>
            ) : (
              <Link
                href="/report"
                className="bg-amber-brand hover:bg-amber-hover active:scale-95 text-amber-on font-bold text-xs px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-full flex items-center gap-1 shadow-sm transition"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>REPORT</span>
              </Link>
            )}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-1.5 sm:p-2 rounded-lg text-ink-secondary hover:text-ink hover:bg-surface-info focus:outline-none min-w-[36px] min-h-[36px] flex items-center justify-center"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5 sm:w-6 sm:h-6" /> : <Menu className="w-5 h-5 sm:w-6 sm:h-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="md:hidden border-b border-hairline bg-surface-card px-4 pt-3 pb-6 space-y-2 shadow-dropdown animate-fadeIn">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={withCity(item.href)}
              onClick={() => setMobileMenuOpen(false)}
              className={`block px-4 py-3 rounded-xl text-base font-bold ${
                isActive(item.href)
                  ? 'bg-surface-info text-accent border border-accent/25'
                  : 'text-ink hover:bg-surface-info'
              }`}
            >
              {item.label}
            </Link>
          ))}
          <div className="pt-3 border-t border-hairline space-y-2">
            <Link
              href="/report"
              onClick={() => setMobileMenuOpen(false)}
              className="w-full bg-amber-brand text-amber-on font-extrabold text-center py-3.5 rounded-full text-sm block shadow-card"
            >
              + REPORT A NEW CIVIC ISSUE
            </Link>
            <div className="grid grid-cols-3 gap-2 text-center text-xs pt-1 font-semibold text-ink-secondary">
              <Link href="/wards" onClick={() => setMobileMenuOpen(false)} className="py-2 bg-surface-info rounded-lg">Wards</Link>
              <Link href="/accountability" onClick={() => setMobileMenuOpen(false)} className="py-2 bg-surface-info rounded-lg">Accountability</Link>
              <Link href="/admin" onClick={() => setMobileMenuOpen(false)} className="py-2 bg-surface-info rounded-lg">Authority Login</Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
