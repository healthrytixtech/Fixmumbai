import React from 'react';
import Link from 'next/link';
import { User, Shield } from 'lucide-react';

export default function ProfilePage() {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="bg-surface-card p-6 rounded-2xl border border-hairline space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-jade-500/10 border border-jade-500/20 text-jade-400 font-bold flex items-center justify-center text-xl">
            R
          </div>
          <div>
            <h1 className="text-xl font-bold text-ink">Rohan Sharma</h1>
            <div className="text-xs text-ink-muted font-mono">citizen.mumbai@gmail.com</div>
          </div>
        </div>

        <div className="p-4 bg-surface-subtle rounded-xl border border-hairline space-y-2 text-xs">
          <div className="font-semibold text-ink-secondary">Privacy Preference</div>
          <p className="text-ink-muted">Your email is kept strictly private on all public civic reports.</p>
        </div>

        <div className="flex gap-3">
          <Link href="/my-reports" className="bg-jade-500 text-slate-950 font-bold text-xs px-4 py-2 rounded-lg">
            View My Submitted Reports
          </Link>
          <Link href="/notifications" className="bg-surface-subtle text-ink-secondary font-semibold text-xs px-4 py-2 rounded-lg border border-hairline">
            Notification History
          </Link>
        </div>
      </div>
    </div>
  );
}
