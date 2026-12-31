'use client';

import { useCallback, useMemo } from 'react';
import type { ProposalPayload } from '@linesfit/contracts';
import { useRouter } from 'next/navigation';
import { getApi } from './api';
import { invalidate, mutateCache, useApi } from './api/hooks';
import { useToast } from '@/components/ui/Toast';
import { friendlyError } from './api/errors';

/** id → nome de exercício (catálogo). */
export function useExerciseNames(): Record<string, string> {
  const { data } = useApi('exercises', (api) => api.exercises());
  return useMemo(() => Object.fromEntries((data ?? []).map((e) => [e.id, e.name])), [data]);
}

/** Aceitar/recusar proposta com revalidação de tudo que pode mudar. */
const DONE: Partial<Record<ProposalPayload['type'], string>> = {
  log_activity: 'Atividade registrada', menu_change: 'Cardápio atualizado', delete_meal: 'Refeição apagada', log_workout: 'Treino registrado', cancel_workout: 'Treino cancelado',
};

export function useProposalActions() {
  const toast = useToast();
  const router = useRouter();
  const refresh = () => invalidate('coach', 'today', 'plan', 'plans', 'targets', 'nutrition', 'body', 'activities', 'workouts', 'profile', 'status');
  const accept = useCallback(async (id: string) => {
    try {
      const r = await getApi().acceptProposal(id);
      toast.show(r.workoutId ? 'Treino pronto. Bom treino!' : r.plan ? `Plano atualizado para a versão ${r.plan.version}` : r.targets ? 'Metas nutricionais atualizadas' : DONE[r.proposal.payload.type] ?? 'Proposta aceita', 'success');
      if (r.proposal.payload.type === 'cancel_workout') {
        // sem isto a tela do treino apagado ainda abriria do cache
        const key = `workout:${r.proposal.payload.workoutId}`;
        mutateCache(key, () => undefined);
        void invalidate(key);
      }
      await refresh();
      if (r.workoutId) router.push(`/treino/${r.workoutId}`);
      return r;
    } catch (e) {
      toast.show(friendlyError(e), 'error');
      throw e;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toast, router]);
  const reject = useCallback(async (id: string) => {
    try {
      const r = await getApi().rejectProposal(id);
      toast.show('Proposta recusada. O coach vai levar isso em conta.', 'info');
      await refresh();
      return r;
    } catch (e) {
      toast.show(friendlyError(e), 'error');
      throw e;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toast]);
  return { accept, reject };
}
