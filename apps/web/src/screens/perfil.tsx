'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { ActivityLevel, Equipment, Goal, Interview } from '@linesfit/contracts';
import { getApi, USE_MOCKS } from '@/lib/api';
import { clearCache, invalidate, useApi, useMutation } from '@/lib/api/hooks';
import { friendlyError } from '@/lib/api/errors';
import { formatCm, formatKg, formatShortDate, localIsoDate } from '@/lib/format';
import { ACTIVITY_LABEL, EQUIPMENT_LABEL, EXPERIENCE_LABEL, GOAL_LABEL } from '@/lib/labels';
import { useToast } from '@/components/ui/Toast';
import { Button, ButtonLink, Card, CardHead, ErrorState, PageHead, Skeleton } from '@/components/ui/primitives';
import { ChipGroup, DecimalField, Field, TextField } from '@/components/ui/inputs';
import { Sheet } from '@/components/ui/Sheet';
import { AiCreditsCard } from '@/components/system/AiCredits';
import { UpdateCard } from '@/components/system/UpdateCard';
import { Icon } from '@/components/ui/Icon';

export function PerfilScreen() {
  const me = useApi('me', (api) => api.me());
  const profile = useApi('profile', (api) => api.getProfile());
  const consents = useApi('consents', (api) => api.listConsents());
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const router = useRouter();
  const toast = useToast();
  const [deviceTz, setDeviceTz] = useState<string | null>(null);
  useEffect(() => { setDeviceTz(Intl.DateTimeFormat().resolvedOptions().timeZone); }, []);

  const logout = useMutation((api) => api.logout(), {
    onSuccess: () => { clearCache(); router.replace('/entrar'); },
  });
  const exp = useMutation(async (api) => {
    const data = await api.export();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `linesfit-export-${localIsoDate()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  }, { onSuccess: () => toast.show('Exportação baixada', 'success') });
  const consent = useMutation((api, decision: 'granted' | 'revoked') => api.consent({ purpose: 'ai_analysis', decision, documentVersion: '1.0' }), {
    invalidate: ['consents'],
    onSuccess: (c) => toast.show(c.decision === 'granted' ? 'Análise por IA permitida' : 'Análise por IA revogada', 'success'),
  });
  const photoGranted = consents.data?.find((c) => c.purpose === 'photo_storage')?.decision === 'granted';
  const [confirmPhotos, setConfirmPhotos] = useState(false);
  const photoConsent = useMutation((api, decision: 'granted' | 'revoked') => api.consent({ purpose: 'photo_storage', decision, documentVersion: '1.0' }), {
    invalidate: ['consents', 'bodyScans', 'bodyTimeline'],
    onSuccess: (c) => { setConfirmPhotos(false); toast.show(c.decision === 'granted' ? 'As próximas fotos serão guardadas.' : 'Fotos apagadas. Os resultados continuam.', 'success'); },
  });
  const aiConsent = consents.data?.find((c) => c.purpose === 'ai_analysis') ?? null;
  const aiGranted = aiConsent?.decision === 'granted';

  const iv = profile.data?.interview ?? null;
  const initials = (me.data?.displayName ?? me.data?.email ?? '?').trim().slice(0, 2).toUpperCase();

  return (
    <>
      <PageHead title="Perfil" />
      <div className="stack">
        {me.error && !me.data ? <ErrorState error={me.error} onRetry={() => void me.reload()} /> : !me.data ? <Skeleton height={110} radius={18} /> : (
          <Card className="reveal">
            <div className="row">
              <span className="avatar" aria-hidden="true">{initials}</span>
              <div className="grow">
                <h2>{me.data.displayName ?? 'Sem nome'}</h2>
                <p className="small muted">{me.data.email}</p>
                <p className="tiny faint mono">desde {formatShortDate(me.data.createdAt)}</p>
              </div>
              <Button variant="secondary" size="sm" icon="edit" onClick={() => setAccountOpen(true)}>Editar</Button>
            </div>
            <hr className="divider" style={{ margin: 'var(--s-4) 0' }} />
            <div className="row-between">
              <div className="row">
                <span className="icon-box"><Icon name="globe" /></span>
                <div>
                  <p className="small">Fuso horário</p>
                  <p className="tiny faint mono">{me.data.timezone}</p>
                </div>
              </div>
              {deviceTz && deviceTz !== me.data.timezone ? <span className="pill pill--attention" title="O briefing diário usa o fuso da conta">aparelho: {deviceTz}</span> : <span className="pill pill--on_track">sincronizado</span>}
            </div>
            <p className="tiny faint" style={{ marginTop: 8 }}>O briefing diário chega às 7h e a revisão semanal no domingo às 20h, neste fuso.</p>
          </Card>
        )}

        <Card className="reveal reveal-2">
          <CardHead title="Seus dados" action={iv ? <Button variant="secondary" size="sm" icon="edit" onClick={() => setEditOpen(true)}>Editar</Button> : undefined} />
          {profile.error && !profile.data ? <ErrorState error={profile.error} onRetry={() => void profile.reload()} /> : !profile.data ? <Skeleton height={180} /> : iv ? (
            <>
              <dl className="kv">
                <dt>Objetivo</dt><dd>{GOAL_LABEL[iv.goal]}</dd>
                <dt>Experiência</dt><dd>{EXPERIENCE_LABEL[iv.experience]}</dd>
                <dt>Rotina</dt><dd>{iv.daysPerWeek} dias · {iv.sessionMinutes} min</dd>
                <dt>Equipamento</dt><dd>{EQUIPMENT_LABEL[iv.equipment]}</dd>
                <dt>Altura · peso inicial</dt><dd>{formatCm(iv.heightCm)} · {formatKg(iv.weightKg)}</dd>
                <dt>Atividade</dt><dd>{ACTIVITY_LABEL[iv.activityLevel]}</dd>
                <dt>Refeições/dia</dt><dd>{iv.mealsPerDay}</dd>
              </dl>
              {iv.injuries ? <p className="small muted" style={{ marginTop: 12 }}><strong>Lesões:</strong> {iv.injuries}</p> : null}
              {iv.dietaryRestrictions ? <p className="small muted"><strong>Alimentação:</strong> {iv.dietaryRestrictions}</p> : null}
              <Link href="/onboarding" className="small" style={{ display: 'inline-block', marginTop: 12 }}>Refazer entrevista completa e gerar novo plano →</Link>
            </>
          ) : (
            <ButtonLink href="/onboarding" variant="primary" icon="sparkle">Responder entrevista</ButtonLink>
          )}
        </Card>

        <Card className="reveal reveal-3">
          <CardHead title="Privacidade" />
          <div className="stack">
            <div className="row-between">
              <div className="row grow">
                <span className="icon-box icon-box--violet"><Icon name="coach" /></span>
                <div className="grow">
                  <p className="small">Análise por IA</p>
                  <p className="tiny faint">Permite que o coach use seus registros para sugerir ajustes.</p>
                  {aiConsent ? <p className="tiny faint mono">desde {formatShortDate(aiConsent.decidedAt)}</p> : null}
                </div>
              </div>
              {consents.data ? (
                <span className={`pill ${aiGranted ? 'pill--on_track' : 'pill--attention'}`}>{aiGranted ? 'permitida' : aiConsent ? 'revogada' : 'não decidida'}</span>
              ) : null}
            </div>
            {consents.error && !consents.data ? <ErrorState error={consents.error} onRetry={() => void consents.reload()} /> : !consents.data ? <Skeleton height={36} /> : (
              <div className="row">
                {aiGranted ? (
                  <Button variant="ghost" size="sm" className="grow" onClick={() => consent.run('revoked').catch((e) => toast.show(friendlyError(e), 'error'))} loading={consent.pending}>Revogar</Button>
                ) : (
                  <Button variant="secondary" size="sm" className="grow" onClick={() => consent.run('granted').catch((e) => toast.show(friendlyError(e), 'error'))} loading={consent.pending}>Permitir</Button>
                )}
              </div>
            )}
            <div className="row-between">
              <div className="row grow">
                <span className="icon-box icon-box--violet"><Icon name="camera" /></span>
                <div className="grow">
                  <p className="small">Fotos da evolução</p>
                  <p className="tiny faint">Guardadas em espaço privado, só para você comparar.</p>
                </div>
              </div>
              {consents.data ? <span className={`pill ${photoGranted ? 'pill--on_track' : ''}`}>{photoGranted ? 'guardando' : 'não guarda'}</span> : null}
            </div>
            {confirmPhotos ? <p className="small">Isso apaga agora todas as suas fotos, sem volta. Os números das avaliações ficam.</p> : null}
            {consents.data ? (
              <div className="row">
                {!photoGranted ? <Button variant="secondary" size="sm" className="grow" loading={photoConsent.pending} onClick={() => photoConsent.run('granted').catch((e) => toast.show(friendlyError(e), 'error'))}>Permitir guardar</Button>
                  : confirmPhotos ? <>
                    <Button variant="ghost" size="sm" className="grow" onClick={() => setConfirmPhotos(false)}>Cancelar</Button>
                    <Button variant="danger" size="sm" className="grow" loading={photoConsent.pending} onClick={() => photoConsent.run('revoked').catch((e) => toast.show(friendlyError(e), 'error'))}>Apagar todas</Button>
                  </> : <Button variant="ghost" size="sm" className="grow" onClick={() => setConfirmPhotos(true)}>Parar de guardar e apagar</Button>}
              </div>
            ) : null}
            <hr className="divider" />
            <Button variant="secondary" icon="download" block loading={exp.pending} onClick={() => exp.run().catch((e) => toast.show(friendlyError(e), 'error'))}>Exportar meus dados (JSON)</Button>
            <Button variant="secondary" icon="logout" block loading={logout.pending} onClick={() => logout.run().catch((e) => toast.show(friendlyError(e), 'error'))}>Sair</Button>
            <Button variant="danger" icon="trash" block onClick={() => setDeleteOpen(true)}>Excluir conta</Button>
          </div>
        </Card>
        <AiCreditsCard />
        <UpdateCard />
        {USE_MOCKS ? (
          <p className="tiny faint center">Modo demo: dados ficam só neste navegador. Para recomeçar, saia e entre de novo com outro e-mail.</p>
        ) : null}
      </div>
      {iv ? <EditProfileSheet open={editOpen} onClose={() => setEditOpen(false)} interview={iv} /> : null}
      <DeleteAccountSheet open={deleteOpen} onClose={() => setDeleteOpen(false)} />
      {me.data ? <AccountSheet open={accountOpen} onClose={() => setAccountOpen(false)} displayName={me.data.displayName ?? ''} timezone={me.data.timezone} deviceTz={deviceTz} /> : null}
    </>
  );
}

function EditProfileSheet({ open, onClose, interview }: { open: boolean; onClose: () => void; interview: Interview }) {
  const toast = useToast();
  const [d, setD] = useState<Interview>(interview);
  const [regen, setRegen] = useState(false);
  useEffect(() => { if (open) { setD(interview); setRegen(false); } }, [open, interview]);
  const save = useMutation(async (api) => {
    await api.putProfile(d);
    if (regen) await api.generatePlan();
  }, {
    invalidate: ['profile', 'today', 'plan', 'plans', 'targets', 'nutrition', 'body', 'status'],
    onSuccess: () => { toast.show(regen ? 'Perfil salvo e novo plano gerado' : 'Perfil atualizado', 'success'); onClose(); },
  });
  const valid = d.weightKg >= 30 && d.weightKg <= 300;
  return (
    <Sheet open={open} onClose={onClose} title="Editar entrevista"
      footer={<Button variant="primary" size="lg" block disabled={!valid} loading={save.pending} onClick={() => save.run().catch(() => {})}>Salvar</Button>}>
      <Field label="Objetivo">
        <ChipGroup size="sm" label="Objetivo" value={[d.goal]} onChange={(v) => setD({ ...d, goal: v[0] as Goal })} options={(Object.keys(GOAL_LABEL) as Goal[]).map((g) => ({ value: g, label: GOAL_LABEL[g] }))} />
      </Field>
      <Field label="Dias por semana">
        <ChipGroup size="sm" label="Dias" value={[String(d.daysPerWeek)]} onChange={(v) => setD({ ...d, daysPerWeek: Number(v[0]) })} options={['2', '3', '4', '5', '6'].map((x) => ({ value: x, label: x }))} />
      </Field>
      <Field label="Minutos por treino">
        <ChipGroup size="sm" label="Minutos" value={[String(d.sessionMinutes)]} onChange={(v) => setD({ ...d, sessionMinutes: Number(v[0]) })} options={['30', '45', '60', '75', '90'].map((x) => ({ value: x, label: x }))} />
      </Field>
      <Field label="Equipamento">
        <ChipGroup size="sm" label="Equipamento" value={[d.equipment]} onChange={(v) => setD({ ...d, equipment: v[0] as Equipment })} options={(Object.keys(EQUIPMENT_LABEL) as Equipment[]).map((g) => ({ value: g, label: EQUIPMENT_LABEL[g] }))} />
      </Field>
      <Field label="Atividade diária">
        <ChipGroup size="sm" label="Atividade" value={[d.activityLevel]} onChange={(v) => setD({ ...d, activityLevel: v[0] as ActivityLevel })} options={(Object.keys(ACTIVITY_LABEL) as ActivityLevel[]).map((g) => ({ value: g, label: ACTIVITY_LABEL[g] }))} />
      </Field>
      <DecimalField label="Peso de referência" unit="kg" value={d.weightKg} onChange={(v) => setD({ ...d, weightKg: v ?? 0 })} min={30} max={300} />
      <Field label="Lesões e limitações" htmlFor="einj">
        <textarea id="einj" className="textarea" maxLength={1000} value={d.injuries} onChange={(e) => setD({ ...d, injuries: e.target.value })} />
      </Field>
      <Field label="Restrições alimentares" htmlFor="ediet">
        <textarea id="ediet" className="textarea" maxLength={500} value={d.dietaryRestrictions} onChange={(e) => setD({ ...d, dietaryRestrictions: e.target.value })} />
      </Field>
      <label className="check">
        <input type="checkbox" checked={regen} onChange={(e) => setRegen(e.target.checked)} />
        <span>Gerar um novo plano de treino com essas respostas (o atual fica no histórico de versões).</span>
      </label>
      {save.error ? <p className="field__error" role="alert">{friendlyError(save.error)}</p> : null}
    </Sheet>
  );
}

function DeleteAccountSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => { if (open) { setConfirm(''); setError(null); } }, [open]);
  const ok = confirm.trim().toUpperCase() === 'EXCLUIR';
  const run = async () => {
    setPending(true);
    setError(null);
    try {
      await getApi().deleteAccount();
      clearCache();
      void invalidate();
      router.replace('/entrar');
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Excluir conta"
      footer={<div className="row"><Button variant="secondary" className="grow" onClick={onClose}>Cancelar</Button><Button variant="danger" className="grow" icon="trash" disabled={!ok} loading={pending} onClick={() => void run()}>Excluir definitivamente</Button></div>}>
      <p className="notice notice--red"><Icon name="alert" size={18} /> Isso apaga permanentemente treinos, medidas, refeições, conversas e a memória do coach. Não dá para desfazer.</p>
      <p className="small muted">Dica: exporte seus dados antes.</p>
      <TextField label='Digite "EXCLUIR" para confirmar' value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" data-autofocus />
      {error ? <p className="field__error" role="alert">{friendlyError(error)}</p> : null}
    </Sheet>
  );
}

const COMMON_TZ = ['America/Sao_Paulo', 'America/Manaus', 'America/Cuiaba', 'America/Belem', 'America/Fortaleza', 'America/Recife', 'America/Bahia', 'America/Porto_Velho', 'America/Rio_Branco', 'America/Noronha', 'Europe/Lisbon', 'America/New_York', 'UTC'];

function AccountSheet({ open, onClose, displayName, timezone, deviceTz }: { open: boolean; onClose: () => void; displayName: string; timezone: string; deviceTz: string | null }) {
  const toast = useToast();
  const [name, setName] = useState(displayName);
  const [tz, setTz] = useState(timezone);
  useEffect(() => { if (open) { setName(displayName); setTz(timezone); } }, [open, displayName, timezone]);
  const zones = [...new Set([timezone, ...(deviceTz ? [deviceTz] : []), ...COMMON_TZ])];
  const save = useMutation((api) => api.updateMe({
    ...(name.trim() !== displayName ? { displayName: name.trim() } : {}),
    ...(tz !== timezone ? { timezone: tz } : {}),
  }), {
    invalidate: ['me', 'today'],
    onSuccess: () => { toast.show('Conta atualizada', 'success'); onClose(); },
  });
  const changed = name.trim() !== displayName || tz !== timezone;
  return (
    <Sheet open={open} onClose={onClose} title="Conta"
      footer={<Button variant="primary" size="lg" block disabled={!changed || !name.trim()} loading={save.pending} onClick={() => save.run().catch(() => {})}>Salvar</Button>}>
      <TextField label="Nome" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} error={!name.trim() ? 'Informe um nome' : null} />
      <Field label="Fuso horário" htmlFor="tz" hint="Usado no briefing das 7h e na revisão de domingo às 20h.">
        <select id="tz" className="select" value={tz} onChange={(e) => setTz(e.target.value)}>
          {zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}{z === deviceTz ? ' (este aparelho)' : ''}</option>)}
        </select>
      </Field>
      {save.error ? <p className="field__error" role="alert">{friendlyError(save.error)}</p> : null}
    </Sheet>
  );
}
