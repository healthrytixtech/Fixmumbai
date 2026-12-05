import { db } from '@/lib/db';
import categories from '@/data/report-categories.json';

// Report categories are reference data the reporting flow cannot work without. The list lives in
// src/data/report-categories.json, shared with scripts/seed-reference.mjs (run on container start).
// This runtime check is the second line of defence: without categories every report submission
// fails with "Category database entry not found".
export const DEFAULT_REPORT_CATEGORIES: { name: string; description: string; icon: string }[] = categories;

/**
 * Insert the default categories when the table is empty. Never touches existing rows, so
 * categories an admin renamed or deactivated stay as they are. Safe under concurrent calls
 * (names are unique; duplicates are skipped).
 */
export async function ensureDefaultCategories(): Promise<void> {
  if ((await db.category.count()) > 0) return;
  await db.category.createMany({ data: DEFAULT_REPORT_CATEGORIES, skipDuplicates: true });
}
