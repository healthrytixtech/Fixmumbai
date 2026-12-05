import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// --- in-memory stand-ins ------------------------------------------------------------------
type Row = Record<string, any>;
const store: { reports: Row[]; analyses: Map<string, Row>; audit: Row[] } = { reports: [], analyses: new Map(), audit: [] };
let session: any = null;

vi.mock('@/lib/auth', () => ({ getServerSession: async () => session }));
vi.mock('fs/promises', () => ({ default: { readFile: async () => Buffer.from('jpeg-bytes') } }));
vi.mock('@/lib/db', () => ({
  db: {
    report: {
      findUnique: async ({ where }: any) => store.reports.find((r) => r.id === where.id) ?? null,
      findFirst: async ({ where }: any) => {
        const ids = where.OR.map((c: any) => c.id ?? c.publicReportId);
        return store.reports.find((r) => ids.includes(r.id) || ids.includes(r.publicReportId)) ?? null;
      },
    },
    category: { findUnique: async ({ where }: any) => (['Garbage pile', 'Construction waste'].includes(where.name) ? { name: where.name } : null) },
    wasteAnalysis: {
      findUnique: async ({ where }: any) => store.analyses.get(where.reportId) ?? null,
      upsert: async ({ where, create, update }: any) => {
        const prev = store.analyses.get(where.reportId);
        const row = prev ? { ...prev, ...update } : { id: 'wa1', streamsPresent: '[]', streamsPossible: '[]', materialsPresent: '[]', materialsPossible: '[]', ...create };
        store.analyses.set(where.reportId, row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const row = { ...store.analyses.get(where.reportId), ...data };
        store.analyses.set(where.reportId, row);
        return row;
      },
    },
    auditLog: { create: async ({ data }: any) => store.audit.push(data) },
    $transaction: async (ops: Promise<unknown>[]) => Promise.all(ops),
  },
}));

import { analyzeReport, localPhotoFile, scheduleWasteAnalysis, summarisePrediction } from '@/lib/waste-cv';
import { GET, PATCH, POST } from '@/app/api/reports/[id]/waste-analysis/route';

const PREDICTION = {
  model_version: 'siglip2|head:x|mode:ensemble|crops:2',
  is_waste: true,
  waste_probability: 0.97,
  materials: { plastic: 0.91, food_organic: 0.62 },
  materials_present: ['plastic'],
  materials_possible: ['food_organic'],
  streams: { wet: 0.62, dry: 0.91 },
  streams_present: ['dry'],
  streams_possible: ['wet'],
  attributes: {},
  suggested_category: 'Garbage pile',
  segregation_advice: {},
  latency_ms: 2210.4,
  quality: { ok: true, issues: [] },
};

const ctx = { params: { id: 'MUM-000200' } };
const req = (body?: unknown) => new Request('http://x', { method: 'PATCH', body: JSON.stringify(body) }) as any;
const fetchMock = vi.fn();

beforeEach(() => {
  store.reports = [{ id: 'r1', publicReportId: 'MUM-000200', photos: [{ storagePath: 'waste/3f2a-11.jpg' }] }];
  store.analyses.clear();
  store.audit = [];
  session = { id: 'u1', name: 'Ward Admin', role: 'AUTHORITY_ADMIN' };
  fetchMock.mockReset().mockImplementation(async () => new Response(JSON.stringify(PREDICTION), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('WASTE_CV_URL', 'http://waste-cv:8000/');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('feature flag (production has no WASTE_CV_URL)', () => {
  beforeEach(() => vi.stubEnv('WASTE_CV_URL', ''));

  it('never calls the model or writes anything', async () => {
    scheduleWasteAnalysis('r1');
    expect(await analyzeReport('r1')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(store.analyses.size).toBe(0);
  });

  it('admin routes answer 404 enabled:false', async () => {
    for (const res of [await GET(req(), ctx), await POST(req(), ctx), await PATCH(req({ verdict: 'CORRECT' }), ctx)]) {
      expect(res.status).toBe(404);
      expect((await res.json()).enabled).toBe(false);
    }
  });
});

describe('analyzeReport', () => {
  it('stores a completed prediction', async () => {
    const out = await analyzeReport('r1');
    expect(fetchMock).toHaveBeenCalledWith('http://waste-cv:8000/predict', expect.objectContaining({ method: 'POST' }));
    expect(out).toMatchObject({ status: 'DONE', isWaste: true, streamsPresent: ['dry'], streamsPossible: ['wet'], suggestedCategory: 'Garbage pile', latencyMs: 2210 });
  });

  it('records a failure instead of throwing when the model is down', async () => {
    fetchMock.mockRejectedValue(Object.assign(new Error('connect ECONNREFUSED 172.18.0.5:8000'), { code: 'ECONNREFUSED' }));
    const out = await analyzeReport('r1');
    expect(out).toMatchObject({ status: 'FAILED', error: 'Waste model service unavailable' });
    expect(JSON.stringify(out)).not.toContain('172.18');
  });

  it('records a failure on a non-200 or malformed response', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 500 }));
    expect(await analyzeReport('r1')).toMatchObject({ status: 'FAILED', error: 'Waste model returned HTTP 500' });
    fetchMock.mockResolvedValueOnce(new Response('{"oops":1}', { status: 200 }));
    expect(await analyzeReport('r1')).toMatchObject({ status: 'FAILED', error: 'Unexpected response from waste model' });
  });

  it('skips photos it did not store (external URLs are never fetched)', async () => {
    store.reports[0].photos = [{ storagePath: 'https://images.example.com/x.jpg' }];
    expect(await analyzeReport('r1')).toMatchObject({ status: 'SKIPPED' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('re-running clears the old verdict but keeps corrected labels', async () => {
    await analyzeReport('r1');
    store.analyses.set('r1', { ...store.analyses.get('r1'), reviewVerdict: 'INCORRECT', correctedStreams: '["wet"]' });
    const out = await analyzeReport('r1');
    expect(out).toMatchObject({ status: 'DONE', review: null });
    expect(store.analyses.get('r1')?.correctedStreams).toBe('["wet"]');
  });
});

describe('input guards', () => {
  it('only accepts photo paths this app wrote', () => {
    expect(localPhotoFile('waste/3f2a-11.jpg')).not.toBeNull();
    for (const p of ['waste/../../../etc/passwd', '../waste/a.jpg', 'greenery/a.jpg', 'waste/a.gif', 'https://x/waste/a.jpg', '', null]) {
      expect(localPhotoFile(p as any)).toBeNull();
    }
  });

  it('rejects a malformed model response', () => {
    expect(() => summarisePrediction({ is_waste: 'yes' })).toThrow();
    expect(summarisePrediction(PREDICTION).materialsPresent).toEqual(['plastic']);
  });
});

describe('admin routes', () => {
  it('require an admin session', async () => {
    session = { id: 'u2', name: 'Citizen', role: 'AUTHENTICATED_USER' };
    expect((await GET(req(), ctx)).status).toBe(401);
    expect((await POST(req(), ctx)).status).toBe(401);
    expect((await PATCH(req({ verdict: 'CORRECT' }), ctx)).status).toBe(401);
  });

  it('POST runs the model and GET returns the result', async () => {
    expect((await POST(req(), ctx)).status).toBe(200);
    const body = await (await GET(req(), ctx)).json();
    expect(body).toMatchObject({ enabled: true, data: { status: 'DONE', streamsPresent: ['dry'] } });
  });

  it('PATCH validates and stores a review with an audit entry', async () => {
    await analyzeReport('r1');
    expect((await PATCH(req({ verdict: 'MAYBE' }), ctx)).status).toBe(400);
    expect((await PATCH(req({ verdict: 'INCORRECT', correctedStreams: ['toxic'] }), ctx)).status).toBe(400);
    expect((await PATCH(req({ verdict: 'INCORRECT', correctedCategory: 'Nope' }), ctx)).status).toBe(400);

    const res = await PATCH(req({ verdict: 'INCORRECT', correctedStreams: ['wet', 'wet', 'dry'], correctedCategory: 'Construction waste', notes: ' bags ' }), ctx);
    expect(res.status).toBe(200);
    expect((await res.json()).data.review).toMatchObject({
      verdict: 'INCORRECT', correctedStreams: ['wet', 'dry'], correctedCategory: 'Construction waste', notes: 'bags', reviewedBy: 'Ward Admin',
    });
    expect(store.audit).toHaveLength(1);
    expect(store.audit[0].action).toBe('WASTE_AI_REVIEW');
  });

  it('PATCH refuses to review an analysis that has not completed', async () => {
    fetchMock.mockRejectedValue(new Error('down'));
    await analyzeReport('r1');
    expect((await PATCH(req({ verdict: 'CORRECT' }), ctx)).status).toBe(409);
  });
});
