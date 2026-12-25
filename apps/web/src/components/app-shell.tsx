import Link from 'next/link';

type Destination = 'hoje' | 'evolucao' | 'plano' | 'perfil';

const destinations: Array<{ id: Destination; href: string; label: string }> = [
  { id: 'hoje', href: '/', label: 'Hoje' },
  { id: 'evolucao', href: '/evolucao', label: 'Evolução' },
  { id: 'plano', href: '/plano', label: 'Plano' },
  { id: 'perfil', href: '/perfil', label: 'Perfil' },
];

export function AppShell({ children, active = 'hoje' }: Readonly<{ children: React.ReactNode; active?: Destination }>) {
  return (
    <main className="shell">
      <header className="topbar">
        <Link className="wordmark" href="/">LinesFit</Link>
        <Link className="avatar" href="/perfil" aria-label="Abrir perfil">AL</Link>
      </header>
      {children}
      <nav className="tabbar" aria-label="Navegação principal">
        {destinations.map((item) => (
          <Link className={active === item.id ? 'active' : undefined} href={item.href} key={item.id}>{item.label}</Link>
        ))}
      </nav>
    </main>
  );
}

export function FlowShell({ children, step }: Readonly<{ children: React.ReactNode; step?: string }>) {
  return (
    <main className="flow-shell">
      <header className="flow-topbar">
        <Link className="wordmark" href="/">LinesFit</Link>
        {step ? <span className="mono-note">{step}</span> : null}
      </header>
      {children}
    </main>
  );
}

export function PageIntro({ eyebrow, title, children }: Readonly<{ eyebrow: string; title: string; children?: React.ReactNode }>) {
  return (
    <header className="page-intro">
      <p className="eyebrow">{eyebrow}</p>
      <h1>{title}</h1>
      {children ? <div className="lead">{children}</div> : null}
    </header>
  );
}
