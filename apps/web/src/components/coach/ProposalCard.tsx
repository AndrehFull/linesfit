'use client';

import { useState } from 'react';
import type { CoachProposal, ProposalPayload } from '@linesfit/contracts';
import { ACTIVITY_KIND_LABEL, INTENSITY_LABEL, PROPOSAL_KIND_LABEL } from '@/lib/labels';
import { formatRelative, formatNumber, formatShortDate } from '@/lib/format';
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
    default: return null;
  }
}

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
        <span className="pill pill--attention"><Icon name="sparkle" size={14} />{PROPOSAL_KIND_LABEL[proposal.kind]}</span>
        {pending ? <span className="tiny faint mono">{formatRelative(proposal.createdAt)}</span> : (
          <StatusPill level={proposal.status === 'accepted' ? 'on_track' : 'neutral'}>
            {proposal.status === 'accepted' ? 'Aceita' : proposal.status === 'rejected' ? 'Recusada' : 'Expirada'}
          </StatusPill>
        )}
      </div>
      <h3>{proposal.title}</h3>
      {change ? <p className="proposal__change mono small"><Icon name="swap" size={16} /> {change}</p> : null}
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
          <Button variant="primary" icon={proposal.payload.type === 'today_workout' ? 'play' : 'check'} onClick={() => act('accept')} loading={busy === 'accept'} disabled={busy !== null}>{proposal.payload.type === 'today_workout' ? 'Iniciar treino' : 'Aceitar'}</Button>
        </div>
      ) : null}
    </article>
  );
}
