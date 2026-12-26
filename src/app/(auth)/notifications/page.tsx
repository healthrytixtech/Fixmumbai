import React from 'react';
import { Bell, CheckCircle2 } from 'lucide-react';

export default function NotificationsPage() {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="border-b border-hairline pb-4">
        <h1 className="text-2xl font-black text-ink flex items-center gap-2">
          <Bell className="w-5 h-5 text-jade-400" /> Notifications
        </h1>
        <p className="text-xs text-ink-muted">Updates regarding your submitted civic reports.</p>
      </div>

      <div className="bg-surface-card p-4 rounded-xl border border-hairline space-y-1 text-xs">
        <div className="flex items-center gap-2 text-jade-400 font-bold">
          <CheckCircle2 className="w-4 h-4" /> Case MUM-000182 Verified Cleaned
        </div>
        <p className="text-ink-secondary">Ground resolution confirmed by citizen verification on 20 Sep 2026.</p>
      </div>
    </div>
  );
}
