import type { Metadata } from 'next';
import { Inter, Manrope } from 'next/font/google';
import './globals.css';
import Header from '@/components/navigation/Header';
import Footer from '@/components/navigation/Footer';
import ParticleShell from '@/components/ui/ParticleShell';
import AppCityProvider from '@/components/city/AppCityProvider';
import { THEME_INIT_SCRIPT } from '@/lib/theme';

/* Healthrytix brand typography. next/font downloads these at build time
 * and serves them from our own origin, so there is no runtime request to
 * fonts.googleapis.com and no third-party font cookie — which is what the
 * brand sheet asks for in production and what the pilot's privacy
 * baseline (no non-essential third-party calls) requires. */
const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
});

const manrope = Manrope({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-manrope',
  display: 'swap',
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
