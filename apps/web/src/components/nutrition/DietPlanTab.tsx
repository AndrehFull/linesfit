'use client';

import { useState } from 'react';
import { useApi } from '@/lib/api/hooks';
import { formatKcal, formatNumber, parseIsoDate } from '@/lib/format';
import { MEAL_TYPE_LABEL } from '@/lib/labels';
import { ButtonLink, Card, CardHead, EmptyState, ErrorState, Skeleton, cx } from '@/components/ui/primitives';

const weekday = (date: string) => new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: 'numeric' }).format(parseIsoDate(date)).replace('.', '');

/** Plano alimentar: metas e o cardápio de cada dia da semana. */
export function DietPlanTab() {
  const week = useApi('nutrition:week', (api) => api.nutritionWeek());
  const [index, setIndex] = useState(0);
  if (week.error && !week.data) return <ErrorState error={week.error} onRetry={() => void week.reload()} />;
  if (!week.data) return <Skeleton height={420} radius={18} />;
  const { targets: t, days, notes } = week.data;
  const day = days[index];
  if (!t || !day) {
    return (
      <EmptyState icon="food" title="Nenhum plano alimentar" action={<ButtonLink href="/onboarding" variant="primary" icon="sparkle">Responder entrevista</ButtonLink>}>
        Suas metas e o cardápio saem das respostas da entrevista.
      </EmptyState>
    );
  }
  return (
    <div className="grid-2 grid-2--wide-left">
      <Card className="reveal">
        <CardHead title="Cardápio da semana" sub="As porções de hoje mudam conforme o que você registra." />
        <div className="week-days" role="group" aria-label="Dia">
          {days.map((d, i) => <button key={d.date} type="button" className={cx('chip', i === index && 'is-on')} aria-pressed={i === index} onClick={() => setIndex(i)}>{i === 0 ? 'Hoje' : weekday(d.date)}</button>)}
        </div>
        {day.slots.map((s) => {
          const o = s.options[0];
          return (
            <section key={s.key} className="diet-meal">
              <div className="row-between">
                <h3 className="card__title">{MEAL_TYPE_LABEL[s.mealType]}</h3>
                {o ? <span className="tiny faint">{formatKcal(o.energyKcal)} · {formatNumber(o.proteinGrams, 0)} g prot</span> : <span className="tiny text-green">{s.status === 'done' ? 'Registrado' : ''}</span>}
              </div>
              {o ? (
                <ul className="meal__items" style={{ marginTop: 'var(--s-2)' }}>
                  {o.items.map((it) => <li key={it.foodId ?? it.name}><span className="grow">{it.name}</span><span className="small muted">{it.portionDescription}</span></li>)}
                </ul>
              ) : null}
            </section>
          );
        })}
      </Card>
      <div className="stack">
        <Card className="reveal reveal-2">
          <CardHead title="Metas por dia" />
          <dl className="kv">
            <dt>Calorias</dt><dd>{formatKcal(t.energyKcal)}</dd>
            <dt>Proteína</dt><dd>{t.proteinGrams} g</dd>
            <dt>Carboidratos</dt><dd>{t.carbohydrateGrams} g</dd>
            <dt>Gordura</dt><dd>{t.fatGrams} g</dd>
          </dl>
          <details className="tiny faint why"><summary>Como calculei</summary><p>{t.explanation}</p></details>
        </Card>
        {notes.map((n) => <p key={n} className="tiny faint">{n}</p>)}
        <ButtonLink href="/dieta" variant="secondary" block icon="food">Registrar o que comi</ButtonLink>
      </div>
    </div>
  );
}
