'use client';

import { useEffect, useState } from 'react';
import type { LoadSuggestion, LogSetRequest, PlanExercise, WorkoutSet } from '@linesfit/contracts';
import { formatKg, formatRepRange } from '@/lib/format';
import { friendlyError } from '@/lib/api/errors';
import { Button } from '../ui/primitives';
import { NumberStepper } from '../ui/inputs';

const RPE_OPTIONS = [6, 7, 8, 9, 10];

/** Registro de uma série: carga, repetições e RPE com controles grandes. */
export function SetLogger({ exercise, setNumber, suggestion, previous, loadStep = 2.5, bodyweight, onLog }: {
  exercise: PlanExercise;
  setNumber: number;
  suggestion?: LoadSuggestion | undefined;
  /** última série registrada deste exercício neste treino */
  previous?: WorkoutSet | undefined;
  loadStep?: number;
  bodyweight?: boolean;
  onLog: (body: LogSetRequest) => Promise<unknown>;
}) {
  const initialLoad = previous?.loadKg ?? suggestion?.loadKg ?? null;
  const initialReps = previous?.repetitions ?? suggestion?.repTarget ?? exercise.repMin;
  const [load, setLoad] = useState<number | null>(initialLoad);
  const [reps, setReps] = useState<number | null>(initialReps);
  const [rpe, setRpe] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // novo exercício/série → reinicia com sugestões
  useEffect(() => {
    setLoad(previous?.loadKg ?? suggestion?.loadKg ?? null);
    setReps(previous?.repetitions ?? suggestion?.repTarget ?? exercise.repMin);
    setRpe(null);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercise.exerciseId, setNumber]);

  const total = exercise.sets;
  const extra = setNumber > total;
  const canLog = reps !== null && reps >= 0 && !pending;

  const submit = async () => {
    if (reps === null) return;
    setPending(true);
    setError(null);
    try {
      await onLog({ exerciseId: exercise.exerciseId, setNumber, loadKg: bodyweight ? null : load, repetitions: Math.round(reps), rpe });
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="set-logger" aria-label={`Registrar série ${setNumber} de ${exercise.name}`}>
      <div className="row-between">
        <span className="eyebrow">Série {setNumber}{extra ? ' (extra)' : ` de ${total}`}</span>
        <span className="mono tiny faint">alvo {formatRepRange(exercise.repMin, exercise.repMax)} reps</span>
      </div>
      <div className={bodyweight ? 'set-logger__grid set-logger__grid--single' : 'set-logger__grid'}>
        {bodyweight ? null : (
          <NumberStepper label="Carga" unit="kg" value={load} onChange={setLoad} step={loadStep} min={0} max={1000} decimals={1} />
        )}
        <NumberStepper label="Repetições" unit="reps" value={reps} onChange={(v) => setReps(v === null ? null : Math.round(v))} step={1} min={0} max={100} decimals={0} />
      </div>
      <div className="stack-sm">
        <span className="field__label" id={`rpe-${exercise.exerciseId}`}>Esforço (RPE) <span className="faint">— opcional</span></span>
        <div className="rpe" role="radiogroup" aria-labelledby={`rpe-${exercise.exerciseId}`}>
          {RPE_OPTIONS.map((v) => (
            <button key={v} type="button" role="radio" aria-checked={rpe === v} className="scale__btn" onClick={() => setRpe(rpe === v ? null : v)}>
              {v}
              <small>{v === 10 ? 'falha' : `${10 - v} na reserva`}</small>
            </button>
          ))}
        </div>
      </div>
      {suggestion?.lastPerformance ? (
        <p className="tiny faint mono">Última vez: {suggestion.lastPerformance}{suggestion.loadKg ? ` · sugerido ${formatKg(suggestion.loadKg)}` : ''}</p>
      ) : null}
      {error ? <p className="field__error" role="alert">{friendlyError(error)}</p> : null}
      <Button variant="primary" size="lg" block icon="check" onClick={submit} disabled={!canLog} loading={pending}>Concluir série</Button>
    </div>
  );
}
