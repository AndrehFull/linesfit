'use client';

import { useEffect, useState } from 'react';
import type { BodyScan, BodySnapshot, PhotoView, Sex, TimelineDay, TimelineEvent } from '@linesfit/contracts';
import { MEASURE_KEYS } from '@linesfit/contracts';
import { friendlyError } from '@/lib/api/errors';
import { useApi, useMutation } from '@/lib/api/hooks';
import { formatCm, formatDelta, formatKg, formatNumber, formatShortDate, parseIsoDate } from '@/lib/format';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Button, Card, CardHead, EmptyState, ErrorState, Segmented, Skeleton } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { MEASURE_LABEL, ScanResult, VIEWS, photoUrl } from './BodyScan';

type Filter = 'all' | 'photos' | 'marks';
const PAGE = 8;

const longDate = (d: string) => parseIsoDate(d).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
const photosOf = (d: TimelineDay) => d.scans.find((s) => s.photos.length)?.photos ?? [];
const fatOf = (d: TimelineDay) => d.scans.find((s) => s.bodyFat)?.bodyFat ?? null;
const cover = (d: TimelineDay) => { const p = photosOf(d); return p.find((x) => x.view === 'front') ?? p[0] ?? null; };
const eventText = (e: TimelineEvent): string =>
  e.type === 'start' ? 'Você começou' : e.type === 'plan' ? (e.first ? `Primeiro plano: ${e.name}` : `Plano ajustado: ${e.name}`)
    : `Maior carga em ${e.exercise}: ${formatNumber(e.loadKg)} kg × ${e.repetitions}`;
const eventIcon = (e: TimelineEvent): IconName => (e.type === 'record' ? 'dumbbell' : e.type === 'plan' ? 'edit' : 'sparkle');

/** Tudo por data: foto, peso, percentual, fita e marcos. */
export function TimelineCard({ sex, onShowBody }: { sex: Sex; onShowBody: (s: BodySnapshot) => void }) {
  const { data, error, reload } = useApi('bodyTimeline', (api) => api.timeline());
  const [filter, setFilter] = useState<Filter>('all');
  const [limit, setLimit] = useState(PAGE);
  const [openDate, setOpenDate] = useState<string | null>(null);
  const days = (data ?? []).filter((d) => filter === 'all' || (filter === 'photos' ? photosOf(d).length > 0 : d.events.length > 0));
  const index = (data ?? []).findIndex((d) => d.date === openDate);
  let year = '';
  return (
    <Card className="reveal reveal-3">
      <CardHead title="Linha do tempo" sub="Toque em um dia para ver a foto e os números." />
      {error && !data ? <ErrorState error={error} onRetry={() => void reload()} /> : !data ? <Skeleton height={220} /> : (
        <div className="stack">
          <Segmented label="Filtrar" value={filter} onChange={(v) => { setFilter(v); setLimit(PAGE); }} options={[{ value: 'all', label: 'Tudo' }, { value: 'photos', label: 'Fotos' }, { value: 'marks', label: 'Marcos' }]} />
          {days.length ? (
            <ol className="tl">
              {days.slice(0, limit).map((d) => {
                const y = d.date.slice(0, 4);
                const showYear = y !== year; year = y;
                const photo = cover(d);
                const fat = fatOf(d);
                const tape = MEASURE_KEYS.filter((k) => d.tape[k]);
                const facts = [d.weightKg !== null ? formatKg(d.weightKg) : null, fat ? `${fat.low}–${fat.high}% de gordura` : null, tape.length ? `${tape.length} ${tape.length === 1 ? 'medida' : 'medidas'} com fita` : null].filter(Boolean);
                return (
                  <li key={d.date}>
                    {showYear ? <p className="tl-year">{y}</p> : null}
                    <button type="button" className="tl-day" onClick={() => setOpenDate(d.date)}>
                      <span className="tl-day__main">
                        <span className="tl-day__date">{formatShortDate(d.date)}</span>
                        {facts.length ? <span className="small">{facts.join(' · ')}</span> : null}
                        {d.events.slice(0, 2).map((e, i) => <span key={i} className="small muted tl-event"><Icon name={eventIcon(e)} size={14} />{eventText(e)}</span>)}
                        {d.events.length > 2 ? <span className="tiny faint">e mais {d.events.length - 2}</span> : null}
                      </span>
                      {photo ? <img src={photoUrl(photo.id)} alt="" loading="lazy" /> : null}
                      <Icon name="chevronRight" size={16} />
                    </button>
                  </li>
                );
              })}
            </ol>
          ) : (
            <EmptyState icon={filter === 'photos' ? 'camera' : 'history'} title={filter === 'photos' ? 'Nenhuma foto guardada' : 'Nenhum marco ainda'}>
              {filter === 'photos' ? 'As fotos das suas avaliações aparecem aqui, uma por data.' : 'Aumentos de carga e mudanças de plano aparecem aqui.'}
            </EmptyState>
          )}
          {days.length > limit ? <Button variant="ghost" size="sm" onClick={() => setLimit(limit + 20)}>Mostrar mais antigos</Button> : null}
        </div>
      )}
      <DaySheet days={data ?? []} index={index} sex={sex} onMove={(i) => setOpenDate(data?.[i]?.date ?? null)} onClose={() => setOpenDate(null)}
        onShowBody={(s) => { setOpenDate(null); onShowBody(s); }} />
    </Card>
  );
}

function DaySheet({ days, index, sex, onMove, onClose, onShowBody }: {
  days: TimelineDay[]; index: number; sex: Sex; onMove: (i: number) => void; onClose: () => void; onShowBody: (s: BodySnapshot) => void;
}) {
  const [view, setView] = useState<PhotoView>('front');
  const day = days[index];
  const photos = day ? photosOf(day) : [];
  const photo = photos.find((p) => p.view === view) ?? photos[0];
  const start = days[days.length - 1];
  const delta = day && start && day !== start ? day.snapshot.weightKg - start.snapshot.weightKg : null;
  return (
    <Sheet open={!!day} onClose={onClose} title={day ? longDate(day.date) : ''}>
      {day ? (
        <div className="stack">
          <div className="row-between">
            <Button variant="ghost" size="sm" icon="chevronLeft" disabled={index >= days.length - 1} onClick={() => onMove(index + 1)}>Dia anterior</Button>
            <Button variant="ghost" size="sm" disabled={index <= 0} onClick={() => onMove(index - 1)}>Dia seguinte</Button>
          </div>
          {photo ? (
            <div className="stack-sm">
              {photos.length > 1 ? <Segmented label="Ângulo" value={photo.view} onChange={setView} options={VIEWS.filter((v) => photos.some((p) => p.view === v.view)).map((v) => ({ value: v.view, label: v.label }))} /> : null}
              <img key={photo.id} className="tl-photo" src={photoUrl(photo.id)} alt={`Sua foto em ${longDate(day.date)}`} />
            </div>
          ) : null}
          <dl className="kv">
            <dt>Peso</dt><dd>{formatKg(day.snapshot.weightKg)}{day.weightKg === null ? <span className="faint"> (último registro)</span> : null}</dd>
            {delta !== null ? <><dt>Desde o início</dt><dd>{formatDelta(delta, 'kg')}</dd></> : null}
            {MEASURE_KEYS.filter((k) => day.tape[k]).map((k) => <Row key={k} label={`${MEASURE_LABEL[k]} (fita)`} value={formatCm(day.tape[k])} />)}
          </dl>
          {day.events.length ? <ul className="tl-events">{day.events.map((e, i) => (
            <li key={i} className="small tl-event"><Icon name={eventIcon(e)} size={16} /><span>{eventText(e)}{e.type === 'record' ? <span className="faint"> (antes {formatNumber(e.previousKg)} kg)</span> : null}</span></li>
          ))}</ul> : null}
          <Button variant="secondary" block onClick={() => onShowBody(day.snapshot)}>Ver o boneco deste dia</Button>
          {day.scans.map((s) => <DayScan key={s.id} scan={s} sex={sex} />)}
        </div>
      ) : null}
    </Sheet>
  );
}

const Row = ({ label, value }: { label: string; value: string }) => <><dt>{label}</dt><dd>{value}</dd></>;

function DayScan({ scan, sex }: { scan: BodyScan; sex: Sex }) {
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  useEffect(() => setConfirm(false), [scan.id]);
  const del = useMutation((api) => api.deleteBodyScan(scan.id), { invalidate: ['body'], onSuccess: () => toast.show('Avaliação apagada', 'success') });
  return (
    <section className="stack tl-scan">
      <h3>Avaliação corporal</h3>
      <ScanResult scan={scan} sex={sex} />
      {confirm ? (
        <div className="row">
          <Button variant="ghost" className="grow" onClick={() => setConfirm(false)}>Cancelar</Button>
          <Button variant="danger" className="grow" loading={del.pending} onClick={() => del.run().catch((e) => toast.show(friendlyError(e), 'error'))}>Apagar de vez</Button>
        </div>
      ) : <Button variant="ghost" icon="trash" onClick={() => setConfirm(true)}>Apagar avaliação e fotos</Button>}
    </section>
  );
}
