'use client';

import { useState } from 'react';
import type { CoachProposal, ProposalPayload } from '@linesfit/contracts';
import { ACTIVITY_KIND_LABEL, INTENSITY_LABEL, MEAL_TYPE_LABEL, PROPOSAL_KIND_LABEL } from '@/lib/labels';
import { formatKcal, formatRelative, formatNumber, formatShortDate, parseIsoDate } from '@/lib/format';
import { friendlyError } from '@/lib/api/errors';
import { Button, StatusPill } from '../ui/primitives';
import { Icon } from '../ui/Icon';

export type ExerciseNames = Record<string, string>;

const prettyId = (id: string) => id.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

export function describePayload(p: ProposalPayload, names: ExerciseNames = {}): string | null {
  const n = (id: string) => names[id] ?? prettyId(id);
  switch (p.type) {
    case 'swap_exercise': return `Treino ${p.dayKey}: ${n(p.fromExerciseId)} → ${n(p.toExerciseId)}`;
    case 'add_exercise': return `Treino ${p.dayKey}: + ${n(p.exerciseId)}, ${p.sets} séries`;
    case 'adjust_volume': return `Treino ${p.dayKey}: ${n(p.exerciseId)} com ${p.sets} séries`;
    case 'today_workout': return p.exercises.map((e) => `${n(e.exerciseId)} ${e.sets}×`).join(' · ');
    case 'deload': return '1 semana com −40% de séries e −10% de carga';
    case 'new_block': return 'Gerar um novo bloco de treino';
    case 'reduce_days': return `Plano com ${p.daysPerWeek} dias por semana`;
    case 'nutrition_target': return `Meta: ${formatNumber(p.energyKcal, 0)} kcal · ${p.proteinGrams} g de proteína`;
    case 'log_activity': return `${formatShortDate(p.date)}: ${ACTIVITY_KIND_LABEL[p.kind]}, ${p.minutes} min${p.distanceKm ? `, ${formatNumber(p.distanceKm)} km` : ''}, ${INTENSITY_LABEL[p.intensity].toLowerCase()}`;
    case 'delete_meal': return `${MEAL_TYPE_LABEL[p.mealType]} de ${formatShortDate(p.date)}: ${p.summary}`;
    default: return null;
  }
}

const menuDay = (date: string | null) => (date ? new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'short' }).format(parseIsoDate(date)).replace(/\./g, '') : 'todos os dias');

/** Antes e depois de cada refeição, ou as séries de um treino contado na conversa. */
function PayloadDetails({ payload: p, names = {} }: { payload: ProposalPayload; names?: ExerciseNames | undefined }) {
  if (p.type === 'menu_change') {
    return (
      <div className="proposal__menu">
        {p.mealsPerDay ? <p className="small">{p.mealsPerDay} refeições por dia</p> : null}
        {p.resets.map((r, i) => <p key={i} className="small">{r.mealType ? MEAL_TYPE_LABEL[r.mealType] : 'Todas as refeições'}{r.date ? `, ${menuDay(r.date)}` : ''}: volta ao cardápio automático</p>)}
        {p.changes.map((c) => (
          <section key={`${c.mealType}-${c.date}`} className="diet-meal">
            <div className="row-between">
              <p className="list__title">{MEAL_TYPE_LABEL[c.mealType]} <span className="tiny faint">{menuDay(c.date)}</span></p>
              <span className="tiny faint">{formatKcal(c.energyKcal)} · {formatNumber(c.proteinGrams, 0)} g prot</span>
            </div>
            {c.before ? <p className="tiny faint">Antes: {c.before}</p> : null}
            <ul className="meal__items">
              {c.items.map((it) => <li key={it.foodId ?? it.name}><span className="grow">{it.name}</span><span className="small muted">{it.portionDescription}</span></li>)}
            </ul>
          </section>
        ))}
        {p.changes.length ? <p className="tiny faint">As quantidades que você não definiu acompanham sua meta.</p> : null}
      </div>
    );
  }
  if (p.type === 'log_workout') {
    return (
      <div className="proposal__menu">
        <p className="tiny faint">{menuDay(p.date)}</p>
        <ul className="meal__items">
          {p.exercises.map((e) => (
            <li key={e.exerciseId}><span className="grow">{names[e.exerciseId] ?? prettyId(e.exerciseId)}</span>
              <span className="small muted">{e.sets.map((s) => (s.loadKg ? `${formatNumber(s.loadKg)} kg × ${s.repetitions}` : `${s.repetitions} reps`)).join(', ')}</span></li>
          ))}
        </ul>
      </div>
    );
  }
  return null;
}

const ACCEPT_LABEL: Partial<Record<ProposalPayload['type'], string>> = { today_workout: 'Iniciar treino', delete_meal: 'Apagar', cancel_workout: 'Cancelar treino', log_workout: 'Registrar', log_activity: 'Registrar' };
const KIND_LABEL: Partial<Record<ProposalPayload['type'], string>> = { menu_change: 'Cardápio', delete_meal: 'Apagar refeição', cancel_workout: 'Cancelar treino', log_workout: 'Registrar treino', log_activity: 'Registrar atividade', today_workout: 'Treino de hoje' };

export function ProposalCard({ proposal, onAccept, onReject, names, compact }: {
  proposal: CoachProposal;
  onAccept: (id: string) => Promise<unknown>;
  onReject: (id: string) => Promise<unknown>;
  names?: ExerciseNames;
  compact?: boolean;
}) {
  const [busy, setBusy] = useState<'accept' | 'reject' | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [showEvidence, setShowEvidence] = useState(!compact);
  const pending = proposal.status === 'pending';
  const change = describePayload(proposal.payload, names);

  const act = async (kind: 'accept' | 'reject') => {
    setBusy(kind);
    setError(null);
    try {
      await (kind === 'accept' ? onAccept(proposal.id) : onReject(proposal.id));
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  };

  return (
    <article className={pending ? 'proposal' : 'proposal proposal--decided'} aria-label={`Proposta: ${proposal.title}`}>
      <div className="row-between">
        <span className="pill pill--attention"><Icon name="sparkle" size={14} />{KIND_LABEL[proposal.payload.type] ?? PROPOSAL_KIND_LABEL[proposal.kind]}</span>
        {pending ? <span className="tiny faint mono">{formatRelative(proposal.createdAt)}</span> : (
          <StatusPill level={proposal.status === 'accepted' ? 'on_track' : 'neutral'}>
            {proposal.status === 'accepted' ? 'Aceita' : proposal.status === 'rejected' ? 'Recusada' : 'Expirada'}
          </StatusPill>
        )}
      </div>
      <h3>{proposal.title}</h3>
      {change ? <p className="proposal__change mono small"><Icon name="swap" size={16} /> {change}</p> : null}
      <PayloadDetails payload={proposal.payload} names={names} />
      <p className="small muted">{proposal.rationale}</p>
      {proposal.evidence.length ? (
        <div>
          <button type="button" className="btn btn--ghost btn--sm" aria-expanded={showEvidence} onClick={() => setShowEvidence((v) => !v)}>
            <Icon name={showEvidence ? 'chevronDown' : 'chevronRight'} size={16} /> Evidências ({proposal.evidence.length})
          </button>
          {showEvidence ? (
            <ul className="proposal__evidence">
              {proposal.evidence.map((e, i) => <li key={i}>{e}</li>)}
            </ul>
          ) : null}
        </div>
      ) : null}
      {error ? <p className="field__error" role="alert">{friendlyError(error)}</p> : null}
      {pending ? (
        <div className="proposal__actions">
          <Button variant="secondary" onClick={() => act('reject')} loading={busy === 'reject'} disabled={busy !== null}>Recusar</Button>
          <Button variant="primary" icon={proposal.payload.type === 'today_workout' ? 'play' : 'check'} onClick={() => act('accept')} loading={busy === 'accept'} disabled={busy !== null}>{ACCEPT_LABEL[proposal.payload.type] ?? 'Aceitar'}</Button>
        </div>
      ) : null}
    </article>
  );
}
