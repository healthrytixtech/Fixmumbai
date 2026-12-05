/** Admin-only roll-up of shadow-mode AI results and admin reviews (for the demo / go-live decision). */
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAdminSession } from '@/lib/admin-session';
import { isWasteCvEnabled } from '@/lib/waste-cv';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!(await getAdminSession())) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  if (!isWasteCvEnabled()) return NextResponse.json({ success: false, enabled: false }, { status: 404 });
  try {
    const [byStatus, byVerdict] = await Promise.all([
      db.wasteAnalysis.groupBy({ by: ['status'], _count: { _all: true } }),
      db.wasteAnalysis.groupBy({ by: ['reviewVerdict'], where: { status: 'DONE' }, _count: { _all: true } }),
    ]);
    const status = Object.fromEntries(byStatus.map((r) => [r.status, r._count._all]));
    const verdicts = Object.fromEntries(byVerdict.filter((r) => r.reviewVerdict).map((r) => [r.reviewVerdict as string, r._count._all]));
    const reviewed = Object.values(verdicts).reduce((a, b) => a + b, 0);
    return NextResponse.json({
      success: true,
      enabled: true,
      data: {
        analysed: status.DONE ?? 0,
        pending: status.PENDING ?? 0,
        failed: status.FAILED ?? 0,
        skipped: status.SKIPPED ?? 0,
        reviewed,
        verdicts,
        correctRate: reviewed ? (verdicts.CORRECT ?? 0) / reviewed : null,
      },
    });
  } catch (error) {
    console.error('[waste-cv] summary failed:', error);
    return NextResponse.json({ success: false, error: 'Could not load summary' }, { status: 500 });
  }
}
