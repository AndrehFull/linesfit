'use client';

import { useEffect, useMemo, useState } from 'react';
import type { Activity, ActivityIntensity, ActivityKind, CardioSuggestion, CreateActivityRequest } from '@linesfit/contracts';
import { friendlyError } from '@/lib/api/errors';
import { useApi, useMutation } from '@/lib/api/hooks';
import { formatNumber, formatShortDate, localIsoDate } from '@/lib/format';
import { ACTIVITY_KIND_LABEL, INTENSITY_LABEL } from '@/lib/labels';
import { Icon } from '@/components/ui/Icon';
import { ChipGroup, DecimalField, Field, TextField } from '@/components/ui/inputs';
import { Button, Card, CardHead } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';

const AFFECTED = ['today', 'nutrition', 'activities', 'coach'];
const WITH_DISTANCE: ReadonlySet<ActivityKind> = new Set(['run', 'treadmill', 'walk', 'bike', 'swim']);
const FEEL: Record<ActivityIntensity, string> = { light: 'Dá para conversar normalmente.', moderate: 'Conversa com frases curtas.', hard: 'Quase não dá para falar.' };
const yesterday = () => localIsoDate(new Date(Date.now() - 86_400_000));

/** "30 min · 5 km · 6:00/km" */
export function describeActivity(a: Pick<Activity, 'kind' | 'minutes' | 'distanceKm'>): string {
  const parts = [`${a.minutes} min`];
  if (a.distanceKm) {
    parts.push(`${formatNumber(a.distanceKm)} km`);
    if (a.kind === 'run' || a.kind === 'treadmill' || a.kind === 'walk') {
      const s = Math.round((a.minutes * 60) / a.distanceKm);
      parts.push(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}/km`);
    }
  }
  return parts.join(' · ');
}

export function ActivitySheet({ open, onClose, initial }: { open: boolean; onClose: () => void; initial?: Partial<CreateActivityRequest> | undefined }) {
  const toast = useToast();
  const [kind, setKind] = useState<ActivityKind>('run');
  const [minutes, setMinutes] = useState<number | null>(null);
  const [distance, setDistance] = useState<number | null>(null);
  const [intensity, setIntensity] = useState<ActivityIntensity>('moderate');
  const [date, setDate] = useState(localIsoDate());
  useEffect(() => {
    if (!open) return;
    setKind(initial?.kind ?? 'run'); setMinutes(initial?.minutes ?? null); setDistance(null);
    setIntensity(initial?.intensity ?? 'moderate'); setDate(localIsoDate());
  }, [open, initial]);
  const save = useMutation((api) => api.createActivity({
    kind, intensity, date, minutes: Math.round(minutes!), ...(distance && WITH_DISTANCE.has(kind) ? { distanceKm: distance } : {}),
  }), { invalidate: AFFECTED, onSuccess: (a) => { toast.show(`Registrado: cerca de ${a.energyKcal} kcal gastas`, 'success'); onClose(); } });
  const when = date === localIsoDate() ? 'today' : date === yesterday() ? 'yesterday' : 'other';
  const valid = minutes !== null && minutes >= 1 && minutes <= 600 && !!date && date <= localIsoDate();

  return (
    <Sheet open={open} onClose={onClose} title="O que você fez?"
      footer={<Button variant="primary" size="lg" block disabled={!valid} loading={save.pending} onClick={() => save.run().catch(() => {})}>Salvar</Button>}>
      <ChipGroup size="sm" label="Atividade" value={[kind]} onChange={(v) => v[0] && setKind(v[0] as ActivityKind)}
        options={(Object.keys(ACTIVITY_KIND_LABEL) as ActivityKind[]).map((k) => ({ value: k, label: ACTIVITY_KIND_LABEL[k] }))} />
      <div className="grid-cards">
        <DecimalField label="Tempo" unit="min" value={minutes} onChange={setMinutes} min={1} max={600} placeholder="30" />
        {WITH_DISTANCE.has(kind) ? <DecimalField label="Distância (opcional)" unit="km" value={distance} onChange={setDistance} min={0.1} max={300} placeholder="5" /> : null}
      </div>
      <Field label="Intensidade" hint={FEEL[intensity]}>
        <ChipGroup size="sm" label="Intensidade" value={[intensity]} onChange={(v) => v[0] && setIntensity(v[0] as ActivityIntensity)}
          options={(Object.keys(INTENSITY_LABEL) as ActivityIntensity[]).map((k) => ({ value: k, label: INTENSITY_LABEL[k] }))} />
      </Field>
      <Field label="Quando">
        <ChipGroup size="sm" label="Quando" value={[when]} onChange={(v) => setDate(v[0] === 'yesterday' ? yesterday() : v[0] === 'other' ? localIsoDate(new Date(Date.now() - 2 * 86_400_000)) : localIsoDate())}
          options={[{ value: 'today', label: 'Hoje' }, { value: 'yesterday', label: 'Ontem' }, { value: 'other', label: 'Outro dia' }]} />
      </Field>
      {when === 'other' ? <TextField label="Data" type="date" value={date} max={localIsoDate()} onChange={(e) => setDate(e.target.value)} /> : null}
      {save.error ? <p className="field__error" role="alert">{friendlyError(save.error)}</p> : null}
    </Sheet>
  );
}

/** Sugestão do dia: "Esteira depois do treino · 15 min, leve". */
export function CardioRow({ cardio }: { cardio: CardioSuggestion }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="cardio-row">
      <span className="icon-box"><Icon name="heart" /></span>
      <div className="grow">
        <p className="list__title">{ACTIVITY_KIND_LABEL[cardio.kind]} {cardio.when === 'after' ? 'depois' : 'antes'} dos pesos</p>
        <p className="small muted">{cardio.minutes} min, {cardio.intensity === 'light' ? 'caminhada leve' : INTENSITY_LABEL[cardio.intensity].toLowerCase()}</p>
        <p className="tiny faint">{cardio.reason}</p>
      </div>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)} aria-label="Registrar o cardio sugerido">Já fiz</Button>
      <ActivitySheet open={open} onClose={() => setOpen(false)} initial={cardio} />
    </div>
  );
}

function ActivityList({ items }: { items: Activity[] }) {
  const toast = useToast();
  const del = useMutation((api, id: string) => api.deleteActivity(id), { invalidate: AFFECTED, onSuccess: () => toast.show('Atividade removida', 'success') });
  return (
    <ul className="list">
      {items.map((a) => (
        <li key={a.id} className="list__item">
          <div className="list__main">
            <p className="list__title">{ACTIVITY_KIND_LABEL[a.kind]}{a.date !== localIsoDate() ? <span className="tiny faint"> {formatShortDate(a.date)}</span> : null}</p>
            <p className="list__sub">{describeActivity(a)} · ~{a.energyKcal} kcal</p>
          </div>
          <button type="button" className="btn btn--ghost btn--icon" disabled={del.pending} aria-label={`Remover ${ACTIVITY_KIND_LABEL[a.kind].toLowerCase()} de ${formatShortDate(a.date)}`}
            onClick={() => del.run(a.id).catch((e) => toast.show(friendlyError(e), 'error'))}><Icon name="trash" size={18} /></button>
        </li>
      ))}
    </ul>
  );
}

export function ActivityCard({ items, bonusKcal }: { items: Activity[]; bonusKcal: number }) {
  const [open, setOpen] = useState(false);
  return (
    <Card className="reveal reveal-4">
      {items.length ? (
        <>
          <CardHead title="Outras atividades" sub={bonusKcal > 0 ? `Sua meta de hoje subiu ${bonusKcal} kcal.` : 'Sua meta de hoje não muda: foi pouco ou já faz parte da sua rotina.'} />
          <ActivityList items={items} />
        </>
      ) : null}
      <Button variant="ghost" block icon="plus" onClick={() => setOpen(true)}>Fiz outra atividade</Button>
      <ActivitySheet open={open} onClose={() => setOpen(false)} />
    </Card>
  );
}

export function CardioHistoryCard() {
  const { data } = useApi('activities', (api) => api.listActivities());
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const week = useMemo(() => {
    const from = localIsoDate(new Date(Date.now() - 6 * 86_400_000));
    const recent = (data ?? []).filter((a) => a.date >= from);
    return { minutes: recent.reduce((n, a) => n + a.minutes, 0), km: recent.reduce((n, a) => n + (a.distanceKm ?? 0), 0) };
  }, [data]);
  if (!data) return null;
  return (
    <Card className="reveal reveal-3">
      <CardHead eyebrow="Cardio" title={data.length ? `${week.minutes} min em 7 dias` : 'Nenhum cardio registrado'}
        sub={week.km > 0 ? `${formatNumber(week.km)} km` : undefined}
        action={<Button variant="secondary" size="sm" icon="plus" onClick={() => setOpen(true)}>Registrar</Button>} />
      {data.length ? <ActivityList items={all ? data : data.slice(0, 5)} /> : null}
      {data.length > 5 && !all ? <Button variant="ghost" size="sm" block onClick={() => setAll(true)}>Ver todas</Button> : null}
      <ActivitySheet open={open} onClose={() => setOpen(false)} />
    </Card>
  );
}
