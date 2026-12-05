/**
 * Shadow-mode client for the waste-segregation model service (ml/waste-segregation).
 *
 * Feature flag: the whole feature is OFF unless WASTE_CV_URL is set (e.g. http://waste-cv:8000
 * on staging). Production does not set it, so there it never calls out, never writes, and the
 * admin routes answer `enabled: false`.
 *
 * Reporting must never depend on this: analysis runs after the report is saved, failures are
 * recorded on the WasteAnalysis row, and nothing here throws to its caller.
 */
import path from 'path';
import fs from 'fs/promises';
import { db } from '@/lib/db';

export const WASTE_STREAMS = ['wet', 'dry', 'sanitary', 'special_care', 'construction_debris'] as const;
export type WasteStream = (typeof WASTE_STREAMS)[number];

export const REVIEW_VERDICTS = ['CORRECT', 'PARTLY_CORRECT', 'INCORRECT'] as const;
export type ReviewVerdict = (typeof REVIEW_VERDICTS)[number];

const TIMEOUT_MS = 30_000;
const MAX_CONCURRENT = 2; // the sidecar is CPU-bound (~2 s/photo on 2 cores); don't pile up requests

export function wasteCvUrl(): string | null {
  const url = process.env.WASTE_CV_URL?.trim();
  return url ? url.replace(/\/+$/, '') : null;
}

export function isWasteCvEnabled(): boolean {
  return wasteCvUrl() !== null;
}

// Only photos this app stored itself (see POST /api/reports) are analysed. Strict pattern:
// no path traversal, and external demo URLs are never fetched (no SSRF surface).
const LOCAL_PHOTO = /^waste\/[A-Za-z0-9-]+\.(jpg|png|webp)$/;
const MIME: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

export function localPhotoFile(storagePath: string | null | undefined): { file: string; mime: string } | null {
  if (!storagePath || !LOCAL_PHOTO.test(storagePath)) return null;
  const ext = storagePath.split('.').pop() as string;
  return { file: path.join(process.cwd(), 'public', 'uploads', storagePath), mime: MIME[ext] };
}

// ---------------------------------------------------------------------------------------------
// Model response -> stored fields
// ---------------------------------------------------------------------------------------------
export interface PredictionSummary {
  modelVersion: string | null;
  isWaste: boolean;
  wasteProbability: number;
  streamsPresent: string[];
  streamsPossible: string[];
  materialsPresent: string[];
  materialsPossible: string[];
  suggestedCategory: string | null;
  needsReview: string | null;
  latencyMs: number | null;
}

const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** Validates the sidecar's /predict JSON. Throws on a response that isn't the expected shape. */
export function summarisePrediction(raw: any): PredictionSummary {
  if (!raw || typeof raw !== 'object' || typeof raw.is_waste !== 'boolean' || typeof raw.waste_probability !== 'number') {
    throw new Error('Unexpected response from waste model');
  }
  return {
    modelVersion: typeof raw.model_version === 'string' ? raw.model_version : null,
    isWaste: raw.is_waste,
    wasteProbability: raw.waste_probability,
    streamsPresent: strList(raw.streams_present),
    streamsPossible: strList(raw.streams_possible),
    materialsPresent: strList(raw.materials_present),
    materialsPossible: strList(raw.materials_possible),
    suggestedCategory: typeof raw.suggested_category === 'string' ? raw.suggested_category : null,
    needsReview: typeof raw.needs_review === 'string' ? raw.needs_review : null,
    latencyMs: typeof raw.latency_ms === 'number' ? Math.round(raw.latency_ms) : null,
  };
}

const parseList = (s: string | null | undefined): string[] => {
  if (!s) return [];
  try {
    return strList(JSON.parse(s));
  } catch {
    return [];
  }
};

/** DB row -> API shape (JSON columns parsed, raw model output trimmed to what the UI needs). */
export function serialiseAnalysis(row: any) {
  if (!row) return null;
  let result: any = null;
  try {
    result = row.result ? JSON.parse(row.result) : null;
  } catch {
    result = null;
  }
  return {
    id: row.id,
    status: row.status,
    photoPath: row.photoPath,
    modelVersion: row.modelVersion,
    isWaste: row.isWaste,
    wasteProbability: row.wasteProbability,
    streamsPresent: parseList(row.streamsPresent),
    streamsPossible: parseList(row.streamsPossible),
    materialsPresent: parseList(row.materialsPresent),
    materialsPossible: parseList(row.materialsPossible),
    materials: result?.materials ?? null,
    streams: result?.streams ?? null,
    attributes: result?.attributes ?? null,
    quality: result?.quality ?? null,
    segregationAdvice: result?.segregation_advice ?? null,
    suggestedCategory: row.suggestedCategory,
    needsReview: row.needsReview,
    latencyMs: row.latencyMs,
    error: row.error,
    review: row.reviewVerdict
      ? {
          verdict: row.reviewVerdict,
          correctedStreams: row.correctedStreams ? parseList(row.correctedStreams) : null,
          correctedCategory: row.correctedCategory,
          notes: row.reviewNotes,
          reviewedBy: row.reviewedBy,
          reviewedAt: row.reviewedAt,
        }
      : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

// ---------------------------------------------------------------------------------------------
// Running an analysis
// ---------------------------------------------------------------------------------------------
let active = 0;
const waiting: Array<() => void> = [];

async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENT) await new Promise<void>((resolve) => waiting.push(resolve));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

async function callModel(base: string, file: string, mime: string): Promise<any> {
  const bytes = await fs.readFile(file);
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: mime }), path.basename(file));
  const res = await fetch(`${base}/predict`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Waste model returned HTTP ${res.status}`);
  return res.json();
}

function failureMessage(err: unknown): string {
  const e = err as { name?: string; code?: string; message?: string };
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return 'Waste model timed out';
  if (e?.code === 'ENOENT') return 'Photo file not found on server';
  const msg = e?.message || 'Unknown error';
  return msg.startsWith('Waste model') || msg.startsWith('Unexpected') ? msg : 'Waste model service unavailable';
}

/**
 * Analyse a report's first photo and store the result. Never throws.
 * A re-run replaces the prediction and clears the review verdict (it judged the old prediction),
 * but keeps the admin's corrected labels and notes, which describe the photo itself.
 */
export async function analyzeReport(reportId: string) {
  const base = wasteCvUrl();
  if (!base) return null;
  try {
    const report = await db.report.findUnique({ where: { id: reportId }, include: { photos: true } });
    if (!report) return null;

    const photoPath = report.photos[0]?.storagePath ?? null;
    const local = localPhotoFile(photoPath);
    if (!local) {
      const row = await db.wasteAnalysis.upsert({
        where: { reportId },
        create: { reportId, photoPath, status: 'SKIPPED', error: photoPath ? 'Photo is not stored on this server' : 'Report has no photo' },
        update: { photoPath, status: 'SKIPPED', error: photoPath ? 'Photo is not stored on this server' : 'Report has no photo' },
      });
      return serialiseAnalysis(row);
    }

    await db.wasteAnalysis.upsert({
      where: { reportId },
      create: { reportId, photoPath, status: 'PENDING' },
      update: { photoPath, status: 'PENDING', error: null },
    });

    try {
      const raw = await withSlot(() => callModel(base, local.file, local.mime));
      const s = summarisePrediction(raw);
      const row = await db.wasteAnalysis.update({
        where: { reportId },
        data: {
          status: 'DONE',
          error: null,
          modelVersion: s.modelVersion,
          isWaste: s.isWaste,
          wasteProbability: s.wasteProbability,
          streamsPresent: JSON.stringify(s.streamsPresent),
          streamsPossible: JSON.stringify(s.streamsPossible),
          materialsPresent: JSON.stringify(s.materialsPresent),
          materialsPossible: JSON.stringify(s.materialsPossible),
          suggestedCategory: s.suggestedCategory,
          needsReview: s.needsReview,
          latencyMs: s.latencyMs,
          result: JSON.stringify(raw),
          reviewVerdict: null,
          reviewedBy: null,
          reviewedAt: null,
        },
      });
      return serialiseAnalysis(row);
    } catch (err) {
      console.error(`[waste-cv] analysis failed for report ${reportId}:`, err);
      const row = await db.wasteAnalysis.update({
        where: { reportId },
        data: { status: 'FAILED', error: failureMessage(err) },
      });
      return serialiseAnalysis(row);
    }
  } catch (err) {
    console.error(`[waste-cv] could not record analysis for report ${reportId}:`, err);
    return null;
  }
}

/** Fire-and-forget hook for report creation: returns immediately, never rejects. */
export function scheduleWasteAnalysis(reportId: string): void {
  if (!isWasteCvEnabled()) return;
  void analyzeReport(reportId).catch(() => undefined);
}
