'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { PHOTO_TAG, type CoachMessage, type CoachNote, type CoachProposal } from '@linesfit/contracts';
import { getApi } from '@/lib/api';
import { invalidate, mutateCache, useApi, useMutation } from '@/lib/api/hooks';
import { friendlyError, isApiError } from '@/lib/api/errors';
import { fileToJpegBase64 } from '@/lib/image';
import { formatRelative, formatShortDate, formatTime } from '@/lib/format';
import { NOTE_CATEGORY_LABEL } from '@/lib/labels';
import { Markdown } from '@/lib/markdown';
import { useExerciseNames, useProposalActions } from '@/lib/domain-hooks';
import { useToast } from '@/components/ui/Toast';
import { Button, EmptyState, ErrorState, PageHead, Segmented, Skeleton, cx } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/Sheet';
import { AiNotice, type AiIssue } from '@/components/system/AiCredits';
import { ProposalCard } from '@/components/coach/ProposalCard';
import { Icon } from '@/components/ui/Icon';

const SUGGESTIONS = ['Dormi mal', 'Senti dor no ombro', 'Quero trocar um exercício', 'Como está minha semana?'];
const TRIGGER_LABEL: Partial<Record<CoachMessage['trigger'], string>> = {
  check_in: 'Check-in', post_workout: 'Pós-treino', meal_logged: 'Refeição', daily_briefing: 'Briefing do dia', weekly_review: 'Revisão semanal', alert: 'Alerta',
};
const MODE_KEY = 'linesfit-coach-mode';

export function CoachScreen() {
  const [tab, setTab] = useState<'chat' | 'memory'>('chat');
  const [mode, setMode] = useState<'llm' | 'offline' | null>(null);
  useEffect(() => {
    const m = window.localStorage.getItem(MODE_KEY);
    if (m === 'llm' || m === 'offline') setMode(m);
  }, []);
  const rememberMode = (m: 'llm' | 'offline') => {
    setMode(m);
    try { window.localStorage.setItem(MODE_KEY, m); } catch { /* ignore */ }
  };

  return (
    <div className="coach">
      <PageHead
        title="Coach"
        action={mode === 'offline' ? (
          <span className="pill pill--neutral" title="Sem IA conectada: respostas por regras"><Icon name="wifiOff" size={14} /> Modo offline</span>
        ) : undefined}
      />
      <div className="row-between" style={{ marginBottom: 'var(--s-4)' }}>
        <Segmented label="Seções do coach" value={tab} onChange={setTab} options={[{ value: 'chat', label: 'Conversa' }, { value: 'memory', label: 'Memória' }]} />
        {tab === 'chat' ? <WeeklyReviewButton onMode={rememberMode} /> : null}
      </div>
      {tab === 'chat' ? <Chat onMode={rememberMode} /> : <Memory />}
    </div>
  );
}

function WeeklyReviewButton({ onMode }: { onMode: (m: 'llm' | 'offline') => void }) {
  const toast = useToast();
  const review = useMutation((api) => api.weeklyReview(), {
    invalidate: ['coach', 'today'],
    onSuccess: (r) => { onMode(r.mode); toast.show(r.proposals.length ? 'Revisão pronta, com proposta para decidir' : 'Revisão semanal pronta', 'success'); },
  });
  return (
    <Button variant="secondary" size="sm" icon="history" loading={review.pending} onClick={() => review.run().catch((e) => toast.show(friendlyError(e), 'error'))}>
      Revisão semanal
    </Button>
  );
}

type Photo = Awaited<ReturnType<typeof fileToJpegBase64>>;
const MAX_PHOTOS = 3;

function Chat({ onMode }: { onMode: (m: 'llm' | 'offline') => void }) {
  const msgs = useApi('coach:messages', (api) => api.coachMessages({ limit: 50 }));
  const props = useApi('coach:proposals', (api) => api.proposals());
  const names = useExerciseNames();
  const { accept, reject } = useProposalActions();
  const toast = useToast();
  const [text, setText] = useState('');
  const [sending, setSending] = useState<string | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [issue, setIssue] = useState<AiIssue | undefined>(undefined);
  const [needsConsent, setNeedsConsent] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const markedRef = useRef(false);

  useEffect(() => {
    if (markedRef.current || !msgs.data) return;
    markedRef.current = true;
    if (msgs.data.some((m) => m.role === 'coach' && !m.readAt)) {
      void getApi().markRead().then(() => invalidate('today')).catch(() => {});
    }
  }, [msgs.data]);

  const list = useMemo(() => [...(msgs.data ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt)), [msgs.data]);
  const proposalById = useMemo(() => new Map((props.data ?? []).map((p) => [p.id, p])), [props.data]);
  const inlineIds = useMemo(() => new Set(list.flatMap((m) => m.proposalIds)), [list]);
  const orphanPending = (props.data ?? []).filter((p) => p.status === 'pending' && !inlineIds.has(p.id));

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [list.length, sending, issue]);

  const addPhotos = async (files: File[]) => {
    try {
      const added = await Promise.all(files.slice(0, MAX_PHOTOS - photos.length).map((f) => fileToJpegBase64(f)));
      setPhotos((prev) => [...prev, ...added].slice(0, MAX_PHOTOS));
      if (files.length > MAX_PHOTOS - photos.length) toast.show(`Até ${MAX_PHOTOS} fotos por mensagem`, 'info');
    } catch (e) {
      toast.show(friendlyError(e), 'error');
    }
  };

  const send = async (raw: string, grant = false) => {
    const t = raw.trim();
    if ((!t && !photos.length) || sending) return;
    const sent = photos;
    setSending(sent.length ? `[${sent.length} ${sent.length > 1 ? 'fotos' : 'foto'}] ${t}`.trim() : t);
    setText('');
    setPhotos([]);
    setNeedsConsent(false);
    try {
      if (grant) {
        await getApi().consent({ purpose: 'ai_analysis', decision: 'granted', documentVersion: '1.0' });
        void invalidate('consents');
      }
      const r = await getApi().sendCoach(t, sent.map((p) => ({ imageBase64: p.base64, mimeType: p.mimeType })));
      onMode(r.mode);
      setIssue(r.aiIssue ?? (r.mode === 'llm' ? null : undefined));
      mutateCache<CoachMessage[]>('coach:messages', (prev) => {
        const ids = new Set((prev ?? []).map((m) => m.id));
        return [...(prev ?? []), ...r.messages.filter((m) => !ids.has(m.id))];
      });
      if (r.proposals.length) mutateCache<CoachProposal[]>('coach:proposals', (prev) => [...r.proposals, ...(prev ?? [])]);
      void invalidate('coach:notes', 'today', 'nutrition', 'status', 'progress', 'body', 'checkin');
    } catch (e) {
      setText(t);
      setPhotos(sent);
      if (sent.length && isApiError(e) && e.status === 403) setNeedsConsent(true);
      else toast.show(friendlyError(e), 'error');
    } finally {
      setSending(null);
    }
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void send(text);
    }
  };

  return (
    <div className="chat">
      {orphanPending.length ? (
        <section className="stack" aria-label="Propostas pendentes" style={{ marginBottom: 'var(--s-4)' }}>
          {orphanPending.map((p) => <ProposalCard key={p.id} proposal={p} onAccept={accept} onReject={reject} names={names} compact />)}
        </section>
      ) : null}
      <div className="chat__log" role="log" aria-live="polite" aria-label="Conversa com o coach">
        {msgs.error && !msgs.data ? <ErrorState error={msgs.error} onRetry={() => void msgs.reload()} /> : !msgs.data ? (
          <div className="stack"><Skeleton height={80} width="80%" /><Skeleton height={48} width="60%" className="skel--right" /><Skeleton height={120} width="85%" /></div>
        ) : !list.length && !sending ? (
          <EmptyState icon="coach" title="Comece a conversa">Conte o que comeu, seu peso ou como foi o treino, e eu registro. Peça também para trocar um exercício ou uma refeição do cardápio.</EmptyState>
        ) : null}
        {list.map((m, i) => {
          const prev = list[i - 1];
          const showDay = !prev || formatShortDate(prev.createdAt) !== formatShortDate(m.createdAt);
          return (
            <div key={m.id} className="stack-sm">
              {showDay ? <p className="chat__day mono tiny">{formatShortDate(m.createdAt)}</p> : null}
              <Bubble m={m} />
              {m.proposalIds.map((id) => {
                const p = proposalById.get(id);
                return p ? <div key={id} className="chat__proposal"><ProposalCard proposal={p} onAccept={accept} onReject={reject} names={names} compact /></div> : null;
              })}
            </div>
          );
        })}
        {sending ? (
          <>
            <div className="bubble bubble--user"><UserText content={sending} /></div>
            <div className="bubble bubble--coach bubble--typing" aria-label="Coach digitando"><span /><span /><span /></div>
          </>
        ) : null}
        <AiNotice issue={issue} />
        <div ref={endRef} />
      </div>

      <div className="composer">
        <div className="composer__chips" role="group" aria-label="Sugestões rápidas">
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" className="chip chip--sm" onClick={() => void send(s)} disabled={!!sending}>{s}</button>
          ))}
        </div>
        {needsConsent ? (
          <div className="notice notice--amber" role="alert">
            <Icon name="shield" size={18} />
            <div className="stack-sm">
              <span>Posso enviar a foto para <strong>análise por IA</strong>? Ela é analisada e descartada.</span>
              <Button variant="primary" size="sm" onClick={() => void send(text, true)}>Permitir e enviar</Button>
            </div>
          </div>
        ) : null}
        {photos.length ? (
          <ul className="composer__photos" aria-label="Fotos para enviar">
            {photos.map((p, i) => (
              <li key={p.previewUrl}>
                <img src={p.previewUrl} alt={`Foto ${i + 1}`} />
                <button type="button" aria-label={`Remover foto ${i + 1}`} onClick={() => setPhotos((prev) => prev.filter((x) => x !== p))}><Icon name="close" size={14} /></button>
              </li>
            ))}
          </ul>
        ) : null}
        <form className="composer__box" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
          <input ref={fileRef} type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-label="Fotos da refeição"
            onChange={(e) => { void addPhotos([...(e.target.files ?? [])]); e.target.value = ''; }} />
          <button type="button" className="btn btn--ghost btn--icon" aria-label="Enviar foto da refeição" disabled={!!sending || photos.length >= MAX_PHOTOS} onClick={() => fileRef.current?.click()}><Icon name="camera" /></button>
          <label htmlFor="coach-input" className="sr-only">Mensagem para o coach</label>
          <textarea id="coach-input" rows={1} className="composer__input" placeholder="O que você comeu?" value={text} maxLength={4000} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} />
          <button type="submit" className="btn btn--primary btn--icon" disabled={(!text.trim() && !photos.length) || !!sending} aria-label="Enviar mensagem"><Icon name="send" /></button>
        </form>
      </div>
    </div>
  );
}

function UserText({ content }: { content: string }) {
  const n = Number(PHOTO_TAG.exec(content)?.[1] ?? 0);
  const text = content.replace(PHOTO_TAG, '');
  return (
    <>
      {n ? <p className="row"><Icon name="camera" size={18} /> {n > 1 ? `${n} fotos` : 'Foto'}</p> : null}
      {text ? <p>{text}</p> : null}
    </>
  );
}

function Bubble({ m }: { m: CoachMessage }) {
  const mine = m.role === 'user';
  const tag = !mine && m.trigger !== 'user_message' ? TRIGGER_LABEL[m.trigger] : null;
  return (
    <div className={cx('bubble', mine ? 'bubble--user' : 'bubble--coach', m.safety === 'urgent' || m.safety === 'blocking' ? 'bubble--danger' : m.safety === 'warning' ? 'bubble--warn' : null)}>
      {tag || m.safety ? (
        <div className="bubble__tags">
          {tag ? <span className="pill pill--violet">{tag}</span> : null}
          {m.safety === 'urgent' || m.safety === 'blocking' ? <span className="pill pill--off_track"><Icon name="alert" size={14} />Segurança</span> : m.safety === 'warning' ? <span className="pill pill--attention">Atenção</span> : null}
        </div>
      ) : null}
      {mine ? <UserText content={m.content} /> : <Markdown source={m.content} />}
      <span className="bubble__time mono">{formatTime(m.createdAt)}</span>
    </div>
  );
}

function Memory() {
  const notes = useApi('coach:notes', (api) => api.notes());
  const [toDelete, setToDelete] = useState<CoachNote | null>(null);
  const toast = useToast();
  const del = useMutation((api, id: string) => api.deleteNote(id), {
    invalidate: ['coach:notes'],
    onSuccess: () => { toast.show('Nota apagada da memória do coach', 'info'); setToDelete(null); },
  });
  return (
    <section aria-label="Memória do coach" className="stack">
      <p className="small muted">Tudo o que o coach lembra sobre você. Apague o que não estiver certo — ele deixa de considerar na hora.</p>
      {notes.error && !notes.data ? <ErrorState error={notes.error} onRetry={() => void notes.reload()} /> : !notes.data ? (
        <div className="stack"><Skeleton height={72} /><Skeleton height={72} /><Skeleton height={72} /></div>
      ) : !notes.data.length ? (
        <EmptyState icon="brain" title="Memória vazia">Conforme você conversa, o coach anota lesões, preferências e rotina aqui.</EmptyState>
      ) : (
        <ul className="notes">
          {notes.data.map((n) => (
            <li key={n.id} className="card card--flat note">
              <div className="row-between">
                <span className={cx('pill', n.category === 'injury' ? 'pill--off_track' : n.category === 'goal' ? 'pill--cyan' : 'pill--violet')}>{NOTE_CATEGORY_LABEL[n.category]}</span>
                <span className="tiny faint mono">{formatRelative(n.createdAt)}</span>
              </div>
              <p className="small">{n.content}</p>
              <button type="button" className="btn btn--ghost btn--sm note__del" onClick={() => setToDelete(n)} aria-label={`Apagar nota: ${n.content.slice(0, 40)}`}><Icon name="trash" size={16} />Apagar</button>
            </li>
          ))}
        </ul>
      )}
      <Sheet open={toDelete !== null} onClose={() => setToDelete(null)} title="Apagar esta nota?"
        footer={<div className="row"><Button variant="secondary" className="grow" onClick={() => setToDelete(null)}>Cancelar</Button><Button variant="danger" className="grow" icon="trash" loading={del.pending} onClick={() => toDelete && del.run(toDelete.id).catch(() => {})}>Apagar</Button></div>}>
        <p className="muted">“{toDelete?.content}”</p>
        {del.error ? <p className="field__error">{friendlyError(del.error)}</p> : null}
      </Sheet>
    </section>
  );
}
