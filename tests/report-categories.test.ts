import { describe, it, expect, vi, beforeEach } from 'vitest';

let rows: { name: string; active: boolean }[] = [];
const createMany = vi.fn(async ({ data }: { data: { name: string }[] }) => {
  for (const d of data) if (!rows.some((r) => r.name === d.name)) rows.push({ ...d, active: true });
  return { count: data.length };
});

vi.mock('@/lib/db', () => ({
  db: {
    category: {
      count: async () => rows.length,
      createMany: (args: any) => createMany(args),
      findMany: async () => rows.filter((r) => r.active),
    },
  },
}));

import { DEFAULT_REPORT_CATEGORIES, ensureDefaultCategories } from '@/lib/report-categories';
import { GET } from '@/app/api/categories/route';

describe('report categories on a fresh database', () => {
  beforeEach(() => {
    rows = [];
    createMany.mockClear();
  });

  it('creates the default categories when the table is empty', async () => {
    await ensureDefaultCategories();
    expect(rows.map((r) => r.name)).toEqual(DEFAULT_REPORT_CATEGORIES.map((c) => c.name));
    expect(createMany).toHaveBeenCalledWith(expect.objectContaining({ skipDuplicates: true }));
  });

  it('never touches existing categories', async () => {
    rows = [{ name: 'Renamed by admin', active: false }];
    await ensureDefaultCategories();
    expect(createMany).not.toHaveBeenCalled();
    expect(rows).toHaveLength(1);
  });

  it('GET /api/categories returns usable categories on an unseeded database', async () => {
    const body = await (await GET()).json();
    expect(body.success).toBe(true);
    expect(body.data.map((c: any) => c.name)).toContain('Garbage pile');
  });

  it('includes every category the wizard and the AI suggestion can use', () => {
    const names = DEFAULT_REPORT_CATEGORIES.map((c) => c.name);
    for (const n of ['Garbage pile', 'Overflowing garbage bin', 'Open dumping', 'Construction waste']) expect(names).toContain(n);
  });
});
