'use client';

import { useState } from 'react';
import type { MealOption, MealType, MenuSlot } from '@linesfit/contracts';
import { revalidateSoon, useApi, useMutation } from '@/lib/api/hooks';
import { friendlyError } from '@/lib/api/errors';
import { formatKcal, formatNumber } from '@/lib/format';
import { MEAL_TYPE_LABEL } from '@/lib/labels';
import { Button, ButtonLink } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';

/** Registra a sugestão como refeição de agora, com um toque. */
export function useAcceptOption() {
  const toast = useToast();
  const save = useMutation((api, mealType: MealType, o: MealOption) => api.createMeal({ mealType, source: 'manual', eatenAt: new Date().toISOString(), items: o.items }), {
    invalidate: ['nutrition', 'today', 'status', 'body', 'coach'],
    onSuccess: (m) => { toast.show(`${MEAL_TYPE_LABEL[m.mealType]} registrado · ${formatKcal(m.energyKcal)}`, 'success'); revalidateSoon(); },
  });
  return { pending: save.pending, run: (t: MealType, o: MealOption) => { save.run(t, o).catch((e: unknown) => toast.show(friendlyError(e), 'error')); } };
}

export function MealSuggestion({ slot, primary, pending, onAccept, onEdit }: {
  slot: MenuSlot; primary: boolean; pending: boolean; onAccept: (o: MealOption) => void; onEdit?: (o: MealOption) => void;
}) {
  const [index, setIndex] = useState(0);
  const o = slot.options[index % slot.options.length]!;
  return (
    <div className="meal-suggestion">
      <div>
        <p className="list__title">{o.title}</p>
        <p className="tiny faint">{formatKcal(o.energyKcal)} · {formatNumber(o.proteinGrams, 0)} g de proteína</p>
      </div>
      <ul className="meal__items">
        {o.items.map((it) => <li key={it.foodId ?? it.name}><span className="grow">{it.name}</span><span className="small muted">{it.portionDescription}</span></li>)}
      </ul>
      <div className="meal-suggestion__actions">
        <Button variant={primary ? 'primary' : 'secondary'} size="sm" icon="check" loading={pending} onClick={() => onAccept(o)}>Comi isso</Button>
        {slot.options.length > 1 ? <Button variant="ghost" size="sm" icon="refresh" onClick={() => setIndex(index + 1)}>Trocar</Button> : null}
        {onEdit ? <Button variant="ghost" size="sm" onClick={() => onEdit(o)}>Ajustar</Button> : null}
      </div>
    </div>
  );
}

/** Próxima refeição na tela Hoje: registrar sem sair dela. */
export function NextMeal() {
  const menu = useApi('nutrition:menu', (api) => api.nutritionMenu());
  const accept = useAcceptOption();
  const slot = menu.data?.slots.find((s) => s.status === 'open' && s.options.length);
  if (!slot) return null;
  return (
    <div className="next-meal">
      <div className="row-between">
        <h3 className="card__title">{MEAL_TYPE_LABEL[slot.mealType]}</h3>
        <ButtonLink href="/dieta?registrar=foto" variant="ghost" size="sm" icon="camera">Foto</ButtonLink>
      </div>
      <MealSuggestion key={slot.key} slot={slot} primary pending={accept.pending} onAccept={(o) => accept.run(slot.mealType, o)} />
    </div>
  );
}
