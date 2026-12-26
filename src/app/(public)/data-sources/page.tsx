import React from 'react';
import { db } from '@/lib/db';
import { Database, ExternalLink, ShieldCheck, CheckCircle2 } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function DataSourcesPage() {
  const dataSources = await db.dataSource.findMany({
    orderBy: { name: 'asc' }
  });

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="border-b border-hairline pb-6">
        <div className="text-jade-400 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
          <Database className="w-4 h-4" /> Data Transparency & Governance
        </div>
        <h1 className="text-3xl font-black text-ink mt-1">Official Government Data Sources</h1>
        <p className="text-xs sm:text-sm text-ink-muted mt-1">
          PriSEHAT-Pulse uses verified government sources as the primary source of truth for administrative and electoral data.
        </p>
      </div>

      <div className="space-y-6">
        {dataSources.map(ds => (
          <div key={ds.id} className="bg-surface-card p-6 rounded-2xl border border-hairline space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-lg font-bold text-ink">{ds.name}</h3>
                <div className="text-xs text-jade-400 font-medium">{ds.organization}</div>
              </div>
              <a
                href={ds.url}
                target="_blank"
                rel="noopener noreferrer"
                className="bg-surface-subtle hover:bg-surface-subtle text-xs font-semibold px-3 py-2 rounded-lg border border-hairline text-ink-secondary flex items-center gap-1.5 shrink-0"
              >
                Official Source <ExternalLink className="w-3.5 h-3.5 text-ink-muted" />
              </a>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-surface-subtle p-3 rounded-xl border border-hairline/80">
              <div>
                <span className="text-ink-muted text-[10px] block">DATA TYPE</span>
                <span className="font-semibold text-ink-secondary">{ds.dataType}</span>
              </div>
              <div>
                <span className="text-ink-muted text-[10px] block">DATA VERSION</span>
                <span className="font-mono text-jade-400 font-bold">{ds.version}</span>
              </div>
              <div>
                <span className="text-ink-muted text-[10px] block">LAST VERIFIED DATE</span>
                <span className="font-mono text-ink-secondary">{ds.lastVerified}</span>
              </div>
            </div>

            {ds.notes && (
              <p className="text-xs text-ink-muted leading-relaxed italic border-t border-hairline/60 pt-2">
                &quot;{ds.notes}&quot;
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
