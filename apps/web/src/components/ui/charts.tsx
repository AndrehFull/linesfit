'use client';

import { useId } from 'react';
import type { MetricPoint } from '@linesfit/contracts';
import { ema, extent, dayNumber } from '@/lib/series';
import { formatNumber, formatShortDate, clamp } from '@/lib/format';

/* ---------------------------- Sparkline ---------------------------- */

/** Linha de dado real: sem pontos → nada é desenhado. */
export function Sparkline({ values, width = 120, height = 36, color = 'var(--cyan)', label, area = true }: {
  values: number[]; width?: number; height?: number; color?: string; label: string; area?: boolean;
}) {
  const gid = useId().replace(/:/g, '');
  if (values.length < 2) return <span className="tiny faint">{values.length ? 'Poucos dados' : 'Sem dados'}</span>;
  const [lo, hi] = extent(values);
  const pad = 3;
  const pts = values.map((v, i) => [pad + (i / (values.length - 1)) * (width - pad * 2), pad + (1 - (v - lo) / (hi - lo)) * (height - pad * 2)] as const);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1]!;
  return (
    <svg className="sparkline" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} style={{ color }}>
      <defs>
        <linearGradient id={`sg${gid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity="0.25" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      {area ? <path className="area" d={`${d} L${last[0].toFixed(1)} ${height} L${pts[0]![0].toFixed(1)} ${height} Z`} fill={`url(#sg${gid})`} /> : null}
      <path className="line" d={d} stroke="currentColor" />
      <circle cx={last[0]} cy={last[1]} r={3} fill="currentColor" />
    </svg>
  );
}

/* ---------------------------- Ring ---------------------------- */

export function Ring({ value, max, size = 120, stroke = 10, color = 'var(--cyan)', children, label }: {
  value: number; max: number; size?: number; stroke?: number; color?: string; children?: React.ReactNode; label: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = max > 0 ? clamp(value / max, 0, 1) : 0;
  const over = max > 0 && value > max * 1.1;
  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle className="ring__track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
        <circle
          className="ring__value"
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={over ? 'var(--amber)' : color}
          style={{ color: over ? 'var(--amber)' : color }}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
        />
      </svg>
      <div className="ring__label">{children}</div>
    </div>
  );
}

/** Anéis concêntricos de macros (kcal externo, proteína, carbo, gordura). */
export function MacroRings({ totals, targets, size = 156 }: {
  totals: { energyKcal: number; proteinGrams: number; carbohydrateGrams: number; fatGrams: number };
  targets: { energyKcal: number; proteinGrams: number; carbohydrateGrams: number; fatGrams: number } | null;
  size?: number;
}) {
  const rings = [
    { v: totals.energyKcal, m: targets?.energyKcal ?? 0, color: 'var(--cyan)' },
    { v: totals.proteinGrams, m: targets?.proteinGrams ?? 0, color: 'var(--green)' },
    { v: totals.carbohydrateGrams, m: targets?.carbohydrateGrams ?? 0, color: 'var(--violet)' },
    { v: totals.fatGrams, m: targets?.fatGrams ?? 0, color: 'var(--amber)' },
  ];
  const stroke = 8;
  const gap = 4;
  const label = targets
    ? `Energia ${Math.round(totals.energyKcal)} de ${targets.energyKcal} kcal; proteína ${Math.round(totals.proteinGrams)} de ${targets.proteinGrams} g; carboidratos ${Math.round(totals.carbohydrateGrams)} de ${targets.carbohydrateGrams} g; gordura ${Math.round(totals.fatGrams)} de ${targets.fatGrams} g.`
    : `Energia ${Math.round(totals.energyKcal)} kcal, sem meta definida.`;
  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        {rings.map((ring, i) => {
          const r = size / 2 - stroke / 2 - i * (stroke + gap);
          const c = 2 * Math.PI * r;
          const pct = ring.m > 0 ? clamp(ring.v / ring.m, 0, 1) : 0;
          return (
            <g key={i}>
              <circle className="ring__track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
              <circle className="ring__value" cx={size / 2} cy={size / 2} r={r} fill="none" stroke={ring.color} style={{ color: ring.color }} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} />
            </g>
          );
        })}
      </svg>
      <div className="ring__label">
        <span className="num" style={{ fontSize: 24, fontWeight: 600 }}>{formatNumber(Math.round(totals.energyKcal), 0)}</span>
        <span className="tiny faint mono">{targets ? `de ${formatNumber(targets.energyKcal, 0)} kcal` : 'kcal'}</span>
      </div>
    </div>
  );
}

export function MacroBars({ totals, targets }: {
  totals: { proteinGrams: number; carbohydrateGrams: number; fatGrams: number };
  targets: { proteinGrams: number; carbohydrateGrams: number; fatGrams: number } | null;
}) {
  const rows = [
    { label: 'Proteína', v: totals.proteinGrams, m: targets?.proteinGrams, color: 'var(--green)' },
    { label: 'Carboidratos', v: totals.carbohydrateGrams, m: targets?.carbohydrateGrams, color: 'var(--violet)' },
    { label: 'Gordura', v: totals.fatGrams, m: targets?.fatGrams, color: 'var(--amber)' },
  ];
  return (
    <div className="macro-bars">
      {rows.map((r) => (
        <div key={r.label}>
          <div className="macro-bar__head">
            <span className="muted">{r.label}</span>
            <span className="num">{formatNumber(Math.round(r.v), 0)}{r.m ? <span className="faint"> / {r.m} g</span> : ' g'}</span>
          </div>
          <div className="macro-bar__track" aria-hidden="true">
            <div className="macro-bar__fill" style={{ width: `${r.m ? clamp((r.v / r.m) * 100, 0, 100) : 0}%`, color: r.color }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------------------------- Gráfico de peso ---------------------------- */

/** Pontos reais (pesagens) + linha de tendência EMA. Lacunas não são preenchidas por pontos falsos. */
export function WeightChart({ points, height = 180 }: { points: MetricPoint[]; height?: number }) {
  const gid = useId().replace(/:/g, '');
  if (points.length < 2) return null;
  const W = 340;
  const H = height;
  const padL = 34;
  const padR = 10;
  const padT = 12;
  const padB = 24;
  const xs = points.map((p) => dayNumber(p.date));
  const values = points.map((p) => p.value);
  const trend = ema(values, 0.3);
  const [lo0, hi0] = extent([...values, ...trend]);
  const lo = Math.floor(lo0 - 0.3);
  const hi = Math.ceil(hi0 + 0.3);
  const x0 = xs[0]!;
  const x1 = xs[xs.length - 1]!;
  const sx = (x: number) => padL + ((x - x0) / Math.max(1, x1 - x0)) * (W - padL - padR);
  const sy = (v: number) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
  const trendPath = trend.map((v, i) => `${i ? 'L' : 'M'}${sx(xs[i]!).toFixed(1)} ${sy(v).toFixed(1)}`).join(' ');
  const ticks = [lo, (lo + hi) / 2, hi];
  const first = points[0]!;
  const last = points[points.length - 1]!;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Peso de ${formatNumber(first.value)} kg em ${formatShortDate(first.date)} para ${formatNumber(last.value)} kg em ${formatShortDate(last.date)}; tendência ${formatNumber(trend[trend.length - 1]!)} kg.`}>
      <defs>
        <linearGradient id={`wg${gid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8B7CFF" stopOpacity="0.28" />
          <stop offset="1" stopColor="#8B7CFF" stopOpacity="0" />
        </linearGradient>
      </defs>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={padL} x2={W - padR} y1={sy(t)} y2={sy(t)} stroke="rgba(120,200,255,0.08)" />
          <text x={padL - 6} y={sy(t) + 4} textAnchor="end" fontSize="11" fill="#7f90a6" fontFamily="var(--font-mono)">{formatNumber(t, 1)}</text>
        </g>
      ))}
      <text x={padL} y={H - 6} fontSize="11" fill="#7f90a6" fontFamily="var(--font-mono)">{formatShortDate(first.date)}</text>
      <text x={W - padR} y={H - 6} fontSize="11" fill="#7f90a6" textAnchor="end" fontFamily="var(--font-mono)">{formatShortDate(last.date)}</text>
      <path d={`${trendPath} L${sx(x1).toFixed(1)} ${H - padB} L${sx(x0).toFixed(1)} ${H - padB} Z`} fill={`url(#wg${gid})`} />
      <path d={trendPath} fill="none" stroke="#8B7CFF" strokeWidth={2} strokeLinecap="round" style={{ filter: 'drop-shadow(0 0 4px rgba(139,124,255,.6))' }} />
      {points.map((p, i) => (
        <circle key={`${p.date}-${i}`} cx={sx(xs[i]!)} cy={sy(p.value)} r={2.6} fill="#05070D" stroke="#3DE0FF" strokeWidth={1.4} />
      ))}
    </svg>
  );
}
