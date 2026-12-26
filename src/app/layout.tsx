import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import Header from '@/components/navigation/Header';
import Footer from '@/components/navigation/Footer';
import ParticleShell from '@/components/ui/ParticleShell';
import AppCityProvider from '@/components/city/AppCityProvider';
import { THEME_INIT_SCRIPT } from '@/lib/theme';

/* Healthrytix brand typography, self-hosted from src/app/fonts.
 *
 * These are `next/font/local` rather than `next/font/google` on purpose.
 * The Google loader downloads from fonts.googleapis.com during `next build`,
 * so the build needs network access to Google and fails outright in CI when
 * it is unavailable. Committing the files makes the build deterministic and
 * offline-capable, satisfies the brand sheet's own instruction to self-host
 * in production, and keeps the pilot's privacy baseline of no non-essential
 * third-party calls — for the visitor's browser and for the build.
 *
 * Both are variable fonts, so one file per family covers every brand weight
 * (Inter 400-700, Manrope 500-800). See src/app/fonts/README.md. */
const inter = localFont({
  src: './fonts/Inter-latin-variable.woff2',
  weight: '100 900',
  style: 'normal',
  variable: '--font-inter',
  display: 'swap',
  fallback: ['ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
});

const manrope = localFont({
  src: './fonts/Manrope-latin-variable.woff2',
  weight: '200 800',
  style: 'normal',
  variable: '--font-manrope',
  display: 'swap',
  fallback: ['ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
});

export const metadata: Metadata = {
  title: "PriSEHAT-Pulse | Mumbai Civic Cleanliness & Public Accountability Platform",
  description: "Make Mumbai's civic cleanliness problems visible, trackable, and accountable. Fast public reporting mapped to 24 BMC Wards and 36 Assembly Constituencies.",
  keywords: ["PriSEHAT-Pulse", "Mumbai", "BMC", "Civic Reporting", "Solid Waste Management", "Cleanliness", "Public Accountability", "Wards"],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    /* suppressHydrationWarning: the inline script below sets the `dark`
       class on <html> before React hydrates, so the server and client
       markup differ by design on this one element. */
    <html
      lang="en"
      className={`${inter.variable} ${manrope.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Runs before first paint so a dark-theme visitor never sees a
            white flash. Must stay inline — waiting for the bundle is a
            flash. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      {/* position:relative makes body a stacking context so z-index works correctly */}
      <body className="bg-surface-page text-ink min-h-screen flex flex-col font-body antialiased relative overflow-x-hidden w-full max-w-full">
        {/* Layer 1 — decorative Neelam/Jade brand atmosphere (fixed, pointer-events:none, z-0) */}
        <ParticleShell />

        {/* Layer 2 — app-wide city selection. Mounted above the nav and the page
            content so the dashboard and the Green Density explorer share one
            selected city and stay in sync. */}
        <AppCityProvider>
          {/* Layer 3 — nav (z-50 set inside Header) */}
          <Header />

          {/* Layer 4 — page content */}
          <main className="flex-1 relative z-10 bg-transparent w-full max-w-full overflow-x-hidden">
            {children}
          </main>

          <Footer />
        </AppCityProvider>
      </body>
    </html>
  );
}
