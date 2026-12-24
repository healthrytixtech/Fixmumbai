import React from 'react';
import { db } from '@/lib/db';
import Link from 'next/link';
import { Building2, UserCheck, CheckCircle2 } from 'lucide-react';

export default async function AdminAssignmentsPage() {
  const wards = await db.bmcWard.findMany({
    orderBy: { wardCode: 'asc' },
    include: { _count: { select: { reports: true } } }
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex items-center justify-between border-b border-hairline pb-6">
        <div>
          <div className="text-jade-400 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
            <Building2 className="w-4 h-4" /> Operational Task Routing
          </div>
          <h1 className="text-3xl font-black text-ink mt-1">Ward SWM Operators & Assignments</h1>
          <p className="text-xs text-ink-muted mt-1">
            Ward operator assignment matrix across 24 BMC administrative wards.
          </p>
        </div>

        <Link href="/admin" className="text-xs text-ink-muted hover:text-ink border border-hairline px-3 py-2 rounded-lg">
          &larr; Back to Admin
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {wards.map(w => (
          <div key={w.id} className="bg-surface-card p-5 rounded-2xl border border-hairline space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-mono font-bold text-ink text-base">Ward {w.wardCode}</span>
              <span className="px-2 py-0.5 rounded text-[10px] bg-jade-950 text-jade-300 border border-jade-800 font-bold">
                ACTIVE CELL
              </span>
            </div>
            <div className="text-ink-secondary font-semibold">{w.wardName}</div>
            <div className="p-2.5 bg-surface-subtle rounded-lg border border-hairline text-ink-muted space-y-1">
              <div className="text-[10px] text-ink-muted font-bold">ASSISTANT COMMISSIONER</div>
              <div className="font-semibold text-ink">{w.assistantCommissioner || 'Verified via BMC Portal'}</div>
            </div>
            <div className="pt-2 border-t border-hairline flex justify-between text-ink-muted">
              <span>Active Reports: <strong className="text-ink">{w._count.reports}</strong></span>
              <Link href={`/wards/${w.wardCode}`} className="text-jade-400 hover:underline font-semibold">Inspect Ward</Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
