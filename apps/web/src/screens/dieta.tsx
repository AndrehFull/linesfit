'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Food, Meal, MealAnalysis, MealItemInput, MealType } from '@linesfit/contracts';
import { invalidate, revalidateSoon, useApi, useMutation } from '@/lib/api/hooks';
import { getApi } from '@/lib/api';
import { friendlyError, isApiError } from '@/lib/api/errors';
import { formatGrams, formatKcal, formatLongDate, formatNumber, formatTime, localIsoDate, parseIsoDate } from '@/lib/format';
import { MEAL_TYPE_LABEL, MEAL_TYPE_ORDER } from '@/lib/labels';
import { fileToJpegBase64 } from '@/lib/image';
import { useToast } from '@/components/ui/Toast';
import { Button, Card, CardHead, EmptyState, ErrorState, PageHead, Segmented, Skeleton, StatusPill, cx } from '@/components/ui/primitives';
import { MacroBars, MacroRings } from '@/components/ui/charts';
import { NumberStepper } from '@/components/ui/inputs';
import { Sheet } from '@/components/ui/Sheet';
import { Icon } from '@/components/ui/Icon';

type DraftItem = MealItemInput & { key: string; base: { grams: number; energyKcal: number; proteinGrams: number; carbohydrateGrams: number; fatGrams: number } | null };

const round1 = (n: number) => Math.round(n * 10) / 10;
let seq = 0;
const nextKey = () => `d${++seq}`;

export function itemFromFood(food: Food, grams: number): DraftItem {
  const k = grams / 100;
  const it = {
    name: food.name, foodId: food.id, grams, portionDescription: `${formatNumber(grams, 0)} g`,
    energyKcal: Math.round(food.per100g.energyKcal * k), proteinGrams: round1(food.per100g.proteinGrams * k),
    carbohydrateGrams: round1(food.per100g.carbohydrateGrams * k), fatGrams: round1(food.per100g.fatGrams * k), confidence: 'high' as const,
  };
  return { ...it, key: nextKey(), base: { grams, energyKcal: it.energyKcal, proteinGrams: it.proteinGrams, carbohydrateGrams: it.carbohydrateGrams, fatGrams: it.fatGrams } };
}

/** Reescala macros proporcionalmente à nova quantidade em gramas. */
export function rescaleItem(item: DraftItem, grams: number): DraftItem {
  if (!item.base || item.base.grams <= 0) return { ...item, grams };
  const r = grams / item.base.grams;
  return {
    ...item, grams, portionDescription: `${formatNumber(grams, 0)} g`,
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
  const [addFor, setAddFor] = useState<MealType | null>(null);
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
  const types = MEAL_TYPE_ORDER.filter((t) => ['breakfast', 'lunch', 'snack', 'dinner'].includes(t) || byType.has(t));

  return (
    <>
      <PageHead eyebrow="Nutrição" title="Dieta"
        action={<Button variant="primary" size="sm" icon="plus" onClick={() => setAddFor(defaultMealType())}>Refeição</Button>} />
      <div className="day-nav reveal">
        <button type="button" className="btn btn--ghost btn--icon" onClick={() => shift(-1)} aria-label="Dia anterior"><Icon name="chevronLeft" /></button>
        <span className="day-nav__label">{isToday ? 'Hoje' : formatLongDate(date)}</span>
        <button type="button" className="btn btn--ghost btn--icon" onClick={() => shift(1)} disabled={isToday} aria-label="Próximo dia"><Icon name="chevronRight" /></button>
      </div>

      {day.error && !day.data ? <ErrorState error={day.error} onRetry={() => void day.reload()} /> : !day.data ? (
        <div className="stack"><Skeleton height={220} radius={18} /><Skeleton height={140} radius={18} /><Skeleton height={140} radius={18} /></div>
      ) : (
        <div className="grid-2">
          <div className="stack">
            <Card tone="accent" className="reveal reveal-2">
              <CardHead eyebrow="Metas do dia" title={day.data.targets ? `${formatKcal(day.data.totals.energyKcal)} de ${formatKcal(day.data.targets.energyKcal)}` : formatKcal(day.data.totals.energyKcal)}
                action={day.data.targets ? <StatusPill level="cyan">{day.data.targets.method === 'adaptive' ? 'TDEE adaptativo' : 'Fórmula'}</StatusPill> : undefined} />
              <div className="nutri-row">
                <MacroRings totals={day.data.totals} targets={day.data.targets} size={160} />
                <div className="grow"><MacroBars totals={day.data.totals} targets={day.data.targets} /></div>
              </div>
              {day.data.targets ? <p className="tiny faint" style={{ marginTop: 'var(--s-3)' }}>{day.data.targets.explanation}</p> : (
                <p className="small muted" style={{ marginTop: 'var(--s-3)' }}>Complete o perfil para calcular suas metas.</p>
              )}
            </Card>
          </div>
          <div className="stack">
            {types.map((t) => {
              const meals = byType.get(t) ?? [];
              const kcal = meals.reduce((a, m) => a + m.energyKcal, 0);
              return (
                <Card key={t} className="meal-group">
                  <div className="row-between">
                    <div>
                      <h2 className="card__title">{MEAL_TYPE_LABEL[t]}</h2>
                      <p className="tiny faint mono">{meals.length ? `${formatKcal(kcal)} · ${formatNumber(meals.reduce((a, m) => a + m.proteinGrams, 0), 0)} g prot` : 'nada registrado'}</p>
                    </div>
                    <Button variant="ghost" size="sm" icon="plus" onClick={() => setAddFor(t)} aria-label={`Adicionar em ${MEAL_TYPE_LABEL[t]}`}>Adicionar</Button>
                  </div>
                  {meals.map((m) => (
                    <div key={m.id} className="meal">
                      <div className="row-between">
                        <span className="mono tiny faint">{formatTime(m.eatenAt)}{m.source === 'photo' ? ' · foto' : ''}</span>
                        <button type="button" className="btn btn--ghost btn--icon btn--sm" onClick={() => setToDelete(m)} aria-label={`Remover refeição das ${formatTime(m.eatenAt)}`}><Icon name="trash" size={16} /></button>
                      </div>
                      <ul className="meal__items">
                        {m.items.map((it) => (
                          <li key={it.id}><span className="grow">{it.name}</span><span className="mono tiny faint">{it.grams ? formatGrams(it.grams) : it.portionDescription}</span><span className="num small">{formatNumber(it.energyKcal, 0)}</span></li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </Card>
              );
            })}
            {!day.data.meals.length ? <EmptyState icon="food" title="Nenhuma refeição neste dia">Registre manualmente ou tire uma foto do prato.</EmptyState> : null}
          </div>
        </div>
      )}

      <AddMealSheet open={addFor !== null} mealType={addFor ?? 'lunch'} date={date} onClose={() => setAddFor(null)} />

      <Sheet open={toDelete !== null} onClose={() => setToDelete(null)} title="Remover refeição?"
        footer={<div className="row"><Button variant="secondary" className="grow" onClick={() => setToDelete(null)}>Cancelar</Button><Button variant="danger" className="grow" icon="trash" loading={del.pending} onClick={() => toDelete && del.run(toDelete.id).catch(() => {})}>Remover</Button></div>}>
        <p className="muted">{toDelete ? `${MEAL_TYPE_LABEL[toDelete.mealType]} das ${formatTime(toDelete.eatenAt)} · ${formatKcal(toDelete.energyKcal)}` : ''}</p>
        {del.error ? <p className="field__error">{friendlyError(del.error)}</p> : null}
      </Sheet>
    </>
  );
}

/* ================================================================== */

function AddMealSheet({ open, mealType: initialType, date, onClose }: { open: boolean; mealType: MealType; date: string; onClose: () => void }) {
  const toast = useToast();
  const [mode, setMode] = useState<'search' | 'photo'>('search');
  const [mealType, setMealType] = useState<MealType>(initialType);
  const [items, setItems] = useState<DraftItem[]>([]);
  const [source, setSource] = useState<'manual' | 'photo'>('manual');
  useEffect(() => {
    if (open) { setMealType(initialType); setItems([]); setSource('manual'); setMode('search'); }
  }, [open, initialType]);

  const save = useMutation((api) => {
    const isToday = date === localIsoDate();
    const eatenAt = isToday ? new Date().toISOString() : new Date(parseIsoDate(date).setHours(12, 0, 0, 0)).toISOString();
    return api.createMeal({ mealType, source, eatenAt, items: items.map(({ key: _k, base: _b, ...it }) => it) });
  }, {
    invalidate: ['nutrition', 'today', 'status', 'body', 'coach'],
    onSuccess: () => { toast.show('Refeição salva', 'success'); revalidateSoon(); onClose(); },
  });
  const total = items.reduce((a, i) => ({ kcal: a.kcal + i.energyKcal, p: a.p + i.proteinGrams }), { kcal: 0, p: 0 });

  return (
    <Sheet open={open} onClose={onClose} title="Adicionar refeição"
      footer={
        <Button variant="primary" size="lg" block disabled={!items.length} loading={save.pending} onClick={() => save.run().catch(() => {})}>
          {items.length ? `Salvar · ${formatKcal(total.kcal)} · ${formatNumber(total.p, 0)} g prot` : 'Adicione itens'}
        </Button>
      }>
      <div className="field">
        <label className="field__label" htmlFor="mtype">Refeição</label>
        <select id="mtype" className="select" value={mealType} onChange={(e) => setMealType(e.target.value as MealType)}>
          {MEAL_TYPE_ORDER.map((t) => <option key={t} value={t}>{MEAL_TYPE_LABEL[t]}</option>)}
        </select>
      </div>
      <Segmented label="Forma de registro" value={mode} onChange={setMode} options={[{ value: 'search', label: 'Buscar alimento' }, { value: 'photo', label: 'Foto do prato' }]} />
      {mode === 'search' ? (
        <FoodSearch onPick={(it) => setItems((xs) => [...xs, it])} />
      ) : (
        <PhotoAnalyze onItems={(its) => { setItems(its); setSource('photo'); }} onManual={() => setMode('search')} />
      )}
      {items.length ? (
        <div className="stack-sm">
          <span className="eyebrow">Itens ({items.length})</span>
          <ul className="draft-items">
            {items.map((it) => (
              <li key={it.key}>
                <div className="row-between">
                  <div className="grow">
                    <p className="list__title">{it.name}</p>
                    <p className="tiny faint mono">{formatNumber(it.energyKcal, 0)} kcal · P {formatNumber(it.proteinGrams, 0)} · C {formatNumber(it.carbohydrateGrams, 0)} · G {formatNumber(it.fatGrams, 0)}{it.confidence !== 'high' ? ` · confiança ${it.confidence === 'low' ? 'baixa' : 'média'}` : ''}</p>
                  </div>
                  <button type="button" className="btn btn--ghost btn--icon btn--sm" onClick={() => setItems((xs) => xs.filter((x) => x.key !== it.key))} aria-label={`Remover ${it.name}`}><Icon name="close" size={16} /></button>
                </div>
                {it.grams !== undefined ? (
                  <NumberStepper label={`Quantidade de ${it.name}`} unit="gramas" value={it.grams} step={10} min={0} max={3000} decimals={0}
                    onChange={(v) => setItems((xs) => xs.map((x) => (x.key === it.key ? rescaleItem(x, v ?? 0) : x)))} />
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {save.error ? <p className="field__error" role="alert">{friendlyError(save.error)}</p> : null}
    </Sheet>
  );
}

function FoodSearch({ onPick }: { onPick: (item: DraftItem) => void }) {
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [picked, setPicked] = useState<Food | null>(null);
  const [grams, setGrams] = useState<number | null>(100);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(q.trim()), 250);
    return () => window.clearTimeout(t);
  }, [q]);
  const foods = useApi(`foods:${debounced}`, (api) => api.foods(debounced));

  if (picked) {
    const preview = itemFromFood(picked, grams ?? 0);
    return (
      <div className="food-pick">
        <div className="row-between">
          <div>
            <p className="list__title">{picked.name}</p>
            <p className="tiny faint mono">por 100 g: {picked.per100g.energyKcal} kcal · P {picked.per100g.proteinGrams} g</p>
          </div>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setPicked(null)}>Trocar</button>
        </div>
        <NumberStepper label="Quantidade" unit="gramas" value={grams} onChange={setGrams} step={10} min={0} max={3000} decimals={0} />
        <div className="row-wrap">
          <button type="button" className="chip chip--sm" onClick={() => setGrams(picked.household.grams)}>{picked.household.label} ({picked.household.grams} g)</button>
          <button type="button" className="chip chip--sm" onClick={() => setGrams(picked.household.grams * 2)}>2× porção</button>
        </div>
        <p className="small num">{formatNumber(preview.energyKcal, 0)} kcal · {formatNumber(preview.proteinGrams, 1)} g proteína</p>
        <Button variant="secondary" block icon="plus" disabled={!grams} onClick={() => { onPick(itemFromFood(picked, grams ?? 0)); setPicked(null); setQ(''); setGrams(100); }}>Adicionar item</Button>
      </div>
    );
  }

  return (
    <div className="stack-sm">
      <div className="search">
        <Icon name="search" size={18} />
        <input className="input" type="search" aria-label="Buscar alimento" placeholder="Arroz, frango, banana…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {foods.error ? <p className="field__error">{friendlyError(foods.error)}</p> : !foods.data ? <Skeleton height={120} /> : foods.data.length ? (
        <ul className="food-list" role="listbox" aria-label="Alimentos">
          {foods.data.slice(0, 8).map((f) => (
            <li key={f.id}>
              <button type="button" role="option" aria-selected={false} onClick={() => { setPicked(f); setGrams(f.household.grams); }}>
                <span className="grow">{f.name}</span>
                <span className="tiny faint mono">{f.household.label}</span>
                <span className="num small">{Math.round((f.per100g.energyKcal * f.household.grams) / 100)} kcal</span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="small muted">Nada encontrado para “{debounced}”.</p>}
    </div>
  );
}

function PhotoAnalyze({ onItems, onManual }: { onItems: (items: DraftItem[]) => void; onManual: () => void }) {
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
        onItems(r.items.map((it) => ({ ...it, key: nextKey(), base: it.grams ? { grams: it.grams, energyKcal: it.energyKcal, proteinGrams: it.proteinGrams, carbohydrateGrams: it.carbohydrateGrams, fatGrams: it.fatGrams } : null })));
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
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" aria-label="Foto da refeição"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFile(f); void analyze(f); } e.target.value = ''; }} />
      <div className={cx('photo-drop', preview && 'has-img')}>
        {preview ? <img src={preview} alt="Foto da refeição enviada" /> : <Icon name="camera" size={32} />}
        {state === 'analyzing' ? <div className="photo-drop__scan" aria-hidden="true" /> : null}
      </div>
      <input className="input" placeholder="Dica opcional: “arroz integral, 2 ovos”…" value={hint} maxLength={300} onChange={(e) => setHint(e.target.value)} aria-label="Dica para a análise" />
      <div className="row">
        <Button variant="secondary" className="grow" icon="camera" onClick={() => input.current?.click()} loading={state === 'analyzing'}>{preview ? 'Outra foto' : 'Tirar ou escolher foto'}</Button>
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
            {result.status === 'unavailable' || !result.items.length ? <button type="button" className="btn btn--ghost btn--sm" style={{ alignSelf: 'flex-start' }} onClick={onManual}>Registrar manualmente</button> : null}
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
              <Button variant="ghost" size="sm" onClick={onManual}>Registrar manualmente</Button>
            </div>
          </div>
        </div>
      ) : null}
      {error ? <p className="field__error" role="alert">{friendlyError(error)}</p> : null}
    </div>
  );
}
