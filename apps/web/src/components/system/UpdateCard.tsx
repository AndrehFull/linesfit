'use client';

import { useEffect, useState } from 'react';
import type { UpdatePhase } from '@linesfit/contracts';
import { getApi } from '@/lib/api';
import { friendlyError } from '@/lib/api/errors';
import { useApi } from '@/lib/api/hooks';
import { Button, Card } from '@/components/ui/primitives';

const STEP: Partial<Record<UpdatePhase, string>> = {
  requested: 'Copiando seus dados…', pulling: 'Baixando a versão nova…', restarting: 'Reiniciando o app…',
};

/** Aviso de versão nova com "Atualizar agora". Some para quem não é o dono da instalação. */
export function UpdateCard({ onlyWhenAvailable = false }: { onlyWhenAvailable?: boolean }) {
  const { data, reload } = useApi('system:update', (api) => api.updateStatus());
  /** versão que estava rodando quando a troca começou; enquanto existe, a tela acompanha a troca */
  const [from, setFrom] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [phase, setPhase] = useState<UpdatePhase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  // abriu a tela com uma atualização já em andamento
  useEffect(() => {
    if (data && STEP[data.phase] && !from) { setFrom(data.current); setPhase(data.phase); }
  }, [data, from]);

  useEffect(() => {
    if (!from) return;
    const timer = window.setInterval(async () => {
      try {
        const s = await getApi().updateStatus();
        if (s.current !== from) { window.location.reload(); return; }
        setPhase(s.phase);
        // recarregou com a troca ainda terminando: já está na versão nova
        if (s.phase === 'done' || s.phase === 'idle') { setFrom(null); void reload(); }
        if (s.phase === 'failed' || s.phase === 'rolled_back') {
          setFrom(null);
          setError(s.phase === 'rolled_back' ? 'A versão nova não iniciou, então voltei para a anterior. Seus dados estão intactos.' : 'A atualização falhou. O app continua na versão atual.');
        }
      } catch { setPhase('restarting'); /* o app some por alguns segundos durante a troca */ }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [from, reload]);

  if (!data || (data.current === 'demo' || data.current === 'dev')) return null;
  if (onlyWhenAvailable && !data.available && !from) return null;

  const start = async () => {
    setError(null);
    setPhase('requested');
    setSending(true);
    try { await getApi().applyUpdate(); setFrom(data.current); } catch (e) { setError(friendlyError(e)); } finally { setSending(false); }
  };
  const check = async () => {
    setChecking(true);
    try { await getApi().updateStatus(true); await reload(); } catch (e) { setError(friendlyError(e)); } finally { setChecking(false); }
  };

  const busy = sending || from !== null;
  return (
    <Card className="update-card">
      <div className="row-between">
        <div className="grow">
          <h2 className="card__title">{data.available ? `Versão ${data.latest} disponível` : 'Versão do app'}</h2>
          <p className="small muted" role="status">{busy ? STEP[phase] ?? 'Atualizando…' : data.available ? `Você está na ${data.current}` : `${data.current} · atualizado`}</p>
        </div>
        {data.available
          ? <Button variant="primary" size="sm" loading={busy} disabled={!data.canUpdate} onClick={() => void start()}>Atualizar agora</Button>
          : <Button variant="ghost" size="sm" loading={checking} onClick={() => void check()}>Verificar</Button>}
      </div>
      {data.available && data.notes && !onlyWhenAvailable ? <details className="tiny faint why"><summary>O que mudou</summary><p className="update-notes">{data.notes}</p></details> : null}
      {data.available && !data.canUpdate ? <p className="tiny faint">O atualizador não está rodando no servidor.</p> : null}
      {error ? <p className="field__error" role="alert">{error}</p> : null}
    </Card>
  );
}
