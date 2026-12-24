import React from 'react';
import { redirect } from 'next/navigation';
import { getServerSession } from '@/lib/auth';
import Link from 'next/link';
import { APP_BASE_PATH } from '@/lib/base-path';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession();

  if (!session || !['AUTHORITY_ADMIN', 'SUPER_ADMIN'].includes(session.role)) {
    redirect('/admin/login');
  }

  return (
    <div className="min-h-screen bg-surface-page text-ink">
      <div className="border-b border-hairline bg-surface-card/95">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-black text-jade-400">PriSEHAT-Pulse Authority</span>
            <span className="text-xs text-ink-muted truncate">
              {session.name} · {session.email}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/admin"
              className="text-xs text-ink-secondary hover:text-ink"
            >
              Dashboard
            </Link>
            <form action={`${APP_BASE_PATH}/api/auth/logout`} method="post">
              <button
                type="submit"
                className="text-xs font-semibold text-ink-secondary hover:text-ink border border-hairline rounded-lg px-3 py-1.5"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </div>

      {children}
    </div>
  );
}
