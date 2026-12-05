/**
 * Admin-only, shadow-mode AI waste segregation for one report.
 *   GET    -> { enabled, data }       current analysis (null if never run)
 *   POST   -> run / re-run the model now (waits for the result)
 *   PATCH  -> record the admin's review: { verdict, correctedStreams?, correctedCategory?, notes? }
 * With WASTE_CV_URL unset (production) every method answers 404 { enabled: false }.
 */
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAdminSession } from '@/lib/admin-session';
import {
  REVIEW_VERDICTS,
  WASTE_STREAMS,
  analyzeReport,
  isWasteCvEnabled,
  serialiseAnalysis,
} from '@/lib/waste-cv';

export const dynamic = 'force-dynamic';

type Ctx = { params: { id: string } };

const unauthorized = () => NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
const disabled = () => NextResponse.json({ success: false, enabled: false, error: 'AI waste segregation is not enabled' }, { status: 404 });
const notFound = () => NextResponse.json({ success: false, error: 'Report not found' }, { status: 404 });

function findReport(id: string) {
  return db.report.findFirst({ where: { OR: [{ id }, { publicReportId: id }] }, select: { id: true, publicReportId: true } });
}

export async function GET(_req: NextRequest, { params }: Ctx) {
  try {
    if (!(await getAdminSession())) return unauthorized();
    if (!isWasteCvEnabled()) return disabled();
    const report = await findReport(params.id);
    if (!report) return notFound();
    const row = await db.wasteAnalysis.findUnique({ where: { reportId: report.id } });
    return NextResponse.json({ success: true, enabled: true, data: serialiseAnalysis(row) });
  } catch (error) {
    console.error('[waste-cv] GET failed:', error);
    return NextResponse.json({ success: false, error: 'Could not load AI analysis' }, { status: 500 });
  }
}

export async function POST(_req: NextRequest, { params }: Ctx) {
  try {
    if (!(await getAdminSession())) return unauthorized();
    if (!isWasteCvEnabled()) return disabled();
    const report = await findReport(params.id);
    if (!report) return notFound();
    const data = await analyzeReport(report.id);
    if (!data) return NextResponse.json({ success: false, error: 'Could not run AI analysis' }, { status: 500 });
    return NextResponse.json({ success: true, enabled: true, data });
  } catch (error) {
    console.error('[waste-cv] POST failed:', error);
    return NextResponse.json({ success: false, error: 'Could not run AI analysis' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const session = await getAdminSession();
    if (!session) return unauthorized();
    if (!isWasteCvEnabled()) return disabled();

    const body = await req.json().catch(() => null);
    const verdict = body?.verdict;
    if (!REVIEW_VERDICTS.includes(verdict)) {
      return NextResponse.json({ success: false, error: `verdict must be one of ${REVIEW_VERDICTS.join(', ')}` }, { status: 400 });
    }
    let correctedStreams: string[] | null = null;
    if (body.correctedStreams != null) {
      if (!Array.isArray(body.correctedStreams) || !body.correctedStreams.every((s: unknown) => (WASTE_STREAMS as readonly unknown[]).includes(s))) {
        return NextResponse.json({ success: false, error: `correctedStreams must be a list of ${WASTE_STREAMS.join(', ')}` }, { status: 400 });
      }
      correctedStreams = Array.from(new Set<string>(body.correctedStreams));
    }
    let correctedCategory: string | null = null;
    if (body.correctedCategory != null && body.correctedCategory !== '') {
      const cat = await db.category.findUnique({ where: { name: String(body.correctedCategory) } });
      if (!cat) return NextResponse.json({ success: false, error: 'Unknown category' }, { status: 400 });
      correctedCategory = cat.name;
    }
    const notes = typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim().slice(0, 1000) : null;

    const report = await findReport(params.id);
    if (!report) return notFound();
    const existing = await db.wasteAnalysis.findUnique({ where: { reportId: report.id } });
    if (!existing || existing.status !== 'DONE') {
      return NextResponse.json({ success: false, error: 'There is no completed AI analysis to review' }, { status: 409 });
    }

    // Review and audit entry are written together: never a saved review without its audit trail.
    const [row] = await db.$transaction([
      db.wasteAnalysis.update({
        where: { reportId: report.id },
        data: {
          reviewVerdict: verdict,
          correctedStreams: correctedStreams ? JSON.stringify(correctedStreams) : null,
          correctedCategory,
          reviewNotes: notes,
          reviewedBy: session.name,
          reviewedAt: new Date(),
        },
      }),
      db.auditLog.create({
        data: {
          actorId: session.id,
          actorName: session.name,
          role: session.role,
          action: 'WASTE_AI_REVIEW',
          entity: 'Report',
          entityId: report.id,
          beforeState: JSON.stringify({ verdict: existing.reviewVerdict }),
          afterState: JSON.stringify({ verdict, correctedStreams, correctedCategory }),
        },
      }),
    ]);

    return NextResponse.json({ success: true, enabled: true, data: serialiseAnalysis(row) });
  } catch (error) {
    console.error('[waste-cv] PATCH failed:', error);
    return NextResponse.json({ success: false, error: 'Could not save review' }, { status: 500 });
  }
}
