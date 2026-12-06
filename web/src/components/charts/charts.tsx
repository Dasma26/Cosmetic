'use client';

import { useId, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { cx } from '@/lib/format';

export interface ChartPoint {
  label: string;
  value: number;
  /** Texte affiché dans l'infobulle */
  tooltip?: string;
}

/** Courbe en aire animée, adaptative, avec infobulle au survol ou au toucher */
export function AreaChart({ data, height = 220, className, format }: { data: ChartPoint[]; height?: number; className?: string; format?: (n: number) => string }) {
  const id = useId().replace(/:/g, '');
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = height;
  const pad = { t: 14, r: 10, b: 26, l: 10 };

  const geo = useMemo(() => {
    const max = Math.max(1, ...data.map((d) => d.value));
    const iw = W - pad.l - pad.r;
    const ih = H - pad.t - pad.b;
    const pts = data.map((d, i) => ({ x: pad.l + (data.length <= 1 ? iw / 2 : (i / (data.length - 1)) * iw), y: pad.t + ih - (d.value / max) * ih }));
    // courbe lissée (Catmull-Rom simplifiée)
    let line = '';
    pts.forEach((p, i) => {
      if (i === 0) line = `M${p.x},${p.y}`;
      else {
        const prev = pts[i - 1];
        const cx1 = prev.x + (p.x - prev.x) / 2;
        line += ` C${cx1},${prev.y} ${cx1},${p.y} ${p.x},${p.y}`;
      }
    });
    const area = pts.length ? `${line} L${pts[pts.length - 1].x},${pad.t + ih} L${pts[0].x},${pad.t + ih} Z` : '';
    return { pts, line, area, max, ih };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, H]);

  const onMove = (clientX: number) => {
    const svg = ref.current;
    if (!svg || !data.length) return;
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * W;
    let best = 0;
    let dist = Infinity;
    geo.pts.forEach((p, i) => {
      const d = Math.abs(p.x - x);
      if (d < dist) {
        dist = d;
        best = i;
      }
    });
    setHover(best);
  };

  const labelEvery = Math.max(1, Math.ceil(data.length / 6));
  const active = hover != null ? data[hover] : null;
  const activePt = hover != null ? geo.pts[hover] : null;

  return (
    <div className={cx('relative w-full', className)}>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="w-full touch-pan-y select-none" onMouseMove={(e) => onMove(e.clientX)} onMouseLeave={() => setHover(null)} onTouchStart={(e) => onMove(e.touches[0].clientX)} onTouchMove={(e) => onMove(e.touches[0].clientX)} onTouchEnd={() => setHover(null)} role="img">
        <defs>
          <linearGradient id={`g${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--c-primary)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="var(--c-primary)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((r) => (
          <line key={r} x1={pad.l} x2={W - pad.r} y1={pad.t + geo.ih * r} y2={pad.t + geo.ih * r} stroke="var(--c-line)" strokeDasharray="3 5" />
        ))}
        {geo.area && <motion.path d={geo.area} fill={`url(#g${id})`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8 }} />}
        {geo.line && <motion.path d={geo.line} fill="none" stroke="var(--c-primary)" strokeWidth={2.5} strokeLinecap="round" pathLength={1} strokeDasharray={1} initial={{ strokeDashoffset: 1 }} animate={{ strokeDashoffset: 0 }} transition={{ duration: 1, ease: 'easeOut' }} />}
        {data.map((d, i) =>
          i % labelEvery === 0 ? (
            <text key={i} x={geo.pts[i].x} y={H - 6} textAnchor="middle" fontSize="11" fill="var(--c-muted)">
              {d.label}
            </text>
          ) : null,
        )}
        {activePt && (
          <>
            <line x1={activePt.x} x2={activePt.x} y1={pad.t} y2={pad.t + geo.ih} stroke="var(--c-primary)" strokeOpacity={0.35} />
            <circle cx={activePt.x} cy={activePt.y} r={5} fill="var(--c-surface)" stroke="var(--c-primary)" strokeWidth={2.5} />
          </>
        )}
      </svg>
      {active && activePt && (
        <div className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs shadow-lg" style={{ left: `${Math.min(88, Math.max(12, (activePt.x / W) * 100))}%` }}>
          <p className="text-muted">{active.tooltip ?? active.label}</p>
          <p className="font-semibold">{format ? format(active.value) : active.value}</p>
        </div>
      )}
    </div>
  );
}

/** Barres horizontales animées (classements) */
export function BarList({ items, format }: { items: { key: string; label: string; value: number; sub?: string }[]; format?: (n: number) => string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="space-y-3">
      {items.map((it, i) => (
        <li key={it.key}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-medium">
              <span className="mr-2 text-muted">{i + 1}</span>
              {it.label}
            </span>
            <span className="shrink-0 font-semibold">{format ? format(it.value) : it.value}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-soft">
            <motion.div className="h-full rounded-full bg-primary" initial={{ width: 0 }} animate={{ width: `${(it.value / max) * 100}%` }} transition={{ delay: i * 0.07, duration: 0.7, ease: 'easeOut' }} />
          </div>
          {it.sub && <p className="mt-0.5 text-xs text-muted">{it.sub}</p>}
        </li>
      ))}
    </ul>
  );
}

/** Mini-barres verticales (sparkline) */
export function MiniBars({ values, className }: { values: number[]; className?: string }) {
  const max = Math.max(1, ...values);
  return (
    <div className={cx('flex h-10 items-end gap-0.5', className)}>
      {values.map((v, i) => (
        <motion.span key={i} className="flex-1 rounded-t bg-primary/60" initial={{ height: 0 }} animate={{ height: `${Math.max(4, (v / max) * 100)}%` }} transition={{ delay: i * 0.015 }} />
      ))}
    </div>
  );
}
