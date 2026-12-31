'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { BodyScan, FatArea, Measurements, PhotoView, Sex } from '@linesfit/contracts';
import { MEASURE_KEYS } from '@linesfit/contracts';
import { API_URL, getApi } from '@/lib/api';
import { friendlyError } from '@/lib/api/errors';
import { invalidate, useApi, useMutation } from '@/lib/api/hooks';
import { formatCm, formatKg, formatShortDate, localIsoDate, parseIsoDate } from '@/lib/format';
import { fileToJpegBase64 } from '@/lib/image';
import { MUSCLE_LABEL } from '@/lib/labels';
import { Icon } from '@/components/ui/Icon';
import { DecimalField } from '@/components/ui/inputs';
import { Button, Card, CardHead, EmptyState, ErrorState, Segmented, Skeleton, cx } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/Sheet';

export const VIEWS: Array<{ view: PhotoView; label: string; how: string }> = [
  { view: 'front', label: 'Frente', how: 'Braços um pouco afastados do corpo.' },
  { view: 'side', label: 'Lado', how: 'De perfil, braços à frente do corpo.' },
  { view: 'back', label: 'Costas', how: 'Mesma pose da frente.' },
];
const FAT_AREA_LABEL: Record<FatArea, string> = {
  abdomen: 'abdômen', flanks: 'laterais da cintura', lower_back: 'lombar', chest: 'peito', arms: 'braços', hips: 'quadril', thighs: 'coxas',
};
export const MEASURE_LABEL: Record<keyof Measurements, string> = {
  shouldersCm: 'Ombros', chestCm: 'Peito', armCm: 'Braço', waistCm: 'Cintura', hipCm: 'Quadril', thighCm: 'Coxa', calfCm: 'Panturrilha', neckCm: 'Pescoço',
};
const REPEAT_DAYS = 28;

export interface ScanDraft { photos: Array<{ view: PhotoView; base64: string; url: string }>; analyze: boolean; store: boolean }
export const EMPTY_SCAN: ScanDraft = { photos: [], analyze: false, store: false };

/** Só o ano é conhecido: no ano em que faz 18 ainda pode ter 17. */
export const isAdult = (birthYear: number | null): boolean => !!birthYear && new Date().getFullYear() - birthYear > 18;
/** Sem fotos pode seguir; com fotos precisa da de frente e das autorizações. */
export const scanReady = (d: ScanDraft): boolean => !d.photos.length || (d.photos.some((p) => p.view === 'front') && d.analyze);
export const photoUrl = (id: string): string => `${API_URL.replace(/\/+$/, '')}/v1/body/photos/${id}`;

export async function sendScan(draft: ScanDraft, tape: Measurements): Promise<BodyScan> {
  const api = getApi();
  const current = await api.listConsents();
  const granted = (p: string) => current.some((c) => c.purpose === p && c.decision === 'granted');
  // 1.1: inclui o envio à OpenAI
  if (draft.analyze && !current.some((c) => c.purpose === 'ai_analysis' && c.decision === 'granted' && c.documentVersion === '1.1')) await api.consent({ purpose: 'ai_analysis', decision: 'granted', documentVersion: '1.1' });
  if (draft.store && !granted('photo_storage')) await api.consent({ purpose: 'photo_storage', decision: 'granted', documentVersion: '1.0' });
  return api.createBodyScan({ photos: draft.photos.map((p) => ({ view: p.view, imageBase64: p.base64 })), tape });
}

/* ---------------------------- Fotos ---------------------------- */

export function ScanForm({ draft, onChange, storing = false }: { draft: ScanDraft; onChange: (d: ScanDraft) => void; /** já autorizou guardar antes */ storing?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<PhotoView>('front');
  const [editing, setEditing] = useState<{ view: PhotoView; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const put = (view: PhotoView, url: string) => {
    onChange({ ...draft, photos: [...draft.photos.filter((p) => p.view !== view), { view, url, base64: url.slice(url.indexOf(',') + 1) }] });
    setEditing(null);
  };
  const pick = async (file: File) => {
    setError(null);
    try {
      const { previewUrl } = await fileToJpegBase64(file);
      if (target.current === 'back') put('back', previewUrl);
      else setEditing({ view: target.current, url: previewUrl });
    } catch (e) { setError(friendlyError(e)); }
  };

  if (editing) return <FaceCover url={editing.url} onCancel={() => setEditing(null)} onDone={(url) => put(editing.view, url)} />;
  return (
    <div className="stack">
      <input ref={input} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-label="Escolher foto do corpo"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) void pick(f); e.target.value = ''; }} />
      <div className="scan-slots">
        {VIEWS.map((v) => {
          const photo = draft.photos.find((p) => p.view === v.view);
          return (
            <div key={v.view} className="scan-slot">
              <button type="button" className={cx('scan-slot__btn', photo && 'has-img')} aria-label={`${photo ? 'Trocar' : 'Adicionar'} foto: ${v.label}`}
                onClick={() => { target.current = v.view; input.current?.click(); }}>
                {photo ? <img src={photo.url} alt="" /> : <><PoseGuide side={v.view === 'side'} /><Icon name="camera" size={22} /></>}
              </button>
              <p className="small">{v.label}{v.view === 'front' ? '' : <span className="faint"> (opcional)</span>}</p>
              {photo ? <button type="button" className="btn btn--ghost btn--sm" onClick={() => onChange({ ...draft, photos: draft.photos.filter((p) => p.view !== v.view) })}>Remover</button> : <p className="tiny faint">{v.how}</p>}
            </div>
          );
        })}
      </div>
      <p className="small muted">Corpo inteiro na foto, dos pés à cabeça, com roupa justa (short ou top) e boa luz. Celular na altura da cintura, a uns 3 metros.</p>
      {error ? <p className="field__error" role="alert">{error}</p> : null}
      {draft.photos.length ? (
        <div className="stack-sm">
          <Check checked={draft.analyze} onChange={(analyze) => onChange({ ...draft, analyze })} title="Autorizo analisar estas fotos com IA"
            sub="Elas vão para o kie.ai, que usa um modelo da OpenAI e pode manter registros por até 2 meses. O rosto vai coberto." />
          {storing ? <p className="small muted">Suas fotos ficam guardadas em espaço privado. Para parar ou apagar, vá em Perfil.</p> : (
            <Check checked={draft.store} onChange={(store) => onChange({ ...draft, store })} title="Guardar as fotos para ver minha evolução"
              sub="Ficam em espaço privado, só na sua conta. Sem marcar, a foto é descartada depois da análise." />
          )}
          {!draft.photos.some((p) => p.view === 'front') ? <p className="small text-amber">Falta a foto de frente.</p> : null}
        </div>
      ) : null}
    </div>
  );
}

function Check({ checked, onChange, title, sub }: { checked: boolean; onChange: (v: boolean) => void; title: string; sub: string }) {
  return (
    <label className="scan-check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span><span className="small">{title}</span><span className="tiny faint">{sub}</span></span>
    </label>
  );
}

function PoseGuide({ side }: { side: boolean }) {
  return (
    <svg viewBox="0 0 60 120" aria-hidden="true" className="scan-pose">
      <circle cx="30" cy="14" r="8" />
      <path d={side ? 'M26 25h8l3 22-2 18 1 46h-9l-2-46-2-18z' : 'M20 26h20l12 36-4 2-10-24-1 24 2 48h-7l-2-44-2 44h-7l2-48-1-24-10 24-4-2z'} />
    </svg>
  );
}

/** Tarja sobre o rosto, aplicada no aparelho: a foto original não sai daqui. */
function FaceCover({ url, onCancel, onDone }: { url: string; onCancel: () => void; onDone: (url: string) => void }) {
  const [box, setBox] = useState({ x: 0.5, y: 0.13, r: 0.06 });
  const [ratio, setRatio] = useState(0.75);
  const img = useRef<HTMLImageElement>(null);
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.type === 'pointermove' && !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId);
    const b = e.currentTarget.getBoundingClientRect();
    const at = (v: number) => Math.min(1, Math.max(0, v));
    setBox((x) => ({ ...x, x: at((e.clientX - b.left) / b.width), y: at((e.clientY - b.top) / b.height) }));
  };
  const nudge = (e: React.KeyboardEvent) => {
    const d = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }[e.key];
    if (!d) return;
    e.preventDefault();
    setBox((x) => ({ ...x, x: Math.min(1, Math.max(0, x.x + d[0]!)), y: Math.min(1, Math.max(0, x.y + d[1]!)) }));
  };
  const apply = () => {
    const el = img.current;
    if (!el?.naturalWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = el.naturalWidth;
    canvas.height = el.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(el, 0, 0);
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.ellipse(box.x * canvas.width, box.y * canvas.height, box.r * canvas.height * 0.8, box.r * canvas.height, 0, 0, Math.PI * 2);
    ctx.fill();
    onDone(canvas.toDataURL('image/jpeg', 0.85));
  };
  return (
    <div className="stack">
      <p className="small"><strong>Cubra o rosto.</strong> Arraste a tarja até ele, deixando o topo do cabelo de fora, porque a altura serve de régua.</p>
      <div className="face-cover" tabIndex={0} role="application" aria-label="Posição da tarja. Use as setas para mover." onPointerDown={move} onPointerMove={move} onKeyDown={nudge}>
        <img ref={img} src={url} alt="Foto escolhida" draggable={false} onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} />
        <span aria-hidden="true" style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, height: `${box.r * 200}%`, width: `${(box.r * 160) / ratio}%` }} />
      </div>
      <label className="small">Tamanho da tarja
        <input className="range" type="range" min={2} max={20} step={0.5} value={box.r * 100} onChange={(e) => setBox((x) => ({ ...x, r: Number(e.target.value) / 100 }))} />
      </label>
      <div className="row">
        <Button variant="ghost" onClick={onCancel}>Cancelar</Button>
        <Button variant="primary" className="grow" onClick={apply}>O rosto está coberto</Button>
      </div>
    </div>
  );
}

/* -------------------------- Resultado -------------------------- */

const list = (xs: string[]) => xs.length > 1 ? `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}` : xs[0] ?? '';

export function ScanResult({ scan, sex }: { scan: BodyScan; sex: Sex }) {
  const fat = scan.bodyFat;
  const measures = MEASURE_KEYS.filter((k) => scan.tape[k] ?? scan.estimated[k]);
  return (
    <div className="stack">
      {fat ? (
        <div>
          <p className="eyebrow">Gordura corporal estimada</p>
          <p className="scan-fat">{fat.low}–{fat.high}<small>%</small></p>
          <p className="small muted">
            {fat.source === 'tape_photo' ? 'Calculada com a fita e a foto.' : fat.source === 'tape' ? 'Calculada só com a fita.' : 'Calculada só com a foto.'}
            {fat.source !== 'photo' ? '' : ` Para uma faixa menor, meça cintura e pescoço${sex === 'female' ? ' e quadril' : ''}.`}
          </p>
        </div>
      ) : null}
      {scan.fatAreas.length || scan.strong.length || scan.lagging.length || scan.posture.length ? (
        <dl className="kv">
          {scan.fatAreas.length ? <><dt>Acumula mais em</dt><dd>{list(scan.fatAreas.map((a) => FAT_AREA_LABEL[a]))}</dd></> : null}
          {scan.strong.length ? <><dt>Pontos fortes</dt><dd>{list(scan.strong.map((m) => MUSCLE_LABEL[m].toLowerCase()))}</dd></> : null}
          {scan.lagging.length ? <><dt>Para desenvolver</dt><dd>{list(scan.lagging.map((m) => MUSCLE_LABEL[m].toLowerCase()))}</dd></> : null}
          {scan.posture.length ? <><dt>Postura</dt><dd>{scan.posture.join(' ')}</dd></> : null}
        </dl>
      ) : null}
      {measures.length ? (
        <table className="measures">
          <thead><tr><th scope="col">Medida</th><th scope="col">Valor</th><th scope="col">Origem</th></tr></thead>
          <tbody>{measures.map((k) => (
            <tr key={k}><th scope="row">{MEASURE_LABEL[k]}</th><td className="num">{scan.tape[k] ? formatCm(scan.tape[k]) : `~${formatCm(Math.round(scan.estimated[k]!))}`}</td><td className="small muted">{scan.tape[k] ? 'fita' : 'foto'}</td></tr>
          ))}</tbody>
        </table>
      ) : null}
      {scan.notes.map((n) => <p key={n} className="small muted">{n}</p>)}
      {scan.proposals ? <p className="small">O coach deixou {scan.proposals === 1 ? 'uma sugestão' : `${scan.proposals} sugestões`} para o seu plano. <Link href="/coach">Ver e decidir</Link></p> : null}
      <p className="tiny faint">Estimativa para acompanhar a tendência, não é exame. O erro pode passar de 3 pontos.</p>
    </div>
  );
}

/* -------------------------- Evolução --------------------------- */

export function BodyScanCard({ sex }: { sex: Sex }) {
  const scans = useApi('bodyScans', (api) => api.listBodyScans());
  const profile = useApi('profile', (api) => api.getProfile());
  const [open, setOpen] = useState(false);
  const birthYear = profile.data?.interview?.birthYear ?? null;
  const all = scans.data ?? [];
  const last = all[0];
  if (birthYear && !isAdult(birthYear)) return null;
  const days = last ? Math.round((parseIsoDate(localIsoDate()).getTime() - parseIsoDate(last.date).getTime()) / 86_400_000) : null;
  const wait = days === null ? 0 : REPEAT_DAYS - days;
  return (
    <Card className="reveal reveal-2">
      <CardHead title="Avaliação corporal" sub={days === null ? undefined : wait > 0 ? `Próxima em ${wait} ${wait === 1 ? 'dia' : 'dias'}` : 'Já dá para fazer uma nova'}
        action={last ? <Button variant={wait > 0 ? 'ghost' : 'secondary'} size="sm" icon="camera" onClick={() => setOpen(true)}>Nova</Button> : undefined} />
      {scans.error && !scans.data ? <ErrorState error={scans.error} onRetry={() => void scans.reload()} /> : !scans.data ? <Skeleton height={160} /> : !last ? (
        <EmptyState icon="camera" title="Registre seu ponto de partida" action={<Button variant="secondary" size="sm" icon="camera" onClick={() => setOpen(true)}>Fazer avaliação</Button>}>
          Com fotos, o app estima gordura e medidas e guarda o antes e depois.
        </EmptyState>
      ) : (
        <div className="stack">
          <Compare scans={all} />
        </div>
      )}
      <ScanSheet open={open} onClose={() => setOpen(false)} sex={sex} />
    </Card>
  );
}

/** Mesma pose, primeira e última (ou as datas escolhidas), lado a lado. */
function Compare({ scans }: { scans: BodyScan[] }) {
  const [view, setView] = useState<PhotoView>('front');
  const [pick, setPick] = useState<{ before: string | null; after: string | null }>({ before: null, after: null });
  const views = VIEWS.filter((v) => scans.some((s) => s.photos.some((p) => p.view === v.view)));
  const active = views.some((v) => v.view === view) ? view : views[0]?.view;
  if (!active) return null;
  const withView = scans.filter((s) => s.photos.some((p) => p.view === active));
  const after = withView.find((s) => s.id === pick.after) ?? withView[0]!;
  const before = withView.find((s) => s.id === pick.before) ?? withView[withView.length - 1]!;
  const sides = withView.length > 1 ? [{ key: 'before' as const, scan: before, label: 'Antes' }, { key: 'after' as const, scan: after, label: 'Depois' }] : [{ key: 'after' as const, scan: after, label: 'Ponto de partida' }];
  return (
    <div className="stack-sm">
      {views.length > 1 ? <Segmented label="Ângulo" value={active} onChange={setView} options={views.map((v) => ({ value: v.view, label: v.label }))} /> : null}
      <div className={cx('scan-compare', sides.length === 1 && 'scan-compare--one')}>
        {sides.map(({ key, scan, label }) => (
          <figure key={key}>
            <img src={photoUrl(scan.photos.find((p) => p.view === active)!.id)} alt={`${label}, ${formatShortDate(scan.date)}`} loading="lazy" />
            <figcaption>
              {withView.length > 2 ? (
                <select className="input" aria-label={label} value={scan.id} onChange={(e) => setPick((x) => ({ ...x, [key]: e.target.value }))}>
                  {withView.map((s) => <option key={s.id} value={s.id}>{formatShortDate(s.date)}</option>)}
                </select>
              ) : <span className="small">{label} · {formatShortDate(scan.date)}</span>}
              <span className="tiny faint">{formatKg(scan.weightKg)}{scan.bodyFat ? ` · ${scan.bodyFat.low}–${scan.bodyFat.high}% de gordura` : ''}</span>
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}

function ScanSheet({ open, onClose, sex }: { open: boolean; onClose: () => void; sex: Sex }) {
  const consents = useApi('consents', (api) => api.listConsents());
  const storing = !!consents.data?.some((c) => c.purpose === 'photo_storage' && c.decision === 'granted');
  const [draft, setDraft] = useState<ScanDraft>(EMPTY_SCAN);
  const [tape, setTape] = useState<Measurements>({});
  const [result, setResult] = useState<BodyScan | null>(null);
  useEffect(() => { if (open) { setDraft(EMPTY_SCAN); setTape({}); setResult(null); } }, [open]);
  const run = useMutation(() => sendScan(draft, tape), {
    onSuccess: (s) => { setResult(s); void invalidate('bodyScans', 'body', 'progress', 'consents', 'coach', 'today', 'proposals'); },
  });
  const fields: Array<{ key: keyof Measurements; min: number; max: number; hint: string }> = [
    { key: 'waistCm', min: 40, max: 200, hint: 'Na altura do umbigo.' }, { key: 'neckCm', min: 25, max: 60, hint: 'Abaixo do pomo de adão.' },
    ...(sex === 'female' ? [{ key: 'hipCm' as const, min: 50, max: 200, hint: 'Na parte mais larga.' }] : []),
  ];
  const tapeOk = fields.every((f) => { const v = tape[f.key]; return v === undefined || (v >= f.min && v <= f.max); });
  return (
    <Sheet open={open} onClose={() => { if (!run.pending) onClose(); }} title={result ? 'Sua avaliação' : 'Avaliação corporal'}
      footer={result ? <Button variant="primary" size="lg" block onClick={onClose}>Pronto</Button>
        : <Button variant="primary" size="lg" block loading={run.pending} disabled={!draft.photos.length || !scanReady(draft) || !tapeOk} onClick={() => run.run().catch(() => {})}>{run.pending ? 'Analisando, até um minuto…' : 'Avaliar'}</Button>}>
      {result ? <ScanResult scan={result} sex={sex} /> : (
        <div className="stack">
          <ScanForm draft={draft} onChange={setDraft} storing={storing} />
          <div>
            <p className="small">Medidas com fita, para um percentual mais preciso (opcional)</p>
            <div className="grid-cards" style={{ marginTop: 8 }}>
              {fields.map((f) => (
                <DecimalField key={f.key} label={MEASURE_LABEL[f.key]} unit="cm" min={f.min} max={f.max} hint={f.hint} value={tape[f.key] ?? null}
                  onChange={(v) => setTape((x) => { const n = { ...x }; if (v === null) delete n[f.key]; else n[f.key] = v; return n; })} />
              ))}
            </div>
          </div>
          {run.error ? <p className="field__error" role="alert">{friendlyError(run.error)}</p> : null}
        </div>
      )}
    </Sheet>
  );
}
