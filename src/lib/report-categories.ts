import { db } from '@/lib/db';

// Report categories are reference data the reporting flow cannot work without. Keep in sync
// with prisma/seed.ts. Deploys never run the seed, so a fresh database (e.g. staging) would
// otherwise reject every report with "Category database entry not found".
export const DEFAULT_REPORT_CATEGORIES = [
  { name: 'Garbage pile', description: 'Uncollected accumulated trash or refuse pile', icon: 'Trash2' },
  { name: 'Overflowing garbage bin', description: 'Public bin overflowing with waste onto surrounding ground', icon: 'Container' },
  { name: 'Open dumping', description: 'Unauthorized open dumping of household or commercial waste', icon: 'AlertTriangle' },
  { name: 'Construction waste', description: 'Debris, concrete, plaster, sand, or building material dumped illegally', icon: 'Building2' },
  { name: 'Illegal dumping', description: 'Bulk dumping by trucks or private vendors in non-designated zones', icon: 'Truck' },
  { name: 'Sanitation issue', description: 'Public toilet cleanliness, drainage overflow, or foul odor', icon: 'Droplets' },
  { name: 'Other civic issue', description: 'Other civic cleanliness and public amenity concerns', icon: 'HelpCircle' },
];

/**
 * Insert the default categories when the table is empty. Never touches existing rows, so
 * categories an admin renamed or deactivated stay as they are. Safe under concurrent calls
 * (names are unique; duplicates are skipped).
 */
export async function ensureDefaultCategories(): Promise<void> {
  if ((await db.category.count()) > 0) return;
  await db.category.createMany({ data: DEFAULT_REPORT_CATEGORIES, skipDuplicates: true });
}
