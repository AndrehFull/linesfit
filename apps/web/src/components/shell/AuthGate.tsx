'use client';

import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { useApi } from '@/lib/api/hooks';
import { isApiError } from '@/lib/api/errors';
import { ErrorState } from '../ui/primitives';
import { BrandMark } from '../ui/Icon';

export function FullScreenLoader({ label = 'Carregando' }: { label?: string }) {
  return (
    <div className="boot" role="status" aria-live="polite">
      <div className="boot__mark"><BrandMark size={56} /></div>
      <div className="boot__scan" aria-hidden="true" />
      <span className="eyebrow">{label}…</span>
    </div>
  );
}

/**
 * Protege rotas: sem sessão → /entrar; sem onboarding → /onboarding (quando `requireOnboarded`).
 * `guestOnly` faz o inverso (telas de login): com sessão → / ou /onboarding.
 */
export function AuthGate({ children, mode = 'onboarded' }: { children: ReactNode; mode?: 'onboarded' | 'authed' | 'guest' }) {
  const router = useRouter();
  const { data: me, error, loading, reload } = useApi('me', (api) => api.me());
  const unauthorized = isApiError(error) && error.status === 401;

  let target: string | null = null;
  if (mode === 'guest') {
    if (me) target = me.onboardingCompleted ? '/' : '/onboarding';
  } else if (unauthorized) target = '/entrar';
  else if (me && mode === 'onboarded' && !me.onboardingCompleted) target = '/onboarding';

  useEffect(() => {
    if (target) router.replace(target);
  }, [target, router]);

  if (mode === 'guest') {
    if (target) return <FullScreenLoader label="Entrando" />;
    if (loading && !error) return <FullScreenLoader />;
    return <>{children}</>;
  }
  if (target) return <FullScreenLoader label="Redirecionando" />;
  if (error && !unauthorized) {
    return (
      <div className="app__main" style={{ paddingTop: 80 }}>
        <ErrorState error={error} onRetry={() => void reload()} title="Não conseguimos falar com o servidor" />
      </div>
    );
  }
  if (loading || !me) return <FullScreenLoader />;
  return <>{children}</>;
}
