'use client';

import { useState } from 'react';
import type { CheckInRequest, PainLocation } from '@linesfit/contracts';
import { painLocationSchema } from '@linesfit/contracts';
import { PAIN_LABEL } from '@/lib/labels';
import { friendlyError } from '@/lib/api/errors';
import { Button, Card, CardHead } from '../ui/primitives';
import { ChipGroup, ScaleInput } from '../ui/inputs';
import { Icon } from '../ui/Icon';

/** Check-in diário rápido: sono, energia, dor muscular (+ estresse e dores opcionais). */
export function CheckInCard({ onSubmit }: { onSubmit: (body: CheckInRequest) => Promise<unknown> }) {
  const [sleepQuality, setSleep] = useState<number | null>(null);
  const [energy, setEnergy] = useState<number | null>(null);
  const [soreness, setSoreness] = useState<number | null>(null);
  const [stress, setStress] = useState<number>(3);
  const [pain, setPain] = useState<PainLocation[]>([]);
  const [hasPain, setHasPain] = useState(false);
  const [more, setMore] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const ready = sleepQuality !== null && energy !== null && soreness !== null && (!hasPain || pain.length > 0);

  const submit = async () => {
    if (!ready) return;
    setPending(true);
    setError(null);
    try {
      await onSubmit({ sleepQuality: sleepQuality!, energy: energy!, soreness: soreness!, stress, painLocations: hasPain ? pain : [], notes: '' });
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  };

  return (
    <Card tone="accent" aria-label="Check-in diário">
      <CardHead eyebrow="Check-in · 30 s" title="Como você acordou hoje?" sub="O coach ajusta o treino do dia com base nisso." action={<span className="icon-box"><Icon name="heart" /></span>} />
      <div className="stack">
        <ScaleInput label="Qualidade do sono" low="Péssimo" high="Ótimo" value={sleepQuality} onChange={setSleep} />
        <ScaleInput label="Energia" low="Baixa" high="Alta" value={energy} onChange={setEnergy} />
        <ScaleInput label="Dor muscular" low="Nenhuma" high="Muita" value={soreness} onChange={setSoreness} />
        <div className="stack-sm">
          <span className="field__label">Alguma dor articular ou lesão?</span>
          <div className="chips" role="group" aria-label="Dor articular">
            <button type="button" className="chip chip--sm" aria-pressed={!hasPain} onClick={() => { setHasPain(false); setPain([]); }}>Sem dor</button>
            <button type="button" className="chip chip--sm" aria-pressed={hasPain} onClick={() => setHasPain(true)}>Sim, senti dor</button>
          </div>
          {hasPain ? (
            <ChipGroup size="sm" multiple label="Locais de dor" value={pain} onChange={setPain} options={painLocationSchema.options.map((p) => ({ value: p, label: PAIN_LABEL[p] }))} />
          ) : null}
        </div>
        {more ? (
          <ScaleInput label="Estresse" low="Calmo" high="Muito" value={stress} onChange={setStress} />
        ) : (
          <button type="button" className="btn btn--ghost btn--sm" style={{ alignSelf: 'flex-start' }} onClick={() => setMore(true)}>+ Estresse</button>
        )}
        {error ? <p className="field__error" role="alert">{friendlyError(error)}</p> : null}
        <Button variant="primary" block onClick={submit} disabled={!ready} loading={pending} icon="check">Enviar check-in</Button>
      </div>
    </Card>
  );
}
