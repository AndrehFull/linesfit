'use client';

import { useEffect, useRef, useState } from 'react';
import { formatClock } from '@/lib/format';
import { Icon } from '../ui/Icon';

/** Cronômetro de descanso baseado em timestamp (resiste a troca de aba). */
export function RestTimer({ endsAt, total, onAdd, onSkip, onDone }: { endsAt: number; total: number; onAdd: (s: number) => void; onSkip: () => void; onDone: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const doneRef = useRef(false);
  useEffect(() => {
    doneRef.current = false;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [endsAt]);
  const left = Math.max(0, (endsAt - now) / 1000);
  useEffect(() => {
    if (left <= 0 && !doneRef.current) {
      doneRef.current = true;
      try { navigator.vibrate?.([120, 80, 120]); } catch { /* sem suporte */ }
      onDone();
    }
  }, [left, onDone]);
  const pct = total > 0 ? Math.min(1, left / total) : 0;
  return (
    <div className="rest" role="timer" aria-live="off" aria-label={`Descanso: ${Math.ceil(left)} segundos restantes`}>
      <div className="rest__bar" style={{ transform: `scaleX(${pct})` }} aria-hidden="true" />
      <div className="rest__body">
        <Icon name="timer" />
        <div className="grow">
          <span className="eyebrow">Descanso</span>
          <p className="rest__clock num">{formatClock(left)}</p>
        </div>
        <button type="button" className="btn btn--secondary btn--sm" onClick={() => onAdd(15)}>+15 s</button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={onSkip}>Pular</button>
      </div>
    </div>
  );
}
