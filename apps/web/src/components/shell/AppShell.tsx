'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { CSSProperties, ReactNode } from 'react';
import { useApi } from '@/lib/api/hooks';
import { USE_MOCKS } from '@/lib/api';
import { BrandMark, Icon, type IconName } from '../ui/Icon';

const TABS: Array<{ href: string; label: string; icon: IconName; match: (p: string) => boolean }> = [
  { href: '/', label: 'Hoje', icon: 'today', match: (p) => p === '/' || p.startsWith('/dieta') },
  { href: '/evolucao', label: 'Evolução', icon: 'evolution', match: (p) => p.startsWith('/evolucao') },
  { href: '/coach', label: 'Coach', icon: 'coach', match: (p) => p.startsWith('/coach') },
  { href: '/plano', label: 'Plano', icon: 'plan', match: (p) => p.startsWith('/plano') },
  { href: '/perfil', label: 'Perfil', icon: 'profile', match: (p) => p.startsWith('/perfil') },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  const active = TABS.findIndex((t) => t.match(pathname));
  const { data: today } = useApi('today', (api) => api.today());
  const badge = (today?.pendingProposals ?? 0) + (today?.unreadCoachMessages ?? 0);
  const wide = pathname.startsWith('/evolucao') || pathname === '/' || pathname.startsWith('/dieta') || pathname.startsWith('/plano') || pathname.startsWith('/coach');

  return (
    <div className="app">
      <a href="#conteudo" className="sr-only">Pular para o conteúdo</a>
      <main id="conteudo" className={wide ? 'app__main app__main--wide' : 'app__main'}>
        <div className="topbar">
          <Link href="/" className="brand" aria-label="LinesFit, ir para Hoje">
            <BrandMark className="brand__mark" />
            <span>LinesFit</span>
          </Link>
          {USE_MOCKS ? <span className="pill pill--violet" title="Dados de demonstração em memória">modo demo</span> : null}
        </div>
        {children}
      </main>
      <nav className="tabbar" aria-label="Navegação principal">
        {active >= 0 ? <span className="tabbar__indicator" style={{ '--i': active } as CSSProperties} aria-hidden="true" /> : null}
        {TABS.map((t, i) => (
          <Link key={t.href} href={t.href} className="tabbar__item" aria-current={i === active ? 'page' : undefined}>
            <Icon name={t.icon} />
            <span>{t.label}</span>
            {t.href === '/coach' && badge > 0 ? <span className="tabbar__badge" aria-label={`${badge} novidades`}>{badge > 9 ? '9+' : badge}</span> : null}
          </Link>
        ))}
      </nav>
    </div>
  );
}
