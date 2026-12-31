'use client';

import dynamic from 'next/dynamic';
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { BodyInsights, BodySnapshot, MuscleGroup } from '@linesfit/contracts';
import { MUSCLE_GROUPS } from '@linesfit/contracts';
import { deriveProportions, lerpProportions, lerpSnapshot } from '@/lib/body-proportions';
import { formatKg, formatShortDate } from '@/lib/format';
import { MUSCLE_LABEL, MUSCLE_STATE_LABEL } from '@/lib/labels';
import { musclesSummary, muscleVisual } from '@/lib/muscles';
import { helixLook } from './looks';
import { Hologram2D } from './Hologram2D';

const HologramCanvas = dynamic(() => import('./HologramCanvas'), {
  ssr: false,
  loading: () => <HoloSkeleton />,
});

function HoloSkeleton() {
  return (
    <div className="holo__loading" role="status">
      <div className="holo__loading-body" aria-hidden="true" />
      <span className="eyebrow">Montando holograma…</span>
    </div>
  );
}

export function hasWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

class GLBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return reduced;
}

function useInView<T extends Element>(): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setInView(!!e?.isIntersecting), { rootMargin: '80px' });
    io.observe(el);
    const onVis = () => { if (document.hidden) setInView(false); };
    document.addEventListener('visibilitychange', onVis);
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', onVis); };
  }, []);
  return [ref, inView];
}

export function Hologram({ insights, selected, onSelect, at = null, onClearAt }: { /** forma de uma data da linha do tempo */ at?: BodySnapshot | null; onClearAt?: () => void; insights: BodyInsights; selected: MuscleGroup | null; onSelect: (m: MuscleGroup | null) => void }) {
  const reduced = useReducedMotion();
  const [stageRef, inView] = useInView<HTMLDivElement>();
  const [gl, setGl] = useState<boolean | null>(null);
  useEffect(() => setGl(hasWebGL()), []);

  const { first, current, sex } = insights;
  const canCompare = !!first && !!current && first.date !== current.date;
  const [t, setT] = useState(1);

  const pFirst = useMemo(() => (first ? deriveProportions(first, sex) : null), [first, sex]);
  const pCurrent = useMemo(() => (current ? deriveProportions(current, sex) : pFirst), [current, sex, pFirst]);
  const proportions = useMemo(() => {
    if (at) return deriveProportions(at, sex);
    if (pFirst && pCurrent && canCompare) return lerpProportions(pFirst, pCurrent, t);
    return pCurrent ?? deriveProportions({ heightCm: 175, weightKg: 75, measurements: {} }, sex);
  }, [at, pFirst, pCurrent, canCompare, t, sex]);
  const snap = canCompare && first && current ? lerpSnapshot(first, current, t, sex) : null;

  const summary = musclesSummary(insights.muscles);
  const stage = gl === null ? <HoloSkeleton /> : gl ? (
    <GLBoundary fallback={<Hologram2D p={proportions} muscles={insights.muscles} selected={selected} onSelect={onSelect} />}>
      <HologramCanvas proportions={proportions} sex={sex} muscles={insights.muscles} lines={insights.lines} selected={selected} onSelect={onSelect} reducedMotion={reduced} active={inView} />
    </GLBoundary>
  ) : (
    <Hologram2D p={proportions} muscles={insights.muscles} selected={selected} onSelect={onSelect} />
  );

  return (
    <div className="holo">
      <div ref={stageRef} className="holo__stage" role="img" aria-label={summary}>
        <div className="holo__hud holo__hud--tl" aria-hidden="true">
          <b>{at ? formatKg(at.weightKg) : snap ? formatKg(snap.weightKg) : current ? formatKg(current.weightKg) : '—'}</b>
          <span>{current ? `${current.heightCm} cm` : ''}</span>
          {current?.estimatedKeys.length ? <span>medidas pela foto: {current.estimatedKeys.length}</span> : null}
        </div>
        <div className="holo__hud holo__hud--tr" aria-hidden="true">
          <span>{at ? 'Seu corpo em' : 'Última medição'}</span>
          <span>{at ? formatShortDate(at.date) : current ? formatShortDate(current.date) : '—'}</span>
        </div>
        {stage}
      </div>

      <div className="holo__legend" aria-hidden="true">
        {insights.lines.map((l) => {
          const v = helixLook(l);
          const arrow = l.trend === 'up' ? '↑' : l.trend === 'down' ? '↓' : l.trend === 'flat' ? '→' : '';
          return (
            <span key={l.id} className={`holo__legend-item${v.visible ? '' : ' holo__legend-item--empty'}`}>
              <i style={{ background: v.visible ? v.color : 'transparent', borderColor: v.color }} />{l.label}
              {arrow ? <b className={v.alert ? 'holo__legend-alert' : undefined}>{arrow}</b> : null}
              {!v.visible ? <small>sem dados</small> : null}
            </span>
          );
        })}
      </div>

      {at ? (
        <div className="holo__compare row-between">
          <span className="small">Forma de {formatShortDate(at.date)}</span>
          <button type="button" className="btn btn--secondary btn--sm" onClick={onClearAt}>Voltar para hoje</button>
        </div>
      ) : canCompare && first && current ? (
        <div className="holo__compare">
          <label htmlFor="holo-t" className="row-between small">
            <span className="mono faint">{formatShortDate(first.date)} · primeira medição</span>
            <span className="mono text-cyan">hoje · {formatShortDate(current.date)}</span>
          </label>
          <input
            id="holo-t"
            className="range"
            type="range"
            min={0}
            max={100}
            value={Math.round(t * 100)}
            onChange={(e) => setT(Number(e.target.value) / 100)}
            aria-valuetext={t === 1 ? 'Hoje' : t === 0 ? 'Primeira medição' : `${Math.round(t * 100)}% entre a primeira medição e hoje`}
          />
        </div>
      ) : null}

      <div className="holo__muscles" role="radiogroup" aria-label="Selecionar região muscular">
        {MUSCLE_GROUPS.map((m) => {
          const st = insights.muscles.find((x) => x.muscle === m);
          const v = muscleVisual(st?.state);
          return (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={selected === m}
              className="holo__chip"
              style={{ ['--c' as string]: v.color }}
              onClick={() => onSelect(selected === m ? null : m)}
              title={st ? MUSCLE_STATE_LABEL[st.state] : undefined}
            >
              <i aria-hidden="true" className={v.pulse ? 'pulse' : undefined} />
              {MUSCLE_LABEL[m]}
              <span className="sr-only">: {st ? MUSCLE_STATE_LABEL[st.state] : 'sem dados'}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
