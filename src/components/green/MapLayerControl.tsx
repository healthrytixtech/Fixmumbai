'use client';

import React, { useState } from 'react';
import type { LayerVisibilityState } from '@/lib/green/types';
import { Layers, ChevronDown, ChevronUp } from 'lucide-react';

export interface MapLayerControlProps {
  layerVisibility: LayerVisibilityState;
  onToggleLayer: (layer: keyof LayerVisibilityState) => void;
  onSetBasemap: (mode: 'light' | 'satellite') => void;
  onOpenMobileLayers?: () => void;
}

interface ToggleRowProps {
  dot?: string;
  icon?: React.ReactNode;
  label: string;
  sublabel?: string;
  checked: boolean;
  onChange: () => void;
}

export function ToggleRow({ dot, icon, label, sublabel, checked, onChange }: ToggleRowProps) {
  return (
    <label className="flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-surface-subtle cursor-pointer transition-colors select-none group min-h-[44px]">
      <div className="flex items-center gap-2.5 min-w-0">
        {dot && (
          <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: dot }} />
        )}
        {icon && <span className="flex-shrink-0">{icon}</span>}
        <div className="min-w-0">
          <span className="font-bold text-ink text-[12px] leading-tight block">{label}</span>
          {sublabel && (
            <span className="text-[10px] text-ink-muted font-medium leading-tight block">{sublabel}</span>
          )}
        </div>
      </div>
      {/* Custom toggle switch */}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={onChange}
        className={`relative flex-shrink-0 w-9 h-5 rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-jade-400 focus:ring-offset-1 ${
          checked ? 'bg-jade-600' : 'bg-hairline'
        }`}
        style={{ height: '20px', width: '36px' }}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${
            checked ? 'translate-x-4' : 'translate-x-0'
          }`}
          style={{ width: '16px', height: '16px' }}
        />
      </button>
    </label>
  );
}

export function MapLayerControlContent({
  layerVisibility,
  onToggleLayer,
  onSetBasemap,
}: MapLayerControlProps) {
  return (
    <div className="space-y-4">
      {/* ── Basemap ── */}
      <div>
        <p className="text-[10px] font-black text-ink-muted uppercase tracking-widest mb-1.5 px-1">
          Basemap Mode
        </p>
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-surface-subtle/90 rounded-xl">
          <button
            onClick={() => onSetBasemap('light')}
            className={`py-2 px-3 rounded-lg font-bold text-xs transition-all flex items-center justify-center gap-1.5 ${
              layerVisibility.basemap === 'light'
                ? 'bg-surface-card text-ink shadow-sm border border-hairline/80'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            ☀️ <span>Light</span>
          </button>
          <button
            onClick={() => onSetBasemap('satellite')}
            className={`py-2 px-3 rounded-lg font-bold text-xs transition-all flex items-center justify-center gap-1.5 ${
              layerVisibility.basemap === 'satellite'
                ? 'bg-surface-subtle text-ink shadow-sm'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            🛰 <span>Satellite</span>
          </button>
        </div>
      </div>

      {/* ── Overlays ── */}
      <div>
        <p className="text-[10px] font-black text-ink-muted uppercase tracking-widest mb-1 px-1">
          Map Features &amp; Overlays
        </p>
        <div className="space-y-1 bg-surface-subtle/70 p-1.5 rounded-xl border border-hairline">
          <ToggleRow
            dot="#1F7A5C"
            label="Green Spaces"
            sublabel="Parks, Gardens & Reserves"
            checked={layerVisibility.greenSpaces}
            onChange={() => onToggleLayer('greenSpaces')}
          />
          <ToggleRow
            dot="#D97706"
            label="BMC Nurseries"
            sublabel="Handbook verified municipal nurseries"
            checked={layerVisibility.nurseries}
            onChange={() => onToggleLayer('nurseries')}
          />
        </div>
      </div>

      {/* ── Analysis Grid ── */}
      <div>
        <p className="text-[10px] font-black text-ink-muted uppercase tracking-widest mb-1 px-1">
          Spatial Intelligence
        </p>
        <div className="space-y-1 bg-surface-subtle/70 p-1.5 rounded-xl border border-hairline">
          <ToggleRow
            icon={
              <span className="text-jade-600 text-sm leading-none font-black">⬡</span>
            }
            label="100m Hex Grid"
            sublabel="Canopy cover analysis (Turf.js)"
            checked={layerVisibility.hexGrid}
            onChange={() => onToggleLayer('hexGrid')}
          />
        </div>
      </div>
    </div>
  );
}

export default function MapLayerControl({
  layerVisibility,
  onToggleLayer,
  onSetBasemap,
  onOpenMobileLayers,
}: MapLayerControlProps) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      {/* Mobile compact floating layer button (sm:hidden) */}
      <div className="sm:hidden absolute top-3 right-3 z-[1000]">
        <button
          onClick={() => {
            if (onOpenMobileLayers) {
              onOpenMobileLayers();
            } else {
              setIsOpen(!isOpen);
            }
          }}
          className="w-10 h-10 rounded-2xl bg-surface-card/95 backdrop-blur-md border border-hairline/90 shadow-[0_4px_16px_rgba(0,0,0,0.12)] flex items-center justify-center text-ink hover:text-jade-700 active:scale-95 transition-all"
          aria-label="Open map layers"
          title="Map Layers"
        >
          <Layers className="w-4 h-4 text-jade-700" />
        </button>
      </div>

      {/* Desktop floating dropdown control (hidden sm:block) */}
      <div className="hidden sm:block absolute top-3.5 right-3.5 z-[1000] font-sans">
        <div
          className="bg-surface-card/97 backdrop-blur-md rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.10)] border border-hairline/80 overflow-hidden transition-all duration-200"
          style={{ minWidth: '220px' }}
        >
          {/* Header toggle */}
          <button
            onClick={() => setIsOpen(!isOpen)}
            className="flex items-center justify-between w-full px-3.5 py-2.5 text-xs font-black text-ink hover:bg-surface-subtle/80 transition-colors gap-2"
            aria-expanded={isOpen}
            aria-label="Toggle map layers"
          >
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-lg bg-jade-700 text-white flex items-center justify-center shadow-sm">
                <Layers className="w-3.5 h-3.5" />
              </div>
              <span className="tracking-tight text-[12px]">Map Layers &amp; Grid</span>
            </div>
            {isOpen ? (
              <ChevronUp className="w-3.5 h-3.5 text-ink-muted" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-ink-muted" />
            )}
          </button>

          {/* Panel body */}
          {isOpen && (
            <div className="px-3 pb-3 pt-2 border-t border-hairline">
              <MapLayerControlContent
                layerVisibility={layerVisibility}
                onToggleLayer={onToggleLayer}
                onSetBasemap={onSetBasemap}
              />
            </div>
          )}
        </div>
      </div>
    </>
  );
}

