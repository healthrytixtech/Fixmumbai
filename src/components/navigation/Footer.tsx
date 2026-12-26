'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ExternalLink, ShieldCheck, Database, Info, Wind, Leaf } from 'lucide-react';

export default function Footer() {
  const pathname = usePathname();

  // Hide platform footer on full-height GIS explorer routes
  if (pathname?.includes('/green')) {
    return null;
  }

  return (
    <footer className="bg-surface-card/85 backdrop-blur-md text-ink-secondary border-t border-hairline text-sm py-12">
      <div className="max-w-[1536px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-8">
          {/* Brand Column */}
          <div className="space-y-4 md:col-span-1">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-neelam-deep dark:bg-neelam-800 flex items-center justify-center text-white shadow-card flex-shrink-0 relative overflow-hidden">
                <svg className="w-4.5 h-4.5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 12h3.5l2.5-6 4 12 2.5-6h4.5" />
                  <circle cx="17.5" cy="8.5" r="2" fill="#D97706" stroke="none" />
                </svg>
              </div>
              <span className="text-lg font-extrabold font-heading tracking-tight text-ink">
                PriSEHAT <span className="text-accent">Pulse</span>
              </span>
            </Link>
            <p className="text-xs text-ink-muted leading-relaxed">
              Making Mumbai&apos;s civic cleanliness problems visible, trackable, and accountable across 24 BMC Wards and 36 Assembly Constituencies.
            </p>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-positive border border-signal-green/25 text-[11px] text-signal-green font-bold">
              <ShieldCheck className="w-3.5 h-3.5 text-signal-green" />
              Independent Civic Infrastructure
            </div>
          </div>

          {/* Quick Links */}
          <div>
            <h4 className="text-ink font-heading font-extrabold text-xs tracking-wider uppercase mb-3">
              Platform Navigation
            </h4>
            <ul className="space-y-2 text-xs">
              <li><Link href="/" className="hover:text-accent transition">Home</Link></li>
              <li><Link href="/map" className="hover:text-accent transition">Interactive Mumbai Map</Link></li>
              <li><Link href="/report" className="hover:text-amber-hover transition font-bold text-amber-brand">Report Garbage Issue</Link></li>
              <li><Link href="/hotspots" className="hover:text-accent transition">Hotspot Intelligence</Link></li>
              <li><Link href="/wards" className="hover:text-accent transition">24 BMC Ward Directory</Link></li>
              <li><Link href="/representatives" className="hover:text-accent transition">Elected Representatives (2024)</Link></li>
              <li><Link href="/accountability" className="hover:text-accent transition">Public Accountability Dashboard</Link></li>
              <li>
                <Link href="/air-quality" className="inline-flex items-center gap-1 hover:text-accent transition text-signal-air font-semibold">
                  <Wind className="w-3 h-3" /> Air Quality & Health Checklist
                </Link>
              </li>
            </ul>
          </div>

          {/* Official Government Data Sources */}
          <div>
            <h4 className="text-ink font-heading font-extrabold text-xs tracking-wider uppercase mb-3">
              Official Data Registry
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <a href="https://portal.mcgm.gov.in/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-accent transition">
                  BMC Official Portal <ExternalLink className="w-3 h-3 text-ink-muted" />
                </a>
              </li>
              <li>
                <a href="https://portal.mcgm.gov.in/irj/portal/anonymous/BMC-on-Map-Wards-Offices" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-accent transition">
                  BMC Ward Offices Directory <ExternalLink className="w-3 h-3 text-ink-muted" />
                </a>
              </li>
              <li>
                <a href="https://ceoelection.maharashtra.gov.in/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-accent transition">
                  CEO Maharashtra Elections <ExternalLink className="w-3 h-3 text-ink-muted" />
                </a>
              </li>
              <li>
                <a href="https://results.eci.gov.in/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-accent transition">
                  Election Commission of India <ExternalLink className="w-3 h-3 text-ink-muted" />
                </a>
              </li>
              <li>
                <Link href="/data-sources" className="inline-flex items-center gap-1 text-signal-green hover:underline font-bold">
                  <Database className="w-3 h-3" /> Data Source Verification Log
                </Link>
              </li>
            </ul>
          </div>

          {/* Governance & Disclaimer */}
          <div>
            <h4 className="text-ink font-heading font-extrabold text-xs tracking-wider uppercase mb-3">
              Data Governance
            </h4>
            <div className="bg-surface-editorial p-4 rounded-card border border-hairline space-y-2 text-xs shadow-card">
              <div className="flex items-start gap-2 text-signal-heat font-bold">
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-signal-heat" />
                <span>Politically Neutral Infrastructure</span>
              </div>
              <p className="text-[11px] text-ink-secondary leading-relaxed">
                Assembly representative records are displayed strictly as factual geographic election data. Representatives are not credited or blamed for municipal BMC solid waste management operations.
              </p>
            </div>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="pt-6 border-t border-hairline flex flex-col sm:flex-row items-center justify-between text-xs text-ink-muted gap-4">
          <div>
            &copy; {new Date().getFullYear()} PriSEHAT-Pulse Civic Platform. Built for civic cleanliness in Mumbai.
          </div>
          <div className="flex items-center gap-4 text-xs font-semibold">
            <Link href="/how-it-works" className="hover:text-accent">How It Works</Link>
            <Link href="/about" className="hover:text-accent">About</Link>
            <Link href="/admin" className="hover:text-accent">Authority Login</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
