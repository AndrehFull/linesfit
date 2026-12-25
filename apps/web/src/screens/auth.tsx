'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { USE_MOCKS } from '@/lib/api';
import { friendlyError } from '@/lib/api/errors';
import { clearCache, useApi, useMutation } from '@/lib/api/hooks';
import { Button } from '@/components/ui/primitives';
import { TextField } from '@/components/ui/inputs';
import { Icon } from '@/components/ui/Icon';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [touched, setTouched] = useState(false);
  const login = useMutation((api, body: { email: string; password: string }) => api.login(body), {
    onSuccess: (me) => {
      clearCache();
      router.replace(me.onboardingCompleted ? '/' : '/onboarding');
    },
  });
  const health = useApi('health', (api) => api.health());
  const emailError = touched && !EMAIL_RE.test(email) ? 'Informe um e-mail válido' : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!EMAIL_RE.test(email) || !password) return;
    login.run({ email: email.trim(), password }).catch(() => {});
  };

  return (
    <form className="card auth__card reveal reveal-2" onSubmit={submit} noValidate>
      <div className="stack-sm">
        <h1>Entrar</h1>
        <p className="muted">Seu coach está esperando o check-in de hoje.</p>
      </div>
      {USE_MOCKS ? (
        <p className="auth__demo small"><Icon name="info" size={16} /> Modo demo: qualquer e-mail e senha entram na conta de demonstração.</p>
      ) : null}
      <TextField label="E-mail" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} error={emailError} required />
      <TextField label="Senha" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={touched && !password ? 'Informe a senha' : null} required />
      {login.error ? <p className="field__error" role="alert">{friendlyError(login.error)}</p> : null}
      <Button type="submit" variant="primary" size="lg" block loading={login.pending}>Entrar</Button>
      {health.data?.registrationOpen === false ? null : <p className="center small muted">Ainda não tem conta? <Link href="/criar-conta">Criar conta</Link></p>}
    </form>
  );
}

export function RegisterScreen() {
  const router = useRouter();
  const [form, setForm] = useState({ displayName: '', email: '', password: '', terms: false, ai: false }); // doc 06: nenhum opt-in vem marcado
  const [touched, setTouched] = useState(false);
  const register = useMutation(async (api, f: typeof form) => {
    const me = await api.register({ email: f.email.trim(), password: f.password, displayName: f.displayName.trim(), acceptedTerms: true });
    await api.consent({ purpose: 'terms', decision: 'granted', documentVersion: '1.0' }).catch(() => {});
    await api.consent({ purpose: 'privacy', decision: 'granted', documentVersion: '1.0' }).catch(() => {});
    await api.consent({ purpose: 'ai_analysis', decision: f.ai ? 'granted' : 'denied', documentVersion: '1.0' }).catch(() => {});
    return me;
  }, {
    onSuccess: () => {
      clearCache();
      router.replace('/onboarding');
    },
  });

  const errors = {
    displayName: !form.displayName.trim() ? 'Como podemos chamar você?' : null,
    email: !EMAIL_RE.test(form.email) ? 'Informe um e-mail válido' : null,
    password: form.password.length < 8 ? 'Use pelo menos 8 caracteres' : null,
    terms: !form.terms ? 'É preciso aceitar os termos para continuar' : null,
  };
  const valid = Object.values(errors).every((e) => !e);
  const show = (k: keyof typeof errors) => (touched ? errors[k] : null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!valid) return;
    register.run(form).catch(() => {});
  };

  return (
    <form className="card auth__card reveal reveal-2" onSubmit={submit} noValidate>
      <div className="stack-sm">
        <h1>Criar conta</h1>
        <p className="muted">Leva 3 minutos para montar seu plano.</p>
      </div>
      <TextField label="Nome" autoComplete="given-name" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} error={show('displayName')} maxLength={80} />
      <TextField label="E-mail" type="email" autoComplete="email" inputMode="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} error={show('email')} />
      <TextField label="Senha" type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} error={show('password')} hint="Mínimo de 8 caracteres." />
      <div>
        <label className="check">
          <input type="checkbox" checked={form.terms} onChange={(e) => setForm({ ...form, terms: e.target.checked })} aria-invalid={show('terms') ? true : undefined} />
          <span>Li e aceito os <strong>Termos de uso</strong> e a <strong>Política de privacidade</strong>. Entendo que o LinesFit não substitui orientação médica.</span>
        </label>
        {show('terms') ? <span className="field__error" role="alert">{errors.terms}</span> : null}
        <label className="check">
          <input type="checkbox" checked={form.ai} onChange={(e) => setForm({ ...form, ai: e.target.checked })} />
          <span>Permitir que o coach de IA analise meus dados de treino, nutrição e check-ins para sugerir ajustes. (Pode ser revogado no perfil.)</span>
        </label>
      </div>
      {register.error ? <p className="field__error" role="alert">{friendlyError(register.error)}</p> : null}
      <Button type="submit" variant="primary" size="lg" block loading={register.pending}>Criar conta</Button>
      <p className="center small muted">Já tem conta? <Link href="/entrar">Entrar</Link></p>
    </form>
  );
}
