'use client';

import { useMemo, useRef, useState } from 'react';
import type { BodyInsights, BodySnapshot, Measurements, MetricLine, MuscleGroup, ProgressEntry } from '@linesfit/contracts';
import { useApi, useMutation } from '@/lib/api/hooks';
import { formatCm, formatDelta, formatKg, formatNumber, formatRelative, formatShortDate, localIsoDate } from '@/lib/format';
import { MUSCLE_LABEL, MUSCLE_STATE_LABEL } from '@/lib/labels';
import { muscleVisual } from '@/lib/muscles';
import { useToast } from '@/components/ui/Toast';
import { Button, Card, CardHead, EmptyState, ErrorState, PageHead, Skeleton, StatusPill } from '@/components/ui/primitives';
import { Sparkline, WeightChart } from '@/components/ui/charts';
import { DecimalField } from '@/components/ui/inputs';
import { Sheet } from '@/components/ui/Sheet';
import { Hologram } from '@/components/hologram/Hologram';
import { helixLook } from '@/components/hologram/looks';
import { CardioHistoryCard } from '@/components/activity/Activity';
import { TimelineCard } from '@/components/body/Timeline';
import { BodyScanCard } from '@/components/body/BodyScan';
import { Icon } from '@/components/ui/Icon';
import { friendlyError } from '@/lib/api/errors';

const MEASURES: Array<{ key: keyof Measurements; label: string; min: number; max: number }> = [
  { key: 'shouldersCm', label: 'Ombros', min: 70, max: 180 }, { key: 'chestCm', label: 'Peito', min: 50, max: 200 }, { key: 'armCm', label: 'Braço', min: 15, max: 70 },
  { key: 'waistCm', label: 'Cintura', min: 40, max: 200 }, { key: 'hipCm', label: 'Quadril', min: 50, max: 200 }, { key: 'thighCm', label: 'Coxa', min: 30, max: 100 },
  { key: 'calfCm', label: 'Panturrilha', min: 20, max: 70 }, { key: 'neckCm', label: 'Pescoço', min: 25, max: 60 },
];

export function EvolucaoScreen() {
  const body = useApi('body', (api) => api.body());
  const progress = useApi('progress', (api) => api.listProgress());
  const [selected, setSelected] = useState<MuscleGroup | null>(null);
  const [sheet, setSheet] = useState(false);
  const [at, setAt] = useState<BodySnapshot | null>(null);
  const holo = useRef<HTMLDivElement>(null);
  const showBody = (s: BodySnapshot) => {
    setAt(s);
    holo.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <>
      <PageHead title="Evolução" action={<Button variant="secondary" size="sm" icon="plus" onClick={() => setSheet(true)}>Registrar</Button>} />
      <div className="grid-2 grid-2--wide-left">
        <div className="stack" ref={holo} style={{ scrollMarginTop: 72 }}>
          <Card className="holo-card reveal" tone="accent" aria-label="Holograma do corpo">
            {body.error && !body.data ? <ErrorState error={body.error} onRetry={() => void body.reload()} /> : body.data ? (
              <Hologram insights={body.data} selected={selected} onSelect={setSelected} at={at} onClearAt={() => setAt(null)} />
            ) : <Skeleton height={460} radius={14} />}
          </Card>
          <BodyScanCard sex={body.data?.sex ?? 'male'} />
          <TimelineCard sex={body.data?.sex ?? 'male'} onShowBody={showBody} />
        </div>
        <div className="stack">
          {body.data ? <MusclePanel insights={body.data} selected={selected} onClear={() => setSelected(null)} /> : <Skeleton height={160} radius={18} />}
          <WeightCard insights={body.data} progress={progress.data} loading={progress.loading} error={progress.error} onAdd={() => setSheet(true)} />
          <CardioHistoryCard />
          <MeasuresCard progress={progress.data} onAdd={() => setSheet(true)} />
          {body.data ? <LinesCard lines={body.data.lines} /> : null}
        </div>
      </div>
      <ProgressSheet open={sheet} onClose={() => setSheet(false)} last={progress.data?.[0]} />
    </>
  );
}

function MusclePanel({ insights, selected, onClear }: { insights: BodyInsights; selected: MuscleGroup | null; onClear: () => void }) {
  if (!selected) {
    const counts = { trained: 0, recovering: 0, focus: 0, idle: 0 };
    insights.muscles.forEach((m) => { counts[m.state]++; });
    return (
      <Card className="reveal reveal-2">
        <CardHead title="Músculos nos últimos 7 dias" sub="Toque numa região do corpo para ver séries e recuperação." />
        <div className="legend-grid">
          {(Object.keys(counts) as Array<keyof typeof counts>).map((k) => (
            <div key={k} className="legend-grid__item">
              <i style={{ background: muscleVisual(k).color }} aria-hidden="true" />
              <span className="small">{MUSCLE_STATE_LABEL[k]}</span>
              <span className="num">{counts[k]}</span>
            </div>
          ))}
        </div>
      </Card>
    );
  }
  const m = insights.muscles.find((x) => x.muscle === selected);
  const v = muscleVisual(m?.state);
  const pct = m && m.targetSets > 0 ? Math.min(100, (m.weeklySets / m.targetSets) * 100) : 0;
  return (
    <Card className="muscle-panel reveal" aria-live="polite">
      <div className="row-between">
        <div>
          <span className="eyebrow">Região selecionada</span>
          <h2 style={{ color: v.color }}>{MUSCLE_LABEL[selected]}</h2>
        </div>
        <button type="button" className="btn btn--ghost btn--icon" onClick={onClear} aria-label="Limpar seleção"><Icon name="close" /></button>
      </div>
      {m ? (
        <div className="stack" style={{ marginTop: 12 }}>
          <span className="pill" style={{ color: v.color }}><span className="pill__dot" />{MUSCLE_STATE_LABEL[m.state]}</span>
          <div>
            <div className="row-between small"><span className="muted">Séries na semana</span><span className="num">{formatNumber(m.weeklySets)} / {m.targetSets}</span></div>
            <div className="macro-bar__track" style={{ marginTop: 6 }}><div className="macro-bar__fill" style={{ width: `${pct}%`, color: v.color }} /></div>
          </div>
          <p className="small muted">
            {m.lastTrainedAt ? `Último estímulo direto ${formatRelative(m.lastTrainedAt)}.` : 'Sem treino direto registrado ainda.'}{' '}
            {m.state === 'focus' ? 'O coach está priorizando esta região — veja as propostas.' : m.state === 'recovering' ? 'Ainda em recuperação: evite treinar pesado hoje.' : m.state === 'idle' ? 'Abaixo do volume ideal nesta semana.' : 'Volume em dia.'}
          </p>
        </div>
      ) : <p className="small muted">Sem dados para esta região.</p>}
    </Card>
  );
}

function WeightCard({ insights, progress, loading, error, onAdd }: { insights: BodyInsights | undefined; progress: ProgressEntry[] | undefined; loading: boolean; error: unknown; onAdd: () => void }) {
  const points = useMemo(() => (progress ?? []).filter((p) => p.weightKg !== null).map((p) => ({ date: localIsoDate(new Date(p.recordedAt)), value: p.weightKg! })).sort((a, b) => a.date.localeCompare(b.date)), [progress]);
  const line = insights?.lines.find((l) => l.id === 'weight');
  const last = points[points.length - 1];
  const first = points[0];
  return (
    <Card className="reveal reveal-3">
      <CardHead eyebrow="Peso" title={last ? formatKg(last.value) : 'Sem pesagens'}
        sub={first && last && points.length > 1 ? `${formatDelta(last.value - first.value, 'kg')} desde ${formatShortDate(first.date)}` : undefined}
        action={line ? <StatusPill level={line.favorable === null ? 'neutral' : line.favorable ? 'on_track' : 'attention'}>{line.trend === 'up' ? 'Subindo' : line.trend === 'down' ? 'Descendo' : line.trend === 'flat' ? 'Estável' : 'Sem tendência'}</StatusPill> : undefined} />
      {error && !progress ? <ErrorState error={error} /> : loading && !progress ? <Skeleton height={180} /> : points.length >= 2 ? (
        <WeightChart points={points} />
      ) : (
        <EmptyState icon="scale" title="Registre seu peso" action={<Button variant="secondary" size="sm" icon="plus" onClick={onAdd}>Registrar peso</Button>}>
          Pese-se 2× por semana, em jejum. A linha só aparece com dados reais.
        </EmptyState>
      )}
    </Card>
  );
}

function MeasuresCard({ progress, onAdd }: { progress: ProgressEntry[] | undefined; onAdd: () => void }) {
  const rows = useMemo(() => {
    const sorted = [...(progress ?? [])].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
    return MEASURES.map((m) => {
      const withVal = sorted.filter((p) => p.measurements[m.key] !== undefined);
      const f = withVal[0];
      const l = withVal[withVal.length - 1];
      return { ...m, first: f?.measurements[m.key], last: l?.measurements[m.key], date: l?.recordedAt, count: withVal.length };
    }).filter((r) => r.count > 0);
  }, [progress]);
  return (
    <Card className="reveal reveal-4">
      <CardHead title="Medidas" action={<Button variant="ghost" size="sm" icon="ruler" onClick={onAdd}>Medir</Button>} />
      {!progress ? <Skeleton height={140} /> : rows.length ? (
        <table className="measures">
          <thead><tr><th scope="col">Medida</th><th scope="col">Início</th><th scope="col">Atual</th><th scope="col">Δ</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const d = r.first !== undefined && r.last !== undefined ? r.last - r.first : null;
              const good = d === null || d === 0 ? '' : (r.key === 'waistCm' ? (d < 0 ? 'text-green' : 'text-amber') : d > 0 ? 'text-green' : 'text-amber');
              return (
                <tr key={r.key}>
                  <th scope="row">{r.label}</th>
                  <td className="num">{formatCm(r.first)}</td>
                  <td className="num">{formatCm(r.last)}</td>
                  <td className={`num ${good}`}>{r.count > 1 && d !== null ? formatDelta(d, '', 1) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : <EmptyState icon="ruler" title="Nenhuma medida ainda">Medidas com fita deixam o holograma fiel ao seu corpo.</EmptyState>}
    </Card>
  );
}

function LinesCard({ lines }: { lines: MetricLine[] }) {
  return (
    <Card>
      <CardHead title="Métricas" sub="Cada ponto é um registro seu." />
      <ul className="list">
        {lines.map((l) => {
          const v = helixLook(l); // mesma cor da hélice e da legenda do holograma
          const last = l.points[l.points.length - 1];
          return (
            <li key={l.id} className="list__item">
              <span className="line-dot" style={{ background: v.color }} aria-hidden="true" />
              <div className="list__main">
                <p className="list__title">{l.label}</p>
                <p className="list__sub mono">{last ? `${formatNumber(last.value)} ${l.unit}` : 'sem registros'} · {l.points.length} pts</p>
              </div>
              <Sparkline values={l.points.slice(-24).map((p) => p.value)} color={v.color} width={96} height={32} label={`${l.label}: ${l.points.length} registros, tendência ${l.trend === 'up' ? 'de alta' : l.trend === 'down' ? 'de queda' : l.trend === 'flat' ? 'estável' : 'indefinida'}`} />
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function ProgressSheet({ open, onClose, last }: { open: boolean; onClose: () => void; last: ProgressEntry | undefined }) {
  const toast = useToast();
  const [weight, setWeight] = useState<number | null>(null);
  const [m, setM] = useState<Measurements>({});
  const [showMeasures, setShowMeasures] = useState(false);
  const [notes, setNotes] = useState('');
  const save = useMutation((api) => api.addProgress({
    ...(weight !== null ? { weightKg: weight } : {}), measurements: m, notes: notes.trim(),
  }), {
    invalidate: ['progress', 'body', 'status', 'today'],
    onSuccess: () => {
      toast.show('Registro salvo. Holograma atualizado.', 'success');
      setWeight(null); setM({}); setNotes(''); setShowMeasures(false);
      onClose();
    },
  });
  const hasData = weight !== null || Object.keys(m).length > 0;
  const validWeight = (weight === null || (weight >= 30 && weight <= 300)) && MEASURES.every((f) => { const v = m[f.key]; return v === undefined || (v >= f.min && v <= f.max); });
  return (
    <Sheet open={open} onClose={onClose} title="Registrar progresso"
      footer={<Button variant="primary" size="lg" block onClick={() => save.run().catch(() => {})} disabled={!hasData || !validWeight} loading={save.pending}>Salvar</Button>}>
      <DecimalField label="Peso" unit="kg" value={weight} onChange={setWeight} min={30} max={300} placeholder={last?.weightKg ? formatNumber(last.weightKg) : '75'} hint="De manhã, em jejum, após ir ao banheiro." />
      <button type="button" className="btn btn--ghost btn--sm" style={{ alignSelf: 'flex-start' }} aria-expanded={showMeasures} onClick={() => setShowMeasures((v) => !v)}>
        <Icon name={showMeasures ? 'chevronDown' : 'chevronRight'} size={16} /> Medidas com fita (opcional)
      </button>
      {showMeasures ? (
        <div className="grid-cards">
          {MEASURES.map((f) => (
            <DecimalField key={f.key} label={f.label} unit="cm" min={f.min} max={f.max} value={m[f.key] ?? null} onChange={(v) => setM((x) => { const n = { ...x }; if (v === null) delete n[f.key]; else n[f.key] = v; return n; })} />
          ))}
        </div>
      ) : null}
      <div className="field">
        <label className="field__label" htmlFor="pnotes">Notas (opcional)</label>
        <input id="pnotes" className="input" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: após viagem, retendo líquido" />
      </div>
      {save.error ? <p className="field__error" role="alert">{friendlyError(save.error)}</p> : null}
    </Sheet>
  );
}
