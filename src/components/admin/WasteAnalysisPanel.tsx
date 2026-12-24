'use client';

/**
 * Shadow-mode AI waste segregation panel for the admin report workflow.
 * Renders nothing when the feature is disabled (production: WASTE_CV_URL unset).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Bot, Check, RefreshCw, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { APP_BASE_PATH } from '@/lib/base-path';

type Analysis = {
  status: 'PENDING' | 'DONE' | 'FAILED' | 'SKIPPED';
  modelVersion: string | null;
  isWaste: boolean | null;
  wasteProbability: number | null;
  streamsPresent: string[];
  streamsPossible: string[];
  materialsPresent: string[];
  materialsPossible: string[];
  materials: Record<string, number> | null;
  suggestedCategory: string | null;
  needsReview: string | null;
  latencyMs: number | null;
  error: string | null;
  review: {
    verdict: 'CORRECT' | 'PARTLY_CORRECT' | 'INCORRECT';
    correctedStreams: string[] | null;
    correctedCategory: string | null;
    notes: string | null;
    reviewedBy: string | null;
    reviewedAt: string | null;
  } | null;
};

const STREAMS: { key: string; label: string; bin: string; cls: string }[] = [
  { key: 'wet', label: 'Wet', bin: 'Green bin', cls: 'bg-jade-500/15 text-jade-300 border-jade-500/40' },
  { key: 'dry', label: 'Dry', bin: 'Blue bin', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/40' },
  { key: 'sanitary', label: 'Sanitary', bin: 'Wrapped, marked bag', cls: 'bg-pink-500/15 text-pink-300 border-pink-500/40' },
  { key: 'special_care', label: 'Special care', bin: 'Hazardous drop-off', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/40' },
  { key: 'construction_debris', label: 'C&D debris', bin: 'C&D cell', cls: 'bg-orange-500/15 text-orange-300 border-orange-500/40' },
];
const streamInfo = (k: string) => STREAMS.find((s) => s.key === k) ?? { key: k, label: k, bin: '', cls: 'bg-surface-subtle text-ink-secondary border-hairline' };
const pretty = (m: string) => m.replace(/_/g, ' ');
const pct = (p: number | null | undefined) => (p == null ? '-' : `${Math.round(p * 100)}%`);

const VERDICT_LABEL = { CORRECT: 'Correct', PARTLY_CORRECT: 'Partly correct', INCORRECT: 'Incorrect' } as const;

export default function WasteAnalysisPanel({ reportId, citizenCategory }: { reportId: string; citizenCategory: string }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photoOk, setPhotoOk] = useState(true);
  const polls = useRef(0);

  const url = `${APP_BASE_PATH}/api/reports/${encodeURIComponent(reportId)}/waste-analysis`;

  const load = useCallback(async () => {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      const body = await res.json().catch(() => ({}));
      if (body.enabled === false) return setEnabled(false);
      if (!body.success) throw new Error(body.error || 'Could not load AI analysis');
      setEnabled(true);
      setAnalysis(body.data);
    } catch (e: any) {
      setEnabled(true);
      setError(e.message);
    }
  }, [url]);

  useEffect(() => {
    polls.current = 0;
    setAnalysis(null);
    setError(null);
    setPhotoOk(true);
    load();
  }, [load]);

  // A just-submitted report is analysed in the background: poll while it is pending (max ~90 s).
  useEffect(() => {
    if (analysis?.status !== 'PENDING' || polls.current >= 30) return;
    const t = setTimeout(() => {
      polls.current += 1;
      load();
    }, 3000);
    return () => clearTimeout(t);
  }, [analysis, load]);

  const run = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch(url, { method: 'POST' });
      const body = await res.json();
      if (!body.success) throw new Error(body.error || 'Analysis failed');
      setAnalysis(body.data);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setRunning(false);
    }
  };

  if (enabled === false) return null;

  return (
    <div className="rounded-xl border border-violet-500/30 bg-violet-500/5 p-4 space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4 text-violet-300" />
          <span className="font-bold text-violet-200">AI waste segregation</span>
          <span className="rounded-full border border-violet-400/40 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-violet-300">
            Shadow mode · staging
          </span>
        </div>
        {analysis && analysis.status !== 'PENDING' && (
          <button onClick={run} disabled={running} className="text-ink-muted hover:text-ink inline-flex items-center gap-1" title="Run the model again">
            <RefreshCw className={`w-3.5 h-3.5 ${running ? 'animate-spin' : ''}`} /> Re-run
          </button>
        )}
      </div>
      <p className="text-[10px] text-ink-muted">Not shown to citizens. Your review below is used to measure and improve the model.</p>

      {enabled === null && <div className="text-ink-muted">Loading…</div>}
      {error && <div className="text-rose-300">{error}</div>}

      {enabled && !analysis && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-ink-muted">This report has not been analysed yet.</span>
          <button onClick={run} disabled={running} className="bg-violet-500 hover:bg-violet-400 text-slate-950 font-bold px-3 py-1.5 rounded-lg">
            {running ? 'Analysing…' : 'Run AI analysis'}
          </button>
        </div>
      )}

      {(analysis?.status === 'PENDING' || running) && (
        <div className="flex items-center gap-2 text-violet-200">
          <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Analysing photo… (usually 2–5 s)
        </div>
      )}

      {analysis && (analysis.status === 'FAILED' || analysis.status === 'SKIPPED') && !running && (
        <div className="flex items-start gap-2 text-amber-300">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            {analysis.status === 'SKIPPED' ? 'Not analysed: ' : 'Analysis failed: '}
            {analysis.error}
          </span>
        </div>
      )}

      {analysis?.status === 'DONE' && !running && (
        <>
          <div className="grid grid-cols-[96px_1fr] gap-3">
            {photoOk ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`${url}/photo`}
                alt="Report photo"
                onError={() => setPhotoOk(false)}
                className="w-24 h-24 rounded-lg object-cover border border-hairline"
              />
            ) : (
              <div className="w-24 h-24 rounded-lg border border-hairline bg-surface-subtle" />
            )}
            <div className="space-y-2">
              <div>
                {analysis.isWaste ? (
                  <span className="text-jade-300 font-semibold">Waste detected</span>
                ) : (
                  <span className="text-rose-300 font-semibold">No waste detected - possible invalid photo</span>
                )}
                <span className="text-ink-muted"> · waste probability {pct(analysis.wasteProbability)}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {analysis.streamsPresent.map((s) => (
                  <span key={s} className={`border rounded-md px-2 py-0.5 font-semibold ${streamInfo(s).cls}`} title={streamInfo(s).bin}>
                    {streamInfo(s).label}
                  </span>
                ))}
                {analysis.streamsPossible.map((s) => (
                  <span key={s} className="border border-dashed border-hairline-strong text-ink-muted rounded-md px-2 py-0.5" title="Possible (lower confidence)">
                    {streamInfo(s).label}?
                  </span>
                ))}
                {analysis.isWaste && !analysis.streamsPresent.length && !analysis.streamsPossible.length && (
                  <span className="text-ink-muted">No stream above threshold</span>
                )}
              </div>
              <div>
                <span className="text-ink-muted">Suggested category: </span>
                <span className="text-ink font-semibold">{analysis.suggestedCategory ?? '-'}</span>
                {analysis.suggestedCategory &&
                  (analysis.suggestedCategory === citizenCategory ? (
                    <span className="text-jade-400"> ✓ matches citizen</span>
                  ) : (
                    <span className="text-amber-300"> · citizen chose {citizenCategory}</span>
                  ))}
              </div>
            </div>
          </div>

          {analysis.materials && (
            <div className="space-y-1">
              {Object.entries(analysis.materials)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 5)
                .map(([m, p]) => {
                  const on = analysis.materialsPresent.includes(m);
                  const maybe = analysis.materialsPossible.includes(m);
                  return (
                    <div key={m} className="grid grid-cols-[110px_1fr_34px] items-center gap-2">
                      <span className={on ? 'text-ink' : 'text-ink-muted'}>{pretty(m)}</span>
                      <div className="h-1.5 rounded bg-surface-subtle">
                        <div
                          className={`h-1.5 rounded ${on ? 'bg-jade-500' : maybe ? 'bg-amber-500' : 'bg-hairline-strong'}`}
                          style={{ width: `${Math.round(p * 100)}%` }}
                        />
                      </div>
                      <span className="text-right text-ink-muted">{pct(p)}</span>
                    </div>
                  );
                })}
            </div>
          )}

          {analysis.needsReview && analysis.isWaste && (
            <div className="flex items-center gap-2 text-amber-300">
              <AlertTriangle className="w-3.5 h-3.5" /> {analysis.needsReview}
            </div>
          )}

          <ReviewBox url={url} analysis={analysis} onSaved={setAnalysis} />

          <div className="text-[10px] text-ink-secondary break-all">
            {analysis.modelVersion} · {analysis.latencyMs != null ? `${analysis.latencyMs} ms` : ''}
          </div>
        </>
      )}
    </div>
  );
}

function ReviewBox({ url, analysis, onSaved }: { url: string; analysis: Analysis; onSaved: (a: Analysis) => void }) {
  const [verdict, setVerdict] = useState<keyof typeof VERDICT_LABEL | null>(null);
  const [streams, setStreams] = useState<string[]>([]);
  const [category, setCategory] = useState('');
  const [notes, setNotes] = useState('');
  const [categories, setCategories] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${APP_BASE_PATH}/api/categories`)
      .then((r) => r.json())
      .then((b) => b.success && setCategories(b.data.map((c: { name: string }) => c.name)))
      .catch(() => undefined);
  }, []);

  const start = (v: keyof typeof VERDICT_LABEL) => {
    setVerdict(v);
    setError(null);
    setStreams(analysis.review?.correctedStreams ?? analysis.streamsPresent);
    setCategory(analysis.review?.correctedCategory ?? '');
    setNotes(analysis.review?.notes ?? '');
  };

  const save = async (v: keyof typeof VERDICT_LABEL) => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          v === 'CORRECT'
            ? { verdict: v, correctedStreams: analysis.streamsPresent, correctedCategory: analysis.suggestedCategory }
            : { verdict: v, correctedStreams: streams, correctedCategory: category || null, notes },
        ),
      });
      const body = await res.json();
      if (!body.success) throw new Error(body.error || 'Could not save review');
      onSaved(body.data);
      setVerdict(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const review = analysis.review;

  return (
    <div className="border-t border-hairline pt-3 space-y-2">
      {review && !verdict && (
        <div className="flex items-center justify-between gap-2">
          <span className={review.verdict === 'CORRECT' ? 'text-jade-300' : review.verdict === 'INCORRECT' ? 'text-rose-300' : 'text-amber-300'}>
            Reviewed: {VERDICT_LABEL[review.verdict]}
            {review.correctedStreams && review.verdict !== 'CORRECT' && (
              <span className="text-ink-muted"> · actual: {review.correctedStreams.map((s) => streamInfo(s).label).join(', ') || 'none'}</span>
            )}
            <span className="text-ink-muted"> · {review.reviewedBy}</span>
          </span>
          <button onClick={() => start(review.verdict)} className="text-ink-muted hover:text-ink">
            Edit
          </button>
        </div>
      )}

      {!review && !verdict && (
        <div className="flex items-center gap-2">
          <span className="text-ink-muted mr-1">Is the AI right?</span>
          <button disabled={saving} onClick={() => save('CORRECT')} className="inline-flex items-center gap-1 border border-jade-500/40 text-jade-300 hover:bg-jade-500/10 rounded-lg px-2.5 py-1">
            <ThumbsUp className="w-3.5 h-3.5" /> Correct
          </button>
          <button onClick={() => start('PARTLY_CORRECT')} className="border border-amber-500/40 text-amber-300 hover:bg-amber-500/10 rounded-lg px-2.5 py-1">
            Partly
          </button>
          <button onClick={() => start('INCORRECT')} className="inline-flex items-center gap-1 border border-rose-500/40 text-rose-300 hover:bg-rose-500/10 rounded-lg px-2.5 py-1">
            <ThumbsDown className="w-3.5 h-3.5" /> Wrong
          </button>
        </div>
      )}

      {verdict && (
        <div className="space-y-2">
          <div className="flex gap-1.5">
            {(Object.keys(VERDICT_LABEL) as (keyof typeof VERDICT_LABEL)[]).map((v) => (
              <button
                key={v}
                onClick={() => setVerdict(v)}
                className={`rounded-lg px-2.5 py-1 border ${verdict === v ? 'border-violet-400 text-white bg-violet-500/20' : 'border-hairline text-ink-muted'}`}
              >
                {VERDICT_LABEL[v]}
              </button>
            ))}
          </div>
          {verdict !== 'CORRECT' && (
            <>
              <div className="text-ink-secondary font-semibold">What is actually in the photo?</div>
              <div className="flex flex-wrap gap-1.5">
                {STREAMS.map((s) => {
                  const on = streams.includes(s.key);
                  return (
                    <button
                      key={s.key}
                      onClick={() => setStreams(on ? streams.filter((x) => x !== s.key) : [...streams, s.key])}
                      className={`border rounded-md px-2 py-0.5 inline-flex items-center gap-1 ${on ? s.cls : 'border-hairline text-ink-muted'}`}
                    >
                      {on ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />} {s.label}
                    </button>
                  );
                })}
              </div>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full bg-surface-subtle border border-hairline rounded-lg p-2 text-ink"
              >
                <option value="">Correct category (optional)</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Notes (optional), e.g. 'bags hide food waste'"
                className="w-full bg-surface-subtle border border-hairline rounded-lg p-2 text-ink"
              />
            </>
          )}
          <div className="flex gap-2">
            <button onClick={() => setVerdict(null)} className="bg-surface-subtle text-ink-secondary rounded-lg px-3 py-1.5">
              Cancel
            </button>
            <button disabled={saving} onClick={() => save(verdict)} className="bg-violet-500 hover:bg-violet-400 text-slate-950 font-bold rounded-lg px-3 py-1.5">
              {saving ? 'Saving…' : 'Save review'}
            </button>
          </div>
        </div>
      )}
      {error && <div className="text-rose-300">{error}</div>}
    </div>
  );
}

/** One-line shadow-mode scoreboard for the admin reports page. Hidden when the feature is off. */
export function WasteAiSummary({ refreshKey }: { refreshKey?: string }) {
  const [data, setData] = useState<null | {
    analysed: number; pending: number; failed: number; skipped: number; reviewed: number;
    verdicts: Record<string, number>; correctRate: number | null;
  }>(null);

  useEffect(() => {
    fetch(`${APP_BASE_PATH}/api/waste-analysis/summary`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((b) => setData(b.success ? b.data : null))
      .catch(() => setData(null));
  }, [refreshKey]);

  if (!data) return null;
  return (
    <div className="bg-violet-500/5 border border-violet-500/30 rounded-xl px-4 py-3 text-xs flex flex-wrap items-center gap-x-5 gap-y-1">
      <span className="flex items-center gap-1.5 font-bold text-violet-200">
        <Bot className="w-4 h-4" /> AI waste segregation
        <span className="rounded-full border border-violet-400/40 px-2 py-0.5 text-[9px] uppercase tracking-wider text-violet-300">Shadow mode · staging</span>
      </span>
      <span className="text-ink-secondary"><b className="text-ink">{data.analysed}</b> analysed</span>
      <span className="text-ink-secondary"><b className="text-ink">{data.reviewed}</b> reviewed by admins</span>
      <span className="text-ink-secondary">
        marked correct: <b className="text-ink">{data.correctRate == null ? '-' : pct(data.correctRate)}</b>
        {data.reviewed > 0 && (
          <span className="text-ink-muted"> ({data.verdicts.CORRECT ?? 0} correct · {data.verdicts.PARTLY_CORRECT ?? 0} partly · {data.verdicts.INCORRECT ?? 0} wrong)</span>
        )}
      </span>
      {(data.failed > 0 || data.pending > 0) && (
        <span className="text-amber-300">{data.pending} pending · {data.failed} failed</span>
      )}
      <span className="text-ink-muted">Open a report&apos;s Action Workflow to see and review its AI result.</span>
    </div>
  );
}
