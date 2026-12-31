'use client';

import { useState } from 'react';
import { getApi } from '@/lib/api';
import { friendlyError } from '@/lib/api/errors';
import { mutateCache, useApi } from '@/lib/api/hooks';
import { formatNumber } from '@/lib/format';
import { Button, Card, CardHead } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { useToast } from '@/components/ui/Toast';

const TOP_UP = 'https://kie.ai';
/** média medida em conversas reais com o coach */
const CREDITS_PER_MESSAGE = 2.5;
const PILL = { ok: ['on_track', 'com crédito'], low: ['attention', 'acabando'], empty: ['off_track', 'sem crédito'], unknown: ['neutral', 'saldo indisponível'], off: ['neutral', 'desligada'] } as const;

/** Saldo da IA no Perfil. */
export function AiCreditsCard() {
  const { data } = useApi('system:ai', (api) => api.aiStatus());
  const [checking, setChecking] = useState(false);
  const toast = useToast();
  if (!data) return null;
  const [tone, label] = PILL[data.state];
  const refresh = async () => {
    setChecking(true);
    try {
      const fresh = await getApi().aiStatus(true);
      mutateCache('system:ai', () => fresh);
    } catch (e) { toast.show(friendlyError(e), 'error'); } finally { setChecking(false); }
  };
  return (
    <Card className="reveal reveal-3">
      <CardHead title="Crédito da IA" action={<span className={`pill pill--${tone}`}>{label}</span>} />
      {data.credits !== null ? (
        <p>
          <strong className="num" style={{ fontSize: 'var(--fs-24)' }}>{formatNumber(data.credits, 0)}</strong> créditos
          {data.credits > 0 ? <span className="muted small"> · US$ {formatNumber(data.usd ?? 0, 2)} · cerca de {formatNumber(Math.floor(data.credits / CREDITS_PER_MESSAGE), 0)} mensagens ao coach</span> : null}
        </p>
      ) : null}
      <p className="small muted">
        {data.state === 'empty' ? 'O coach está com respostas prontas, e a análise de fotos está parada. Recarregue no kie.ai para voltar ao normal.'
          : data.state === 'low' ? 'Recarregue logo para o coach não parar.'
            : data.state === 'off' ? 'Nenhuma chave de IA configurada neste servidor.'
              : data.state === 'unknown' ? 'Não consegui consultar o saldo. A IA pode estar funcionando normalmente.'
                : 'Usado pelo coach e pela análise de fotos.'}
      </p>
      {data.provider === 'kie' ? (
        <div className="row" style={{ marginTop: 'var(--s-3)' }}>
          <Button variant="secondary" size="sm" className="grow" icon="refresh" loading={checking} onClick={() => void refresh()}>Atualizar saldo</Button>
          <a className="btn btn--secondary btn--sm grow" href={TOP_UP} target="_blank" rel="noopener noreferrer">Recarregar</a>
        </div>
      ) : null}
    </Card>
  );
}

export type AiIssue = 'no_credits' | 'unavailable' | null;

/** Aviso no chat. `issue` é o resultado da última mensagem; undefined = nenhuma enviada ainda, vale o saldo. */
export function AiNotice({ issue }: { issue: AiIssue | undefined }) {
  const { data } = useApi('system:ai', (api) => api.aiStatus());
  const empty = issue === 'no_credits' || (issue === undefined && data?.state === 'empty');
  if (!empty && issue !== 'unavailable' && !(data?.state === 'low')) return null;
  return (
    <p className="notice notice--amber" role="status" style={{ marginBottom: 'var(--s-4)' }}>
      <Icon name="alert" size={18} />
      <span>
        {empty ? <><strong>Os créditos da IA acabaram.</strong> Até recarregar, respondo com frases prontas e não vejo fotos. <a href={TOP_UP} target="_blank" rel="noopener noreferrer">Recarregar no kie.ai</a></>
          : issue === 'unavailable' ? <><strong>A IA não respondeu agora.</strong> Esta foi uma resposta pronta. Tente de novo em alguns minutos.</>
            : <>Os créditos da IA estão acabando. Veja o saldo no <a href="/perfil">Perfil</a>.</>}
      </span>
    </p>
  );
}
