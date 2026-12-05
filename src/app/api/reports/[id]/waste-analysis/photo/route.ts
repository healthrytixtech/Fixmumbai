/** Admin-only: the report photo the AI analysed, so reviewers can compare it with the prediction. */
import fs from 'fs/promises';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAdminSession } from '@/lib/admin-session';
import { isWasteCvEnabled, localPhotoFile } from '@/lib/waste-cv';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  if (!(await getAdminSession())) return new NextResponse('Unauthorized', { status: 401 });
  if (!isWasteCvEnabled()) return new NextResponse('Not found', { status: 404 });
  try {
    const report = await db.report.findFirst({
      where: { OR: [{ id: params.id }, { publicReportId: params.id }] },
      include: { photos: true },
    });
    const local = localPhotoFile(report?.photos[0]?.storagePath);
    if (!local) return new NextResponse('Not found', { status: 404 });
    const bytes = await fs.readFile(local.file);
    return new NextResponse(bytes, {
      headers: { 'Content-Type': local.mime, 'Cache-Control': 'private, max-age=300', 'X-Content-Type-Options': 'nosniff' },
    });
  } catch {
    return new NextResponse('Not found', { status: 404 });
  }
}
