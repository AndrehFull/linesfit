'use client';

import { useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { getApi } from './api';
import { invalidate, useApi } from './api/hooks';
import { useToast } from '@/components/ui/Toast';
import { friendlyError } from './api/errors';

/** id → nome de exercício (catálogo). */
export function useExerciseNames(): Record<string, string> {
  const { data } = useApi('exercises', (api) => api.exercises());
  return useMemo(() => Object.fromEntries((data ?? []).map((e) => [e.id, e.name])), [data]);
}

/** Aceitar/recusar proposta com revalidação de tudo que pode mudar. */
export function useProposalActions() {
  const toast = useToast();
  const router = useRouter();
  const refresh = () => invalidate('coach', 'today', 'plan', 'plans', 'targets', 'nutrition', 'body', 'activities', 'workouts');
  const accept = useCallback(async (id: string) => {
    try {
      const r = await getApi().acceptProposal(id);
      toast.show(r.workoutId ? 'Treino pronto. Bom treino!' : r.plan ? `Plano atualizado para a versão ${r.plan.version}` : r.targets ? 'Metas nutricionais atualizadas' : r.proposal.payload.type === 'log_activity' ? 'Atividade registrada' : 'Proposta aceita', 'success');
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
