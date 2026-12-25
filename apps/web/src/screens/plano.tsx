'use client';

import { useState } from 'react';
import type { TrainingPlan } from '@linesfit/contracts';
import { useApi } from '@/lib/api/hooks';
import { formatRepRange, formatRest, formatShortDate } from '@/lib/format';
import { MUSCLE_LABEL } from '@/lib/labels';
import { useExerciseNames, useProposalActions } from '@/lib/domain-hooks';
import { ButtonLink, Card, CardHead, EmptyState, ErrorState, PageHead, Segmented, Skeleton, StatusPill } from '@/components/ui/primitives';
import { ProposalCard } from '@/components/coach/ProposalCard';
import { DietPlanTab } from '@/components/nutrition/DietPlanTab';
import { Icon } from '@/components/ui/Icon';

export function PlanoScreen() {
  const [tab, setTab] = useState<'treino' | 'dieta'>('treino');
  return (
    <>
      <PageHead title="Plano" />
      <div className="plan-tabs"><Segmented label="Tipo de plano" value={tab} onChange={setTab} options={[{ value: 'treino', label: 'Treino' }, { value: 'dieta', label: 'Dieta' }]} /></div>
      {tab === 'treino' ? <TrainingPlanTab /> : <DietPlanTab />}
    </>
  );
}

function TrainingPlanTab() {
  const active = useApi('plan:active', (api) => api.activePlan());
  const plans = useApi('plans', (api) => api.listPlans());
  const pending = useApi('coach:proposals:pending', (api) => api.proposals('pending'));
  const names = useExerciseNames();
  const { accept, reject } = useProposalActions();

  return (
      <div className="grid-2 grid-2--wide-left">
        <div className="stack">
          {active.error && active.data === undefined ? <ErrorState error={active.error} onRetry={() => void active.reload()} /> : active.data === undefined ? (
            <Skeleton height={420} radius={18} />
          ) : active.data === null ? (
            <EmptyState icon="plan" title="Nenhum plano ativo" action={<ButtonLink href="/onboarding" variant="primary" icon="sparkle">Gerar plano</ButtonLink>}>
              Responda a entrevista para gerarmos um plano sob medida.
            </EmptyState>
          ) : <ActivePlan plan={active.data} />}
        </div>
        <div className="stack">
          <section aria-labelledby="pp-h" className="stack-sm">
            <h2 id="pp-h" className="eyebrow">Propostas pendentes</h2>
            {pending.error && !pending.data ? <ErrorState error={pending.error} onRetry={() => void pending.reload()} /> : !pending.data ? <Skeleton height={160} radius={18} /> : pending.data.length ? (
              pending.data.map((p) => <ProposalCard key={p.id} proposal={p} onAccept={accept} onReject={reject} names={names} compact />)
            ) : (
              <Card tone="flat"><p className="small muted row"><Icon name="check" size={18} className="text-green" /> Nenhuma mudança pendente. O coach avisa quando algo precisar de ajuste.</p></Card>
            )}
          </section>
          <section aria-labelledby="pv-h" className="stack-sm">
            <h2 id="pv-h" className="eyebrow">Versões</h2>
            {plans.error && !plans.data ? <ErrorState error={plans.error} onRetry={() => void plans.reload()} /> : !plans.data ? <Skeleton height={140} radius={18} /> : plans.data.length ? (
              <ol className="versions">
                {plans.data.map((p) => <VersionItem key={p.id} plan={p} />)}
              </ol>
            ) : <p className="small muted">Sem versões ainda.</p>}
          </section>
        </div>
      </div>
  );
}

function ActivePlan({ plan }: { plan: TrainingPlan }) {
  const [day, setDay] = useState(plan.content.days[0]?.key ?? 'A');
  const d = plan.content.days.find((x) => x.key === day) ?? plan.content.days[0]!;
  const totalSets = d.exercises.reduce((a, e) => a + e.sets, 0);
  return (
    <Card tone="accent" className="reveal">
      <CardHead eyebrow={`${plan.content.split} · ${plan.content.weeks} semanas${plan.content.deload ? ' · deload' : ''}`} title={plan.content.name}
        sub={`Ativo desde ${formatShortDate(plan.createdAt)}`} action={<StatusPill level="on_track">Ativo</StatusPill>} />
      <p className="small muted" style={{ marginBottom: 'var(--s-4)' }}>{plan.rationale}</p>
      <Segmented label="Dia do plano" value={day} onChange={setDay} options={plan.content.days.map((x) => ({ value: x.key, label: `Treino ${x.key}` }))} />
      <div className="plan-day" role="tabpanel" aria-label={`Treino ${d.key}`}>
        <div className="row-between" style={{ margin: 'var(--s-4) 0 var(--s-2)' }}>
          <h3>{d.name}</h3>
          <span className="mono tiny faint">{d.exercises.length} exercícios · {totalSets} séries</span>
        </div>
        <div className="row-wrap" style={{ marginBottom: 'var(--s-3)' }}>
          {d.focus.map((m) => <span key={m} className="pill pill--cyan">{MUSCLE_LABEL[m]}</span>)}
        </div>
        <ol className="plan-table">
          <li className="plan-table__head" aria-hidden="true"><span>Exercício</span><span>Séries</span><span>Reps</span><span>Desc.</span></li>
          {d.exercises.map((e, i) => (
            <li key={e.exerciseId}>
              <span className="plan-table__name"><span className="index-badge">{i + 1}</span><span><span className="list__title">{e.name}</span>{e.notes ? <span className="tiny faint" style={{ display: 'block' }}>{e.notes}</span> : null}</span></span>
              <span className="num" aria-label={`${e.sets} séries`}>{e.sets}</span>
              <span className="num" aria-label={`${formatRepRange(e.repMin, e.repMax)} repetições`}>{formatRepRange(e.repMin, e.repMax)}</span>
              <span className="mono tiny" aria-label={`descanso ${formatRest(e.restSeconds)}`}>{formatRest(e.restSeconds)}</span>
            </li>
          ))}
        </ol>
      </div>
    </Card>
  );
}

function VersionItem({ plan }: { plan: TrainingPlan }) {
  const [open, setOpen] = useState(false);
  return (
    <li className={plan.status === 'active' ? 'version is-active' : 'version'}>
      <button type="button" className="version__head" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="version__dot" aria-hidden="true" />
        <span className="grow">
          <span className="list__title" style={{ display: 'block' }}>Versão {plan.version} · {plan.content.name}</span>
          <span className="tiny faint mono">{formatShortDate(plan.createdAt)} · {plan.status === 'active' ? 'ativa' : plan.status === 'archived' ? 'arquivada' : 'rascunho'}</span>
        </span>
        <Icon name={open ? 'chevronDown' : 'chevronRight'} size={18} />
      </button>
      {open ? (
        <div className="version__body">
          <p className="small muted">{plan.rationale}</p>
          {plan.content.days.map((d) => (
            <p key={d.key} className="tiny"><strong>{d.key}</strong> <span className="faint">·</span> {d.exercises.map((e) => e.name).join(', ')}</p>
          ))}
        </div>
      ) : null}
    </li>
  );
}
