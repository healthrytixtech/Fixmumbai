import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { ensureDefaultCategories } from '@/lib/report-categories';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await ensureDefaultCategories();
    const categories = await db.category.findMany({
      where: { active: true },
      orderBy: { name: 'asc' }
    });
    return NextResponse.json({ success: true, data: categories });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
