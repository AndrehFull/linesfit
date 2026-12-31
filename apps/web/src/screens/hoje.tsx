'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { CheckInRequest, StartWorkoutRequest, StatusSignal, Today } from '@linesfit/contracts';
import { revalidateSoon, useApi, useMutation } from '@/lib/api/hooks';
import { formatKg, formatLongDate, formatRelative, formatRepRange, formatNumber } from '@/lib/format';
import { MUSCLE_LABEL, STATUS_AREA_LABEL, STATUS_LEVEL_LABEL, PAIN_LABEL } from '@/lib/labels';
import { stripMarkdown } from '@/lib/markdown';
import { useToast } from '@/components/ui/Toast';
import { Button, ButtonLink, Card, CardHead, ErrorState, PageHead, Skeleton } from '@/components/ui/primitives';
import { MacroBars, MacroRings } from '@/components/ui/charts';
import { CheckInCard } from '@/components/checkin/CheckInCard';
import { UpdateCard } from '@/components/system/UpdateCard';
import { ActivityCard, CardioRow } from '@/components/activity/Activity';
import { NextMeal } from '@/components/nutrition/MealSuggestion';
import { Icon, type IconName } from '@/components/ui/Icon';
import { friendlyError } from '@/lib/api/errors';

export function HojeScreen() {
  const { data, error, loading, reload } = useApi('today', (api) => api.today());
  const toast = useToast();
  const checkIn = useMutation((api, body: CheckInRequest) => api.checkIn(body), {
    invalidate: ['today', 'coach', 'body', 'status'],
    onSuccess: () => { toast.show('Check-in enviado. Treino do dia ajustado.', 'success'); revalidateSoon(); },
  });

  if (error && !data) return <ErrorState error={error} onRetry={() => void reload()} />;
  if (loading && !data) return <HojeSkeleton />;
  if (!data) return null;

  return (
    <>
      <PageHead
        eyebrow={formatLongDate(data.date)}
        title={data.greeting}
        sub={data.streakWeeks > 0 ? `${data.streakWeeks} ${data.streakWeeks === 1 ? 'semana seguida' : 'semanas seguidas'} treinando` : undefined}
      />
      <UpdateCard onlyWhenAvailable />
      <div className="grid-2 grid-2--wide-left">
        <div className="stack">
          {!data.checkIn ? (
            <div className="reveal reveal-3"><CheckInCard onSubmit={(b) => checkIn.run(b)} /></div>
          ) : (
            <Card tone="flat" className="checkin-done reveal reveal-3">
              <div className="row">
                <span className="icon-box icon-box--green"><Icon name="check" /></span>
                <div className="grow">
                  <p className="card__title">Check-in feito</p>
                  <p className="small muted">Sono {data.checkIn.sleepQuality}/5 · energia {data.checkIn.energy}/5 · dor muscular {data.checkIn.soreness}/5{data.checkIn.painLocations.length ? ` · dor: ${data.checkIn.painLocations.map((p) => PAIN_LABEL[p].toLowerCase()).join(', ')}` : ''}</p>
                </div>
              </div>
            </Card>
          )}
          <WorkoutCard today={data} />
          <ActivityCard items={data.activities} bonusKcal={data.nutrition.activityBonusKcal} />
        </div>
        <div className="stack">
          <Card className="reveal reveal-3">
            <h2 className="card__title">Estou no caminho?</h2>
            <ul className="signals">{data.signals.map((s) => <SignalRow key={s.area} s={s} />)}</ul>
          </Card>
          <NutritionCard today={data} />
          <CoachCard today={data} />
        </div>
      </div>
    </>
  );
}

const SIGNAL_ICON: Record<StatusSignal['area'], IconName> = { training: 'dumbbell', nutrition: 'flame', recovery: 'heart', body: 'scale' };

function SignalRow({ s }: { s: StatusSignal }) {
  return (
    <li className={`signal signal--${s.level}`}>
      <span className="signal__icon" aria-hidden="true"><Icon name={SIGNAL_ICON[s.area]} /></span>
      <div>
        <p className="signal__top"><span className="signal__area">{STATUS_AREA_LABEL[s.area]}</span><span className="signal__level">{STATUS_LEVEL_LABEL[s.level]}</span></p>
        <p className="signal__headline">{s.headline}</p>
        <p className="signal__detail">{s.detail}</p>
      </div>
    </li>
  );
}

function WorkoutCard({ today }: { today: Today }) {
  const router = useRouter();
  const toast = useToast();
  const nw = today.nextWorkout;
  const [home, setHome] = useState(false);
  const start = useMutation((api, body: StartWorkoutRequest) => api.startWorkout(body), {
    invalidate: ['today', 'workouts'],
    onSuccess: (w) => router.push(`/treino/${w.id}`),
  });

  if (!nw) {
    return (
      <Card>
        <CardHead eyebrow="Treino" title="Nenhum plano ativo" sub="Gere um plano para ver o treino do dia." />
        <ButtonLink href="/onboarding" variant="primary" block icon="sparkle">Gerar plano</ButtonLink>
      </Card>
    );
  }
  const { day } = nw;
  const go = (at?: StartWorkoutRequest['at']) => void start.run({ dayKey: day.key, ...(at ? { at } : {}) }).catch((e) => toast.show(friendlyError(e), 'error'));
  const totalSets = day.exercises.reduce((a, e) => a + e.sets, 0);
  const estMin = Math.round(day.exercises.reduce((a, e) => a + e.sets * (40 + e.restSeconds), 0) / 60);
  const sugg = new Map(nw.suggestions.map((s) => [s.exerciseId, s]));

  return (
    <Card tone={nw.completedToday ? 'flat' : undefined} className="workout-card reveal reveal-3">
      <div className="workout-card__head">
        <span className="day-badge" aria-hidden="true">{day.key}</span>
        <div className="grow">
          <span className="eyebrow">{nw.completedToday ? 'Próximo treino' : nw.inProgressWorkoutId ? 'Em andamento' : 'Treino do dia'}</span>
          <h2>{day.name}</h2>
          <p className="small muted">{day.exercises.length} exercícios · {totalSets} séries · ~{estMin} min</p>
        </div>
      </div>
      {/* nomes como "Peito, ombros e tríceps" já dizem o foco */}
      {day.focus[0] && !day.name.toLowerCase().includes(MUSCLE_LABEL[day.focus[0]].toLowerCase()) ? (
        <p className="small muted" style={{ margin: 'var(--s-3) 0' }}>{day.focus.map((m, i) => (i ? MUSCLE_LABEL[m].toLowerCase() : MUSCLE_LABEL[m])).join(', ')}</p>
      ) : null}
      {nw.adjustedForCheckIn ? (
        <p className="notice notice--amber"><Icon name="info" size={18} /> {nw.adjustedForCheckIn}</p>
      ) : null}
      <ol className="list">
        {day.exercises.slice(0, 4).map((e, i) => {
          const s = sugg.get(e.exerciseId);
          return (
            <li key={e.exerciseId} className="list__item">
              <span className="index-badge">{i + 1}</span>
              <div className="list__main">
                <p className="list__title">{e.name}</p>
                <p className="list__sub mono">{e.sets} × {formatRepRange(e.repMin, e.repMax)}{s?.loadKg ? ` · ${formatKg(s.loadKg)}` : ''}</p>
              </div>
              {s?.loadKg && s.lastPerformance ? <span className="tiny faint mono" title={s.reason}>{s.reason.startsWith('Topo') ? '↑ carga' : ''}</span> : null}
            </li>
          );
        })}
        {day.exercises.length > 4 ? <li className="list__item tiny faint">+ {day.exercises.length - 4} exercícios</li> : null}
      </ol>
      {nw.cardio ? <CardioRow cardio={nw.cardio} /> : null}
      <div style={{ marginTop: 'var(--s-4)' }}>
        {nw.completedToday ? (
          <p className="small text-green row"><Icon name="check" size={18} /> Treino concluído hoje. {nw.cardio ? 'Se der, feche com a esteira ou caminhada.' : 'Descanse e coma bem.'}</p>
        ) : nw.inProgressWorkoutId ? (
          <ButtonLink href={`/treino/${nw.inProgressWorkoutId}`} variant="primary" size="lg" block icon="play">Continuar treino</ButtonLink>
        ) : (
          <div className="stack" style={{ gap: 'var(--s-2)' }}>
            <Button variant="primary" size="lg" block icon="play" loading={start.pending} onClick={() => go()}>Iniciar treino {day.key}</Button>
            {home ? (
              <>
                <p className="small muted">O que você tem em casa? Vale só para hoje e fica no histórico.</p>
                <div className="row">
                  <Button variant="secondary" block disabled={start.pending} onClick={() => go('home_dumbbells')}>Halteres</Button>
                  <Button variant="secondary" block disabled={start.pending} onClick={() => go('bodyweight')}>Só o corpo</Button>
                </div>
              </>
            ) : <Button variant="ghost" block onClick={() => setHome(true)}>Treinar em casa hoje</Button>}
          </div>
        )}
      </div>
    </Card>
  );
}

function NutritionCard({ today }: { today: Today }) {
  const n = today.nutrition;
  const t = n.targets;
  const remaining = t ? Math.max(0, t.proteinGrams - n.proteinGrams) : null;
  return (
    <Card className="reveal reveal-4">
      <CardHead eyebrow="Nutrição de hoje" title={t ? `${formatNumber(Math.max(0, t.energyKcal - n.energyKcal), 0)} kcal restantes` : 'Sem metas ainda'}
        sub={remaining !== null ? (remaining > 0 ? `Faltam ${formatNumber(remaining, 0)} g de proteína` : 'Meta de proteína batida') : undefined}
        action={<ButtonLink href="/dieta" variant="ghost" size="sm" aria-label="Abrir dieta">Dieta <Icon name="chevronRight" size={16} /></ButtonLink>} />
      <div className="nutri-row">
        <MacroRings totals={n} targets={t} size={148} />
        <div className="grow"><MacroBars totals={n} targets={t} /></div>
      </div>
      <NextMeal />
    </Card>
  );
}

function CoachCard({ today }: { today: Today }) {
  const m = today.latestCoachMessage;
  return (
    <Link href="/coach" className="card card--interactive reveal reveal-4" aria-label="Abrir conversa com o coach">
      <div className="row-between" style={{ marginBottom: 'var(--s-3)' }}>
        <div className="row">
          <span className="icon-box icon-box--violet"><Icon name="coach" /></span>
          <div>
            <p className="card__title">Coach</p>
            <p className="tiny faint mono">{m ? formatRelative(m.createdAt) : 'sem mensagens'}</p>
          </div>
        </div>
        <div className="row">
          {today.pendingProposals > 0 ? <span className="pill pill--attention">{today.pendingProposals} {today.pendingProposals === 1 ? 'proposta' : 'propostas'}</span> : null}
          {today.unreadCoachMessages > 0 ? <span className="pill pill--violet">{today.unreadCoachMessages} nova{today.unreadCoachMessages > 1 ? 's' : ''}</span> : null}
        </div>
      </div>
      <p className="coach-preview">{m ? stripMarkdown(m.content) : 'Conte como foi seu dia, peça trocas de exercício ou tire dúvidas sobre a dieta.'}</p>
    </Link>
  );
}

function HojeSkeleton() {
  return (
    <div className="stack" role="status" aria-live="polite">
      <span className="sr-only">Carregando o seu dia…</span>
      <Skeleton height={14} width={160} />
      <Skeleton height={36} width="70%" />
      <Skeleton height={320} radius={18} />
      <Skeleton height={200} radius={18} />
    </div>
  );
}

