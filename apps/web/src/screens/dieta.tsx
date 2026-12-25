'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { mealItemFromFood, portionCount, portionUnit, type Food, type Meal, type MealAnalysis, type MealItemInput, type MealType, type MenuSlot, type NutritionMenu, type PortionUnit } from '@linesfit/contracts';
import { formatPortion } from '@linesfit/contracts';
import { invalidate, revalidateSoon, useApi, useMutation } from '@/lib/api/hooks';
import { getApi } from '@/lib/api';
import { friendlyError, isApiError } from '@/lib/api/errors';
import { formatGrams, formatKcal, formatLongDate, formatNumber, formatTime, localIsoDate, parseIsoDate } from '@/lib/format';
import { MEAL_TYPE_LABEL, MEAL_TYPE_ORDER } from '@/lib/labels';
import { fileToJpegBase64 } from '@/lib/image';
import { useToast } from '@/components/ui/Toast';
import { Button, Card, CardHead, ErrorState, PageHead, Skeleton, StatusPill, cx } from '@/components/ui/primitives';
import { MacroBars } from '@/components/ui/charts';
import { NumberStepper } from '@/components/ui/inputs';
import { Sheet } from '@/components/ui/Sheet';
import { Icon } from '@/components/ui/Icon';
import { MealSuggestion, useAcceptOption } from '@/components/nutrition/MealSuggestion';

type Base = { grams: number; energyKcal: number; proteinGrams: number; carbohydrateGrams: number; fatGrams: number };
type DraftItem = MealItemInput & { key: string; base: Base | null; unit: PortionUnit | null };

const round1 = (n: number) => Math.round(n * 10) / 10;
let seq = 0;
const nextKey = () => `d${++seq}`;

/** Item pronto para ajustar: guarda os valores de partida e a medida caseira ("4 colheres de sopa" = 100 g). */
export function toDraft(it: MealItemInput): DraftItem {
  return {
    ...it, key: nextKey(), unit: it.grams ? portionUnit(it.portionDescription ?? '', it.grams) : null,
    base: it.grams ? { grams: it.grams, energyKcal: it.energyKcal, proteinGrams: it.proteinGrams, carbohydrateGrams: it.carbohydrateGrams, fatGrams: it.fatGrams } : null,
  };
}

export const itemFromFood = (food: Food, grams: number): DraftItem => ({
  ...toDraft(mealItemFromFood(food, grams)), unit: portionUnit(food.household.label, food.household.grams),
});

/** Reescala macros proporcionalmente à nova quantidade em gramas. */
export function rescaleItem(item: DraftItem, grams: number): DraftItem {
  const portionDescription = item.unit && grams > 0 ? formatPortion(item.unit, grams) : `${formatNumber(grams, 0)} g`;
  if (!item.base || item.base.grams <= 0) return { ...item, grams, portionDescription };
  const r = grams / item.base.grams;
  return {
    ...item, grams, portionDescription,
    energyKcal: Math.round(item.base.energyKcal * r), proteinGrams: round1(item.base.proteinGrams * r),
    carbohydrateGrams: round1(item.base.carbohydrateGrams * r), fatGrams: round1(item.base.fatGrams * r),
  };
}

function defaultMealType(d = new Date()): MealType {
  const h = d.getHours();
  if (h < 10) return 'breakfast';
  if (h < 15) return 'lunch';
  if (h < 18) return 'snack';
  if (h < 22) return 'dinner';
  return 'supper';
}

export function DietaScreen() {
  const [date, setDate] = useState(() => localIsoDate());
  const isToday = date === localIsoDate();
  const day = useApi(`nutrition:${date}`, (api) => api.nutritionDay(date));
  const menu = useApi(isToday ? 'nutrition:menu' : null, (api) => api.nutritionMenu());
  const [adding, setAdding] = useState<{ mealType: MealType; items?: MealItemInput[]; photo?: boolean } | null>(null);
  const accept = useAcceptOption();
  // atalho da tela Hoje: /dieta?registrar=foto
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('registrar') !== 'foto') return;
    window.history.replaceState(null, '', '/dieta');
    setAdding({ mealType: defaultMealType(), photo: true });
  }, []);
  const [toDelete, setToDelete] = useState<Meal | null>(null);
  const toast = useToast();
  const del = useMutation((api, id: string) => api.deleteMeal(id), {
    invalidate: ['nutrition', 'today', 'status', 'body'],
    onSuccess: () => { toast.show('Refeição removida', 'info'); setToDelete(null); },
  });

  const shift = (days: number) => {
    const d = parseIsoDate(date);
    d.setDate(d.getDate() + days);
    setDate(localIsoDate(d));
  };

  const byType = useMemo(() => {
    const map = new Map<MealType, Meal[]>();
    for (const m of day.data?.meals ?? []) map.set(m.mealType, [...(map.get(m.mealType) ?? []), m]);
    return map;
  }, [day.data]);
  const openSlots: MenuSlot[] = isToday ? (menu.data?.slots ?? []).filter((x) => x.status === 'open') : [];
  const planned = isToday && menu.data?.slots.length ? menu.data.slots.map((x) => x.mealType) : ['breakfast', 'lunch', 'snack', 'dinner'];
  const types = MEAL_TYPE_ORDER.filter((t) => planned.includes(t) || byType.has(t));

  return (
    <>
      <PageHead title="Dieta"
        action={isToday ? undefined : <Button variant="primary" size="sm" icon="plus" onClick={() => setAdding({ mealType: defaultMealType() })}>Registrar</Button>} />
      <div className="day-nav reveal">
        <button type="button" className="btn btn--ghost btn--icon" onClick={() => shift(-1)} aria-label="Dia anterior"><Icon name="chevronLeft" /></button>
        <span className="day-nav__label">{isToday ? 'Hoje' : formatLongDate(date)}</span>
        <button type="button" className="btn btn--ghost btn--icon" onClick={() => shift(1)} disabled={isToday} aria-label="Próximo dia"><Icon name="chevronRight" /></button>
      </div>

      {isToday ? (
        <div className="quick-log dieta-quick reveal">
          <button type="button" className="quick-log__text" onClick={() => setAdding({ mealType: defaultMealType() })}>O que você comeu?</button>
          <button type="button" className="btn btn--primary btn--icon" aria-label="Registrar por foto" onClick={() => setAdding({ mealType: defaultMealType(), photo: true })}><Icon name="camera" /></button>
        </div>
      ) : null}
      {day.error && !day.data ? <ErrorState error={day.error} onRetry={() => void day.reload()} /> : !day.data ? (
        <div className="stack"><Skeleton height={220} radius={18} /><Skeleton height={140} radius={18} /><Skeleton height={140} radius={18} /></div>
      ) : (
        <div className="grid-2">
          <div className="stack">
            <Card tone="accent" className="reveal reveal-2">
              <CardHead eyebrow="Metas do dia" title={day.data.targets ? `${formatKcal(day.data.totals.energyKcal)} de ${formatKcal(day.data.targets.energyKcal)}` : formatKcal(day.data.totals.energyKcal)}
                action={day.data.targets ? <StatusPill level="cyan">{day.data.targets.method === 'adaptive' ? 'TDEE adaptativo' : 'Fórmula'}</StatusPill> : undefined} />
              <MacroBars totals={day.data.totals} targets={day.data.targets} />
              {day.data.targets ? <details className="tiny faint why"><summary>Como calculei</summary><p>{day.data.targets.explanation}</p></details> : (
                <p className="small muted" style={{ marginTop: 'var(--s-3)' }}>Complete o perfil para calcular suas metas.</p>
              )}
            </Card>
          </div>
          <div className="stack">
            {types.map((t) => {
              const meals = byType.get(t) ?? [];
              const slot = openSlots.find((x) => x.mealType === t);
              return (
                <Card key={t} className="meal-group">
                  <div className="row-between">
                    <div>
                      <h2 className="card__title">{MEAL_TYPE_LABEL[t]}</h2>
                      <p className="tiny faint">{meals.length ? `${formatKcal(meals.reduce((a, m) => a + m.energyKcal, 0))} · ${formatNumber(meals.reduce((a, m) => a + m.proteinGrams, 0), 0)} g de proteína` : slot?.options.length ? 'Sugestão de hoje' : 'Nada registrado'}</p>
                    </div>
                    <Button variant="ghost" size="sm" icon="plus" onClick={() => setAdding({ mealType: t })} aria-label={`Registrar em ${MEAL_TYPE_LABEL[t]}`}>{slot?.options.length ? 'Outra coisa' : 'Registrar'}</Button>
                  </div>
                  {meals.map((m) => (
                    <div key={m.id} className="meal">
                      <div className="row-between">
                        <span className="tiny faint">{formatTime(m.eatenAt)}{m.source === 'photo' ? ' · foto' : ''}</span>
                        <button type="button" className="btn btn--ghost btn--icon btn--sm" onClick={() => setToDelete(m)} aria-label={`Remover refeição das ${formatTime(m.eatenAt)}`}><Icon name="trash" size={16} /></button>
                      </div>
                      <PortionList items={m.items} />
                    </div>
                  ))}
                  {slot?.options.length ? (
                    <MealSuggestion slot={slot} primary={slot === openSlots[0]} pending={accept.pending}
                      onAccept={(o) => accept.run(t, o)} onEdit={(o) => setAdding({ mealType: t, items: o.items })} />
                  ) : null}
                </Card>
              );
            })}
            {menu.data?.notes.map((n) => <p key={n} className="tiny faint">{n}</p>)}
            {isToday && menu.error ? <p className="small muted">Não consegui montar o cardápio agora. <button type="button" className="btn btn--ghost btn--sm" onClick={() => void menu.reload()}>Tentar de novo</button></p> : null}
          </div>
        </div>
      )}

      <AddMealSheet open={adding !== null} start={adding} frequent={menu.data?.frequent ?? []} date={date} onClose={() => setAdding(null)} />

      <Sheet open={toDelete !== null} onClose={() => setToDelete(null)} title="Remover refeição?"
        footer={<div className="row"><Button variant="secondary" className="grow" onClick={() => setToDelete(null)}>Cancelar</Button><Button variant="danger" className="grow" icon="trash" loading={del.pending} onClick={() => toDelete && del.run(toDelete.id).catch(() => {})}>Remover</Button></div>}>
        <p className="muted">{toDelete ? `${MEAL_TYPE_LABEL[toDelete.mealType]} das ${formatTime(toDelete.eatenAt)} · ${formatKcal(toDelete.energyKcal)}` : ''}</p>
        {del.error ? <p className="field__error">{friendlyError(del.error)}</p> : null}
      </Sheet>
    </>
  );
}

/* ================================================================== */

function PortionList({ items }: { items: MealItemInput[] }) {
  return (
    <ul className="meal__items">
      {items.map((it, i) => (
        <li key={`${it.name}${i}`}><span className="grow">{it.name}</span><span className="tiny faint">{it.portionDescription || (it.grams ? formatGrams(it.grams) : '')}</span><span className="num small">{formatNumber(it.energyKcal, 0)}</span></li>
      ))}
    </ul>
  );
}

function AddMealSheet({ open, start, frequent, date, onClose }: {
  open: boolean; start: { mealType: MealType; items?: MealItemInput[]; photo?: boolean } | null; frequent: NutritionMenu['frequent']; date: string; onClose: () => void;
}) {
  const toast = useToast();
  const [photo, setPhoto] = useState(false);
  const [mealType, setMealType] = useState<MealType>('lunch');
  const [items, setItems] = useState<DraftItem[]>([]);
  const [source, setSource] = useState<'manual' | 'photo'>('manual');
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    if (!start) return;
    setMealType(start.mealType);
    setItems((start.items ?? []).map(toDraft));
    setPhoto(start.photo ?? false);
    setSource('manual');
    setNote(null);
  }, [start]);

  const save = useMutation((api) => {
    const isToday = date === localIsoDate();
    const eatenAt = isToday ? new Date().toISOString() : new Date(parseIsoDate(date).setHours(12, 0, 0, 0)).toISOString();
    return api.createMeal({ mealType, source, eatenAt, items: items.map(({ key: _k, base: _b, unit: _u, ...it }) => it) });
  }, {
    invalidate: ['nutrition', 'today', 'status', 'body', 'coach'],
    onSuccess: () => { toast.show('Refeição salva', 'success'); revalidateSoon(); onClose(); },
  });
  const total = items.reduce((a, i) => ({ kcal: a.kcal + i.energyKcal, p: a.p + i.proteinGrams }), { kcal: 0, p: 0 });
  const add = (its: MealItemInput[]) => setItems((xs) => [...xs, ...its.map(toDraft)]);
  const repeat = [...frequent].sort((a, b) => Number(b.mealType === mealType) - Number(a.mealType === mealType)).slice(0, 4);

  return (
    <Sheet open={open} onClose={onClose} title="Registrar refeição"
      footer={
        <Button variant="primary" size="lg" block disabled={!items.length} loading={save.pending} onClick={() => save.run().catch(() => {})}>
          {items.length ? `Salvar · ${formatKcal(total.kcal)} · ${formatNumber(total.p, 0)} g prot` : 'Adicione algum alimento'}
        </Button>
      }>
      <select className="select" aria-label="Qual refeição" value={mealType} onChange={(e) => setMealType(e.target.value as MealType)}>
        {MEAL_TYPE_ORDER.map((t) => <option key={t} value={t}>{MEAL_TYPE_LABEL[t]}</option>)}
      </select>
      {photo ? (
        <PhotoAnalyze onItems={(its) => { setItems(its.map(toDraft)); setSource('photo'); }} onManual={() => setPhoto(false)} />
      ) : (
        <FoodEntry onPick={(f) => setItems((xs) => [...xs, itemFromFood(f, f.household.grams)])} onDescribed={(r) => { add(r.items); setNote(r.message); }} onPhoto={() => setPhoto(true)}>
          {!items.length && repeat.length ? (
            <div className="stack-sm">
              <h3 className="field__label">Repetir</h3>
              <ul className="food-list">
                {repeat.map((f) => (
                  <li key={f.id}><button type="button" onClick={() => add(f.items)}><span className="grow">{f.title}</span><span className="num small">{formatNumber(f.energyKcal, 0)} kcal</span></button></li>
                ))}
              </ul>
            </div>
          ) : null}
        </FoodEntry>
      )}
      {note && items.length ? <p className="small muted" role="status">{note}</p> : null}
      {items.length ? (
        <ul className="draft-items" aria-label="Itens da refeição">
          {items.map((it) => (
            <DraftRow key={it.key} item={it} onChange={(next) => setItems((xs) => xs.map((x) => (x.key === it.key ? next : x)))} onRemove={() => setItems((xs) => xs.filter((x) => x.key !== it.key))} />
          ))}
        </ul>
      ) : null}
      {save.error ? <p className="field__error" role="alert">{friendlyError(save.error)}</p> : null}
    </Sheet>
  );
}

/** Quantidade em colher, concha, unidade…; gramas só para quem quiser pesar. */
function DraftRow({ item, onChange, onRemove }: { item: DraftItem; onChange: (next: DraftItem) => void; onRemove: () => void }) {
  const [inGrams, setInGrams] = useState(false);
  const u = item.unit;
  const byUnit = u !== null && !inGrams;
  const count = u && item.grams ? portionCount(u, item.grams) : 0;
  const step = (dir: 1 | -1) => {
    if (!u) return;
    // de meia em meia abaixo de uma unidade; depois no passo da medida
    const by = dir < 0 && count <= 1 ? 0.5 : u.step;
    onChange(rescaleItem(item, Math.min(3000, Math.max(0.5, count + dir * by) * u.grams)));
  };
  return (
    <li>
      <div className="row-between">
        <div className="grow">
          <p className="list__title">{item.name}</p>
          <p className="tiny faint">{formatNumber(item.energyKcal, 0)} kcal · {formatNumber(item.proteinGrams, 0)} g de proteína{item.confidence === 'low' ? ' · confira a quantidade' : ''}</p>
        </div>
        <button type="button" className="btn btn--ghost btn--icon btn--sm" onClick={onRemove} aria-label={`Remover ${item.name}`}><Icon name="close" size={16} /></button>
      </div>
      {item.grams !== undefined ? (
        <div className="portion">
          {byUnit ? (
            <div className="portion__step" role="group" aria-label={`Quantidade de ${item.name}`}>
              <button type="button" aria-label="Diminuir" disabled={count <= 0.5} onClick={() => step(-1)}><Icon name="minus" size={18} /></button>
              <span aria-live="polite">{formatPortion(u, item.grams)}</span>
              <button type="button" aria-label="Aumentar" onClick={() => step(1)}><Icon name="plus" size={18} /></button>
            </div>
          ) : (
            <NumberStepper label="" unit="gramas" value={Math.round(item.grams)} step={10} min={0} max={3000} decimals={0} onChange={(v) => onChange(rescaleItem(item, v ?? 0))} />
          )}
          {u ? <button type="button" className="btn btn--ghost btn--sm" onClick={() => setInGrams(!inGrams)} aria-label={inGrams ? `Usar ${u.many}` : 'Informar em gramas'}>{inGrams ? u.one : `${formatNumber(item.grams, 0)} g`}</button> : null}
        </div>
      ) : null}
    </li>
  );
}

function FoodEntry({ onPick, onDescribed, onPhoto, children }: { onPick: (food: Food) => void; onDescribed: (r: MealAnalysis) => void; onPhoto: () => void; children: ReactNode }) {
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [needsConsent, setNeedsConsent] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(q.trim()), 250);
    return () => window.clearTimeout(t);
  }, [q]);
  const foods = useApi(debounced ? `foods:${debounced}` : null, (api) => api.foods(debounced));
  const describe = useMutation(async (api, grant: boolean) => {
    if (grant) {
      await api.consent({ purpose: 'ai_analysis', decision: 'granted', documentVersion: '1.0' });
      void invalidate('consents');
    }
    return api.describeMeal({ text: q.trim() });
  }, {
    onSuccess: (r) => {
      setNeedsConsent(false);
      if (r.items.length) { onDescribed(r); setQ(''); setDebounced(''); setProblem(null); } else setProblem(r.message);
    },
  });
  const send = (grant = false) => {
    if (q.trim().length < 2) return;
    setProblem(null);
    describe.run(grant).catch((e: unknown) => {
      if (isApiError(e) && e.status === 403) setNeedsConsent(true);
      else setProblem(friendlyError(e));
    });
  };

  return (
    <div className="stack-sm">
      <form className="quick-log" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input className="quick-log__text" aria-label="O que você comeu?" placeholder="2 ovos, 1 pão e café" value={q} maxLength={500} enterKeyHint="send" onChange={(e) => { setQ(e.target.value); setNeedsConsent(false); }} />
        {q.trim() ? <Button type="submit" variant="primary" size="sm" loading={describe.pending}>Calcular</Button>
          : <button type="button" className="btn btn--primary btn--icon" aria-label="Registrar por foto" onClick={onPhoto}><Icon name="camera" /></button>}
      </form>
      {needsConsent ? (
        <div className="notice notice--amber" role="alert">
          <Icon name="shield" size={18} />
          <div className="stack-sm">
            <span>Essa frase precisa da IA para ser entendida. Posso enviar o texto para <strong>análise por IA</strong>?</span>
            <Button variant="primary" size="sm" loading={describe.pending} onClick={() => send(true)}>Permitir e calcular</Button>
          </div>
        </div>
      ) : null}
      {problem ? <p className="field__error" role="alert">{problem}</p> : null}
      {debounced && foods.data?.length ? (
        <ul className="food-list" aria-label="Alimentos">
          {foods.data.slice(0, 6).map((f) => (
            <li key={f.id}>
              <button type="button" onClick={() => { onPick(f); setQ(''); setDebounced(''); }}>
                <span className="grow">{f.name}</span>
                <span className="tiny faint">{f.household.label}</span>
                <span className="num small">{Math.round((f.per100g.energyKcal * f.household.grams) / 100)} kcal</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {!q.trim() ? children : null}
    </div>
  );
}

function PhotoAnalyze({ onItems, onManual }: { onItems: (items: MealItemInput[]) => void; onManual: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [hint, setHint] = useState('');
  const [state, setState] = useState<'idle' | 'analyzing' | 'done' | 'error'>('idle');
  const [result, setResult] = useState<MealAnalysis | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [file, setFile] = useState<File | null>(null);
  const [needsConsent, setNeedsConsent] = useState(false);
  const [granting, setGranting] = useState(false);
  const grant = async () => {
    setGranting(true);
    try {
      await getApi().consent({ purpose: 'ai_analysis', decision: 'granted', documentVersion: '1.0' });
      void invalidate('consents');
      setNeedsConsent(false);
      if (file) void analyze(file);
    } catch (e) {
      setError(e);
    } finally {
      setGranting(false);
    }
  };

  const analyze = async (f: File) => {
    setState('analyzing');
    setError(null);
    setResult(null);
    try {
      const img = await fileToJpegBase64(f);
      setPreview(img.previewUrl);
      const r = await getApi().analyzeMeal({ imageBase64: img.base64, mimeType: img.mimeType, hint: hint.trim() });
      setResult(r);
      setState('done');
      if (r.items.length) {
        onItems(r.items);
      }
    } catch (e) {
      if (isApiError(e) && e.status === 403) {
        setNeedsConsent(true);
        setState('idle');
        return;
      }
      setError(e);
      setState('error');
    }
  };

  return (
    <div className="stack-sm">
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Foto da refeição"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFile(f); void analyze(f); } e.target.value = ''; }} />
      <div className={cx('photo-drop', preview && 'has-img')}>
        {preview ? <img src={preview} alt="Foto da refeição enviada" /> : <Icon name="camera" size={32} />}
        {state === 'analyzing' ? <div className="photo-drop__scan" aria-hidden="true" /> : null}
      </div>
      <input className="input" placeholder="Dica opcional: “arroz integral, 2 ovos”…" value={hint} maxLength={300} onChange={(e) => setHint(e.target.value)} aria-label="Dica para a análise" />
      <div className="row">
        <Button variant="secondary" className="grow" icon="camera" onClick={() => input.current?.click()} loading={state === 'analyzing'}>{preview ? 'Outra foto' : 'Tirar ou escolher foto'}</Button>
        {!file ? <Button variant="ghost" onClick={onManual}>Escrever</Button> : null}
        {file && state !== 'analyzing' ? <Button variant="ghost" icon="refresh" onClick={() => void analyze(file)}>Reanalisar</Button> : null}
      </div>
      <p className="tiny faint"><Icon name="shield" size={14} style={{ display: 'inline', verticalAlign: '-2px' }} /> A foto é analisada e descartada; não é guardada sem sua autorização.</p>
      {state === 'analyzing' ? <p className="small text-cyan" role="status">Analisando o prato…</p> : null}
      {result ? (
        <div className={cx('notice', result.status !== 'complete' && 'notice--amber')} role="status">
          <Icon name={result.status === 'complete' ? 'sparkle' : 'alert'} size={18} />
          <div className="stack-sm" style={{ gap: 4 }}>
            <span>{result.message}</span>
            {result.limitations.length ? <span className="tiny faint">{result.limitations.join(' · ')}</span> : null}
            {result.status === 'unavailable' || !result.items.length ? <button type="button" className="btn btn--ghost btn--sm" style={{ alignSelf: 'flex-start' }} onClick={onManual}>Escrever em vez disso</button> : null}
          </div>
        </div>
      ) : null}
      {needsConsent ? (
        <div className="notice notice--amber" role="alert">
          <Icon name="shield" size={18} />
          <div className="stack-sm" style={{ gap: 6 }}>
            <span>Para analisar fotos, o LinesFit precisa da sua permissão de <strong>análise por IA</strong>. A imagem é enviada ao modelo de visão e descartada em seguida.</span>
            <div className="row">
              <Button variant="primary" size="sm" loading={granting} onClick={() => void grant()}>Permitir e analisar</Button>
              <Button variant="ghost" size="sm" onClick={onManual}>Escrever em vez disso</Button>
            </div>
          </div>
        </div>
      ) : null}
      {error ? <p className="field__error" role="alert">{friendlyError(error)}</p> : null}
    </div>
  );
}
