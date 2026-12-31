'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CoachMessage, LogSetRequest, PlanExercise, Workout } from '@linesfit/contracts';
import { getApi } from '@/lib/api';
import { invalidate, mutateCache, revalidateSoon, useApi, useMutation } from '@/lib/api/hooks';
import { friendlyError } from '@/lib/api/errors';
import { formatKg, formatNumber, formatRepRange, formatRest, formatClock, localIsoDate } from '@/lib/format';
import { Markdown } from '@/lib/markdown';
import { useToast } from '@/components/ui/Toast';
import { Button, ButtonLink, Card, EmptyState, ErrorState, Skeleton, cx } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/Sheet';
import { Icon } from '@/components/ui/Icon';
import { CardioRow } from '@/components/activity/Activity';
import { SetLogger } from '@/components/workout/SetLogger';
import { RestTimer } from '@/components/workout/RestTimer';

export function TreinoScreen() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';
  const key = `workout:${id}`;
  const { data: w, error, loading, reload } = useApi(id ? key : null, (api) => api.getWorkout(id));
  const { data: catalog } = useApi('exercises', (api) => api.exercises());

  if (error && !w) {
    return <div className="flow"><ErrorState error={error} onRetry={() => void reload()} title="Treino não encontrado" /><ButtonLink href="/" variant="ghost" block>Voltar para Hoje</ButtonLink></div>;
  }
  if (loading && !w) {
    return (
      <main className="flow" role="status"><span className="sr-only">Carregando treino…</span>
        <Skeleton height={44} /><Skeleton height={120} radius={18} /><Skeleton height={360} radius={18} />
      </main>
    );
  }
  if (!w) return null;
  if (w.status === 'completed') return <WorkoutDone workout={w} />;
  return <WorkoutRunner workout={w} cacheKey={key} catalog={catalog ?? []} />;
}

/* ================================================================== */

function WorkoutRunner({ workout: w, cacheKey, catalog }: { workout: Workout; cacheKey: string; catalog: Array<{ id: string; loadStepKg: number }> }) {
  const toast = useToast();
  const router = useRouter();
  const [order, setOrder] = useState<string[]>(() => w.plannedExercises.map((e) => e.exerciseId));
  const byId = useMemo(() => new Map(w.plannedExercises.map((e) => [e.exerciseId, e])), [w.plannedExercises]);
  const setsFor = useCallback((exId: string) => w.sets.filter((s) => s.exerciseId === exId).sort((a, b) => a.setNumber - b.setNumber), [w.sets]);
  const firstIncomplete = order.find((exId) => setsFor(exId).length < (byId.get(exId)?.sets ?? 0)) ?? order[0]!;
  const [currentId, setCurrentId] = useState<string>(firstIncomplete);
  const [rest, setRest] = useState<{ endsAt: number; total: number } | null>(null);
  const [orderOpen, setOrderOpen] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const cancel = useMutation((api) => api.cancelWorkout(w.id), {
    invalidate: ['today', 'workouts'],
    onSuccess: () => { toast.show('Treino cancelado', 'info'); router.replace('/'); },
  });
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const start = new Date(w.startedAt).getTime();
    const tick = () => setElapsed((Date.now() - start) / 1000);
    tick();
    const t = window.setInterval(tick, 1000);
    return () => window.clearInterval(t);
  }, [w.startedAt]);

  const ex = byId.get(currentId) ?? w.plannedExercises[0]!;
  const done = setsFor(ex.exerciseId);
  const suggestion = w.suggestions.find((s) => s.exerciseId === ex.exerciseId);
  const step = catalog.find((c) => c.id === ex.exerciseId)?.loadStepKg;
  const bodyweight = step === 0;
  const totalPlanned = w.plannedExercises.reduce((a, e) => a + e.sets, 0);
  const totalDone = w.sets.length;
  const exComplete = done.length >= ex.sets;

  const goNextExercise = () => {
    const idx = order.indexOf(ex.exerciseId);
    const next = order.slice(idx + 1).concat(order.slice(0, idx)).find((id) => setsFor(id).length < (byId.get(id)?.sets ?? 0));
    if (next) setCurrentId(next);
  };

  const log = async (body: LogSetRequest) => {
    const set = await getApi().logSet(w.id, body);
    mutateCache<Workout>(cacheKey, (prev) => prev && { ...prev, sets: [...prev.sets.filter((s) => !(s.exerciseId === set.exerciseId && s.setNumber === set.setNumber)), set] });
    const willComplete = done.length + 1 >= ex.sets;
    setRest({ endsAt: Date.now() + ex.restSeconds * 1000, total: ex.restSeconds });
    toast.show(`Série concluída · ${set.loadKg !== null ? `${formatKg(set.loadKg)} × ` : ''}${set.repetitions} reps`, 'success');
    if (willComplete) goNextExerciseAfter(ex.exerciseId);
  };

  // após completar um exercício, avança automaticamente para o próximo incompleto
  const goNextExerciseAfter = (exId: string) => {
    const idx = order.indexOf(exId);
    const rest = order.slice(idx + 1).concat(order.slice(0, idx));
    const next = rest.find((id) => id !== exId && setsFor(id).length < (byId.get(id)?.sets ?? 0));
    if (next) setCurrentId(next);
  };

  const removeSet = async (setId: string) => {
    try {
      await getApi().deleteSet(w.id, setId);
      mutateCache<Workout>(cacheKey, (prev) => prev && { ...prev, sets: prev.sets.filter((s) => s.id !== setId) });
      toast.show('Série removida', 'info');
    } catch (e) {
      toast.show(friendlyError(e), 'error');
    }
  };

  const move = (exId: string, dir: -1 | 1) => setOrder((o) => {
    const i = o.indexOf(exId);
    const j = i + dir;
    if (j < 0 || j >= o.length) return o;
    const n = [...o];
    [n[i], n[j]] = [n[j]!, n[i]!];
    return n;
  });
  const skip = () => {
    setOrder((o) => [...o.filter((x) => x !== ex.exerciseId), ex.exerciseId]);
    goNextExercise();
    toast.show(`${ex.name} movido para o fim`, 'info');
  };

  return (
    <main className="workout">
      <header className="workout__top">
        <button type="button" className="btn btn--ghost btn--icon" onClick={() => router.push('/')} aria-label="Sair do treino (o progresso fica salvo)">
          <Icon name="chevronLeft" />
        </button>
        <div className="grow center">
          <p className="workout__name">{w.name}</p>
          <p className="mono tiny faint">{formatClock(elapsed)} · {totalDone}/{totalPlanned} séries</p>
        </div>
        <button type="button" className="btn btn--ghost btn--icon" onClick={() => setOrderOpen(true)} aria-label="Ordem dos exercícios">
          <Icon name="layers" />
        </button>
      </header>
      <div className="workout__progress" aria-hidden="true"><span style={{ width: `${Math.min(100, (totalDone / Math.max(1, totalPlanned)) * 100)}%` }} /></div>

      <nav className="ex-strip" aria-label="Exercícios do treino">
        {order.map((id) => {
          const pe = byId.get(id)!;
          const n = setsFor(id).length;
          return (
            <button key={id} type="button" className={cx('ex-strip__item', id === ex.exerciseId && 'is-current', n >= pe.sets && 'is-done')} aria-current={id === ex.exerciseId ? 'step' : undefined} onClick={() => setCurrentId(id)}>
              <span className="ex-strip__name">{pe.name}</span>
              <span className="mono tiny">{n} de {pe.sets}</span>
            </button>
          );
        })}
      </nav>

      <div className="workout__body">
        <Card className="ex-card">
          <div className="row-between">
            <span className="eyebrow">Exercício {order.indexOf(ex.exerciseId) + 1} de {order.length}</span>
            <span className="mono tiny faint">descanso {formatRest(ex.restSeconds)}</span>
          </div>
          <h1 className="ex-card__title">{ex.name}</h1>
          <p className="mono small muted">{ex.sets} × {formatRepRange(ex.repMin, ex.repMax)} reps{ex.notes ? ` · ${ex.notes}` : ''}</p>
          {suggestion ? (
            <div className="suggestion">
              <div className="suggestion__load">
                <span className="eyebrow">Sugerido</span>
                <span className="num suggestion__value">{suggestion.loadKg !== null ? formatKg(suggestion.loadKg) : bodyweight ? 'Peso corporal' : 'Livre'}</span>
                <span className="mono tiny faint">{suggestion.repTarget} reps</span>
              </div>
              <p className="small muted grow">{suggestion.reason}</p>
            </div>
          ) : null}
          {done.length ? (
            <ol className="done-sets" aria-label="Séries registradas">
              {done.map((s) => (
                <li key={s.id}>
                  <span className="index-badge">{s.setNumber}</span>
                  <span className="num grow">{s.loadKg !== null ? `${formatNumber(s.loadKg)} kg × ` : ''}{s.repetitions} reps{s.rpe ? <span className="faint mono tiny"> · RPE {formatNumber(s.rpe)}</span> : null}</span>
                  <button type="button" className="btn btn--ghost btn--icon btn--sm" onClick={() => void removeSet(s.id)} aria-label={`Remover série ${s.setNumber}`}><Icon name="trash" size={16} /></button>
                </li>
              ))}
            </ol>
          ) : null}
        </Card>

        {rest ? (
          <RestTimer endsAt={rest.endsAt} total={rest.total} onAdd={(s) => setRest((r) => r && { endsAt: r.endsAt + s * 1000, total: r.total + s })} onSkip={() => setRest(null)} onDone={() => { setRest(null); toast.show('Descanso concluído — próxima série!', 'info'); }} />
        ) : null}

        <Card>
          {exComplete ? (
            <div className="stack">
              <p className="row text-green"><Icon name="check" /> Todas as séries de {ex.name} concluídas.</p>
              <SetLogger exercise={ex} setNumber={done.length + 1} suggestion={suggestion} previous={done[done.length - 1]} loadStep={step || 2.5} bodyweight={bodyweight} onLog={log} />
            </div>
          ) : (
            <SetLogger exercise={ex} setNumber={done.length + 1} suggestion={suggestion} previous={done[done.length - 1]} loadStep={step || 2.5} bodyweight={bodyweight} onLog={log} />
          )}
        </Card>

        <div className="row">
          <Button variant="secondary" icon="skip" onClick={skip} className="grow">Pular por agora</Button>
          <Button variant={totalDone >= totalPlanned ? 'primary' : 'secondary'} icon="check" onClick={() => setFinishOpen(true)} className="grow" disabled={totalDone === 0}>Concluir treino</Button>
        </div>
        <Button variant="ghost" block icon="trash" onClick={() => setCancelOpen(true)}>Cancelar treino</Button>
      </div>

      <Sheet open={orderOpen} onClose={() => setOrderOpen(false)} title="Ordem dos exercícios">
        <p className="small muted">Máquina ocupada? Reorganize ou pule — o plano não muda.</p>
        <ol className="list">
          {order.map((id, i) => {
            const pe = byId.get(id)!;
            return (
              <li key={id} className="list__item">
                <span className="index-badge">{i + 1}</span>
                <div className="list__main">
                  <p className="list__title">{pe.name}</p>
                  <p className="list__sub mono">{setsFor(id).length}/{pe.sets} séries</p>
                </div>
                <button type="button" className="btn btn--ghost btn--icon" onClick={() => move(id, -1)} disabled={i === 0} aria-label={`Mover ${pe.name} para cima`}><Icon name="arrowUp" /></button>
                <button type="button" className="btn btn--ghost btn--icon" onClick={() => move(id, 1)} disabled={i === order.length - 1} aria-label={`Mover ${pe.name} para baixo`}><Icon name="arrowDown" /></button>
              </li>
            );
          })}
        </ol>
      </Sheet>

      <Sheet open={cancelOpen} onClose={() => setCancelOpen(false)} title="Cancelar este treino?"
        footer={<div className="row"><Button variant="secondary" className="grow" onClick={() => setCancelOpen(false)}>Continuar treinando</Button><Button variant="danger" className="grow" icon="trash" loading={cancel.pending} onClick={() => void cancel.run().catch(() => undefined)}>Cancelar treino</Button></div>}>
        <p className="muted">{totalDone > 0 ? `${totalDone === 1 ? 'A série registrada será apagada' : `As ${totalDone} séries registradas serão apagadas`}. Para guardar o que já fez, use “Concluir treino”.` : 'Nada foi registrado ainda. Você pode começar de novo quando quiser.'}</p>
        {cancel.error ? <p className="field__error" role="alert">{friendlyError(cancel.error)}</p> : null}
      </Sheet>

      <FinishSheet open={finishOpen} onClose={() => setFinishOpen(false)} workout={w} cacheKey={cacheKey} missing={totalPlanned - totalDone} />
    </main>
  );
}

function FinishSheet({ open, onClose, workout, cacheKey, missing }: { open: boolean; onClose: () => void; workout: Workout; cacheKey: string; missing: number }) {
  const [effort, setEffort] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const submit = async () => {
    if (!effort) return;
    setPending(true);
    setError(null);
    try {
      const done = await getApi().completeWorkout(workout.id, { perceivedEffort: effort, notes: notes.trim() });
      mutateCache<Workout>(cacheKey, () => done);
      void invalidate('today', 'workouts', 'coach', 'body', 'status');
      revalidateSoon(['coach', 'today'], [1500, 4000, 9000]);
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Concluir treino"
      footer={<Button variant="primary" size="lg" block icon="check" onClick={submit} disabled={!effort} loading={pending}>Salvar e ver análise</Button>}>
      {missing > 0 ? <p className="notice notice--amber"><Icon name="info" size={18} /> Faltam {missing} séries planejadas. Tudo bem — o coach considera isso.</p> : null}
      <div className="stack-sm">
        <span className="field__label" id="effort-l">Esforço percebido do treino (1–10)</span>
        <div className="effort" role="radiogroup" aria-labelledby="effort-l">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <button key={n} type="button" role="radio" aria-checked={effort === n} className="scale__btn" onClick={() => setEffort(n)}>{n}</button>
          ))}
        </div>
        <div className="row-between tiny faint"><span>Muito leve</span><span>Máximo</span></div>
      </div>
      <div className="field">
        <label className="field__label" htmlFor="wnotes">Notas (opcional)</label>
        <textarea id="wnotes" className="textarea" maxLength={1000} placeholder="Ex.: ombro incomodou no desenvolvimento; academia cheia…" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      {error ? <p className="field__error" role="alert">{friendlyError(error)}</p> : null}
    </Sheet>
  );
}

/* ================================================================== */

function WorkoutDone({ workout: w }: { workout: Workout }) {
  const { data: msgs, loading } = useApi('coach:messages', (api) => api.coachMessages({ limit: 30 }));
  const reply: CoachMessage | undefined = useMemo(() => {
    const since = w.completedAt ?? w.startedAt;
    return [...(msgs ?? [])].reverse().find((m) => m.role === 'coach' && new Date(m.createdAt).getTime() >= new Date(since).getTime() - 5000 && (m.trigger === 'post_workout' || m.trigger === 'alert'));
  }, [msgs, w.completedAt, w.startedAt]);
  const { data: today } = useApi('today', (api) => api.today());
  const cardio = w.completedAt && localIsoDate(new Date(w.completedAt)) === localIsoDate() ? today?.nextWorkout?.cardio : null;
  const volume = w.sets.reduce((a, s) => a + (s.loadKg ?? 0) * (s.repetitions ?? 0), 0);
  const mins = w.completedAt ? Math.round((new Date(w.completedAt).getTime() - new Date(w.startedAt).getTime()) / 60000) : null;
  const byEx = w.plannedExercises.map((pe: PlanExercise) => ({ pe, sets: w.sets.filter((s) => s.exerciseId === pe.exerciseId) }));

  return (
    <main className="flow">
      <div className="done-hero reveal">
        <span className="done-hero__icon"><Icon name="check" size={32} /></span>
        <h1>Treino concluído</h1>
        <p className="muted">{w.name}</p>
      </div>
      <div className="grid-cards reveal reveal-2">
        <Stat label="Séries" value={String(w.sets.length)} />
        <Stat label="Volume" value={`${formatNumber(Math.round(volume), 0)} kg`} />
        <Stat label="Duração" value={mins !== null ? `${mins} min` : '—'} />
        <Stat label="Esforço" value={w.perceivedEffort ? `${w.perceivedEffort}/10` : '—'} />
      </div>
      <Card tone="violet" className="reveal reveal-3">
        <div className="row" style={{ marginBottom: 'var(--s-3)' }}>
          <span className="icon-box icon-box--violet"><Icon name="coach" /></span>
          <p className="card__title">Análise do coach</p>
        </div>
        {reply ? <Markdown source={reply.content} /> : loading ? <Skeleton height={60} /> : <p className="small muted">O coach está analisando sua sessão. A resposta aparece na conversa em instantes.</p>}
      </Card>
      {cardio ? <Card className="reveal reveal-3"><CardioRow cardio={cardio} /></Card> : null}
      <Card className="reveal reveal-4">
        <h2 className="card__title" style={{ marginBottom: 8 }}>Resumo</h2>
        {byEx.every((x) => !x.sets.length) ? <EmptyState icon="dumbbell" title="Nenhuma série registrada" /> : (
          <ul className="list">
            {byEx.filter((x) => x.sets.length).map(({ pe, sets }) => (
              <li key={pe.exerciseId} className="list__item">
                <div className="list__main">
                  <p className="list__title">{pe.name}</p>
                  <p className="list__sub mono">{sets.map((s) => `${s.loadKg !== null ? `${formatNumber(s.loadKg)}×` : ''}${s.repetitions}`).join(' · ')}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <div className="row">
        <ButtonLink href="/coach" variant="secondary" className="grow" icon="coach">Conversar</ButtonLink>
        <ButtonLink href="/" variant="primary" className="grow">Voltar para Hoje</ButtonLink>
      </div>
      <Link href="/evolucao" className="center small">Ver evolução no holograma</Link>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat">
      <span className="eyebrow">{label}</span>
      <span className="num stat__value">{value}</span>
    </div>
  );
}
