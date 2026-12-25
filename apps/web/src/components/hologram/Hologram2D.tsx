'use client';

import type { MuscleGroup, MuscleState } from '@linesfit/contracts';
import type { BodyProportions } from '@/lib/body-proportions';
import { MUSCLE_LABEL } from '@/lib/labels';
import { muscleVisual } from '@/lib/muscles';

/**
 * Fallback 2D (sem WebGL): silhueta frontal/costas em SVG, proporcional às medidas,
 * com regiões clicáveis coloridas pelo estado.
 */
export function Hologram2D({ p, muscles, selected, onSelect }: { p: BodyProportions; muscles: MuscleState[]; selected: MuscleGroup | null; onSelect: (m: MuscleGroup | null) => void }) {
  const S = 200; // px por unidade
  const W = 2 * 0.62 * S;
  const H = p.height * S + 20;
  const X = (x: number) => W / 2 + x * S;
  const Y = (y: number) => H - 10 - y * S;
  const color = (m: MuscleGroup) => muscleVisual(muscles.find((x) => x.muscle === m)?.state);
  const region = (m: MuscleGroup, shapes: Array<{ cx: number; cy: number; rx: number; ry: number }>, view: 'front' | 'back', offset: number) => {
    const v = color(m);
    const sel = selected === m;
    return (
      <g
        key={`${m}-${view}`}
        role="button"
        tabIndex={0}
        aria-label={`${MUSCLE_LABEL[m]}${sel ? ' (selecionado)' : ''}`}
        aria-pressed={sel}
        onClick={() => onSelect(sel ? null : m)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(sel ? null : m); } }}
        style={{ cursor: 'pointer' }}
      >
        {shapes.map((s, i) => (
          <ellipse key={i} cx={X(s.cx) + offset} cy={Y(s.cy)} rx={s.rx * S} ry={s.ry * S} fill={v.color} fillOpacity={0.18 + v.intensity * 0.35 + (sel ? 0.25 : 0)} stroke={v.color} strokeOpacity={sel ? 1 : 0.6} strokeWidth={sel ? 2 : 1}>
            {v.pulse ? <animate attributeName="fill-opacity" values="0.35;0.75;0.35" dur="1.6s" repeatCount="indefinite" /> : null}
          </ellipse>
        ))}
      </g>
    );
  };
  const y = p.y;
  const silhouette = (offset: number) => (
    <g stroke="#3DE0FF" strokeOpacity={0.55} fill="rgba(61,224,255,0.05)" strokeWidth={1.2}>
      <ellipse cx={X(0) + offset} cy={Y(y.crown - p.headR)} rx={p.headR * 0.85 * S} ry={p.headR * 1.08 * S} />
      <path d={`M${X(-p.neckR) + offset} ${Y(y.chin)} L${X(-p.neckR) + offset} ${Y(y.shoulder)} L${X(-p.shoulderX - p.deltoidR) + offset} ${Y(y.shoulder - 0.03)} L${X(-p.chest.rx) + offset} ${Y(y.chest)} L${X(-p.waist.rx) + offset} ${Y(y.waist)} L${X(-p.hip.rx) + offset} ${Y(y.hip)} L${X(-p.legX - p.thighR) + offset} ${Y(y.crotch)} L${X(-p.legX - p.kneeR) + offset} ${Y(y.knee)} L${X(-p.legX - p.calfR) + offset} ${Y(y.knee - 0.12)} L${X(-p.legX - p.ankleR) + offset} ${Y(y.ankle)} L${X(-p.legX + p.ankleR) + offset} ${Y(0)} L${X(0) + offset} ${Y(y.crotch)} L${X(p.legX - p.ankleR) + offset} ${Y(0)} L${X(p.legX + p.ankleR) + offset} ${Y(y.ankle)} L${X(p.legX + p.calfR) + offset} ${Y(y.knee - 0.12)} L${X(p.legX + p.kneeR) + offset} ${Y(y.knee)} L${X(p.legX + p.thighR) + offset} ${Y(y.crotch)} L${X(p.hip.rx) + offset} ${Y(y.hip)} L${X(p.waist.rx) + offset} ${Y(y.waist)} L${X(p.chest.rx) + offset} ${Y(y.chest)} L${X(p.shoulderX + p.deltoidR) + offset} ${Y(y.shoulder - 0.03)} L${X(p.neckR) + offset} ${Y(y.shoulder)} L${X(p.neckR) + offset} ${Y(y.chin)} Z`} strokeLinejoin="round" />
    </g>
  );
  const half = W / 2 - 10;
  const fx = -half / 2; // deslocamento para a vista frontal (esquerda)
  const bx = half / 2;
  const armX = p.shoulderX + p.upperArmR;
  return (
    <svg viewBox={`${-half / 2 - 10} 0 ${W + half} ${H}`} width="100%" height="100%" className="holo2d">
      {silhouette(fx)}
      {silhouette(bx)}
      {region('shoulders', [{ cx: -p.shoulderX, cy: y.shoulder - 0.02, rx: p.deltoidR, ry: p.deltoidR }, { cx: p.shoulderX, cy: y.shoulder - 0.02, rx: p.deltoidR, ry: p.deltoidR }], 'front', fx)}
      {region('chest', [{ cx: -p.chest.rx * 0.45, cy: y.chest + 0.02, rx: p.chest.rx * 0.42, ry: 0.07 }, { cx: p.chest.rx * 0.45, cy: y.chest + 0.02, rx: p.chest.rx * 0.42, ry: 0.07 }], 'front', fx)}
      {region('core', [{ cx: 0, cy: (y.waist + y.chest) / 2 - 0.03, rx: p.waist.rx * 0.55, ry: 0.13 }], 'front', fx)}
      {region('biceps', [{ cx: -armX - 0.02, cy: y.shoulder - 0.17, rx: p.upperArmR, ry: 0.08 }, { cx: armX + 0.02, cy: y.shoulder - 0.17, rx: p.upperArmR, ry: 0.08 }], 'front', fx)}
      {region('forearms', [{ cx: -armX - 0.07, cy: y.shoulder - 0.45, rx: p.forearmR, ry: 0.1 }, { cx: armX + 0.07, cy: y.shoulder - 0.45, rx: p.forearmR, ry: 0.1 }], 'front', fx)}
      {region('quads', [{ cx: -p.legX, cy: (y.crotch + y.knee) / 2, rx: p.thighR * 0.85, ry: 0.17 }, { cx: p.legX, cy: (y.crotch + y.knee) / 2, rx: p.thighR * 0.85, ry: 0.17 }], 'front', fx)}
      {region('back', [{ cx: -p.chest.rx * 0.45, cy: y.chest - 0.01, rx: p.chest.rx * 0.5, ry: 0.15 }, { cx: p.chest.rx * 0.45, cy: y.chest - 0.01, rx: p.chest.rx * 0.5, ry: 0.15 }], 'back', bx)}
      {region('triceps', [{ cx: -armX - 0.02, cy: y.shoulder - 0.17, rx: p.upperArmR, ry: 0.08 }, { cx: armX + 0.02, cy: y.shoulder - 0.17, rx: p.upperArmR, ry: 0.08 }], 'back', bx)}
      {region('glutes', [{ cx: -p.hip.rx * 0.42, cy: y.hip - 0.03, rx: p.hip.rx * 0.45, ry: 0.09 }, { cx: p.hip.rx * 0.42, cy: y.hip - 0.03, rx: p.hip.rx * 0.45, ry: 0.09 }], 'back', bx)}
      {region('hamstrings', [{ cx: -p.legX, cy: (y.crotch + y.knee) / 2 - 0.02, rx: p.thighR * 0.75, ry: 0.15 }, { cx: p.legX, cy: (y.crotch + y.knee) / 2 - 0.02, rx: p.thighR * 0.75, ry: 0.15 }], 'back', bx)}
      {region('calves', [{ cx: -p.legX, cy: y.knee - 0.1, rx: p.calfR * 0.85, ry: 0.09 }, { cx: p.legX, cy: y.knee - 0.1, rx: p.calfR * 0.85, ry: 0.09 }], 'back', bx)}
      <text x={X(0) + fx} y={H - 1} textAnchor="middle" fontSize="11" fill="#7f90a6" fontFamily="var(--font-mono)">FRENTE</text>
      <text x={X(0) + bx} y={H - 1} textAnchor="middle" fontSize="11" fill="#7f90a6" fontFamily="var(--font-mono)">COSTAS</text>
    </svg>
  );
}
