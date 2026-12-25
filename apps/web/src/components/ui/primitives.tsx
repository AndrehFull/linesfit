'use client';

import Link from 'next/link';
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import type { StatusLevel } from '@linesfit/contracts';
import { STATUS_LEVEL_LABEL } from '@/lib/labels';
import { friendlyError } from '@/lib/api/errors';
import { Icon, type IconName } from './Icon';

const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ');
export { cx };

/* ---------------------------- Button ---------------------------- */

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
interface BtnStyle {
  variant?: Variant | undefined;
  size?: 'sm' | 'md' | 'lg' | undefined;
  block?: boolean | undefined;
  icon?: IconName | undefined;
  iconOnly?: boolean | undefined;
}

function btnClass({ variant = 'secondary', size = 'md', block, iconOnly }: BtnStyle, extra?: string) {
  return cx('btn', `btn--${variant}`, size !== 'md' && `btn--${size}`, block && 'btn--block', iconOnly && 'btn--icon', extra);
}

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & BtnStyle & { loading?: boolean | undefined }>(
  function Button({ variant, size, block, icon, iconOnly, loading, className, children, disabled, type = 'button', ...rest }, ref) {
    return (
      <button ref={ref} type={type} className={btnClass({ variant, size, block, iconOnly }, className)} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
        {loading ? <span className="btn__spinner" aria-hidden="true" /> : icon ? <Icon name={icon} /> : null}
        {children}
      </button>
    );
  },
);

export function ButtonLink({ href, variant, size, block, icon, className, children, ...rest }: BtnStyle & { href: string; className?: string; children: ReactNode; 'aria-label'?: string }) {
  return (
    <Link href={href} className={btnClass({ variant, size, block }, className)} {...rest}>
      {icon ? <Icon name={icon} /> : null}
      {children}
    </Link>
  );
}

/* ---------------------------- Card ---------------------------- */

export function Card({ children, className, tone, as: As = 'section', ...rest }: {
  children: ReactNode; className?: string | undefined; tone?: 'accent' | 'violet' | 'amber' | 'red' | 'flat' | undefined; as?: 'section' | 'div' | 'article' | 'li';
} & Record<`aria-${string}`, string | undefined>) {
  return <As className={cx('card', tone && `card--${tone}`, className)} {...rest}>{children}</As>;
}

export function CardHead({ title, sub, eyebrow, action }: { title: ReactNode; sub?: ReactNode; eyebrow?: ReactNode; action?: ReactNode }) {
  return (
    <div className="card__head">
      <div className="stack-sm" style={{ gap: 2 }}>
        {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
        <h2 className="card__title">{title}</h2>
        {sub ? <p className="card__sub">{sub}</p> : null}
      </div>
      {action}
    </div>
  );
}

/* ---------------------------- Status ---------------------------- */

export function StatusPill({ level, children }: { level: StatusLevel | 'neutral' | 'cyan' | 'violet'; children?: ReactNode }) {
  const label = children ?? (level in STATUS_LEVEL_LABEL ? STATUS_LEVEL_LABEL[level as StatusLevel] : '');
  return (
    <span className={`pill pill--${level}`}>
      <span className="pill__dot" aria-hidden="true" />
      {label}
    </span>
  );
}

/* ---------------------------- Página ---------------------------- */

export function PageHead({ eyebrow, title, sub, action }: { eyebrow?: ReactNode; title: ReactNode; sub?: ReactNode; action?: ReactNode }) {
  return (
    <header className="page-head reveal">
      {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
      <div className="page-head__row">
        <h1>{title}</h1>
        {action}
      </div>
      {sub ? <p>{sub}</p> : null}
    </header>
  );
}

/* ---------------------------- Estados ---------------------------- */

export function Skeleton({ height = 16, width = '100%', radius, className }: { height?: number | string; width?: number | string; radius?: number; className?: string }) {
  return <div className={cx('skel', className)} style={{ height, width, borderRadius: radius }} aria-hidden="true" />;
}

export function SkeletonCards({ count = 3, height = 120 }: { count?: number; height?: number }) {
  return (
    <div className="stack" role="status" aria-live="polite">
      <span className="sr-only">Carregando…</span>
      {Array.from({ length: count }, (_, i) => <Skeleton key={i} height={height} radius={18} />)}
    </div>
  );
}

export function EmptyState({ icon = 'sparkle', title, children, action }: { icon?: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty__icon"><Icon name={icon} /></div>
      <h3>{title}</h3>
      {children ? <p>{children}</p> : null}
      {action ? <div style={{ marginTop: 8 }}>{action}</div> : null}
    </div>
  );
}

export function ErrorState({ error, onRetry, title = 'Não foi possível carregar' }: { error: unknown; onRetry?: () => void; title?: string }) {
  return (
    <div className="empty error-box" role="alert">
      <div className="empty__icon"><Icon name="alert" /></div>
      <h3>{title}</h3>
      <p>{friendlyError(error)}</p>
      {onRetry ? <Button variant="secondary" size="sm" icon="refresh" onClick={onRetry} style={{ marginTop: 8 }}>Tentar de novo</Button> : null}
    </div>
  );
}

/* ---------------------------- Etapas ---------------------------- */

export function ProgressSteps({ total, current, label }: { total: number; current: number; label?: string }) {
  return (
    <div className="progress-steps" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={current + 1} aria-label={label ?? `Etapa ${current + 1} de ${total}`}>
      {Array.from({ length: total }, (_, i) => <span key={i} data-done={i <= current} />)}
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: Array<{ value: T; label: string }>; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}
