'use client';

import { useEffect, useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { formatNumber, parseDecimal, clamp } from '@/lib/format';
import { Icon } from './Icon';

/* ---------------------------- Field ---------------------------- */

export function Field({ label, hint, error, children, htmlFor }: { label: ReactNode; hint?: ReactNode; error?: string | null | undefined; children: ReactNode; htmlFor?: string | undefined }) {
  return (
    <div className="field">
      <label className="field__label" htmlFor={htmlFor}>{label}</label>
      {children}
      {error ? <span className="field__error" role="alert">{error}</span> : hint ? <span className="field__hint">{hint}</span> : null}
    </div>
  );
}

export function TextField({ label, hint, error, unit, ...rest }: { label: ReactNode; hint?: ReactNode; error?: string | null | undefined; unit?: string | undefined } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const input = <input id={id} className="input" aria-invalid={error ? true : undefined} {...rest} />;
  return (
    <Field label={label} hint={hint} error={error ?? null} htmlFor={id}>
      {unit ? <div className="input-suffix">{input}<span className="input-suffix__unit">{unit}</span></div> : input}
    </Field>
  );
}

/** Campo numérico com vírgula pt-BR; emite number | null. */
export function DecimalField({ label, value, onChange, unit, hint, min, max, placeholder, error }: {
  label: ReactNode; value: number | null | undefined; onChange: (v: number | null) => void; unit?: string | undefined; hint?: ReactNode; min?: number | undefined; max?: number | undefined; placeholder?: string | undefined; error?: string | null | undefined;
}) {
  const [text, setText] = useState(value === null || value === undefined ? '' : formatNumber(value, 1));
  useEffect(() => {
    const parsed = parseDecimal(text);
    if (parsed !== (value ?? null)) setText(value === null || value === undefined ? '' : formatNumber(value, 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const n = parseDecimal(text);
  const outOfRange = n !== null && ((min !== undefined && n < min) || (max !== undefined && n > max));
  return (
    <TextField
      label={label}
      unit={unit}
      hint={hint}
      inputMode="decimal"
      placeholder={placeholder}
      value={text}
      error={error ?? (outOfRange ? `Use um valor entre ${formatNumber(min ?? 0)} e ${formatNumber(max ?? 0)}` : null)}
      onChange={(e) => {
        setText(e.target.value);
        onChange(parseDecimal(e.target.value));
      }}
    />
  );
}

/* ---------------------------- Chips ---------------------------- */

export function ChipGroup<T extends string>({ options, value, onChange, multiple, label, size }: {
  options: Array<{ value: T; label: string }>; value: T[]; onChange: (v: T[]) => void; multiple?: boolean; label: string; size?: 'sm';
}) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            className={size === 'sm' ? 'chip chip--sm' : 'chip'}
            aria-pressed={on}
            onClick={() => onChange(multiple ? (on ? value.filter((v) => v !== o.value) : [...value, o.value]) : [o.value])}
          >
            {on ? <Icon name="check" size={16} /> : null}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Opções grandes com descrição (radiogroup). */
export function OptionList<T extends string | number>({ options, value, onChange, label }: {
  options: Array<{ value: T; title: string; desc?: string }>; value: T | null; onChange: (v: T) => void; label: string;
}) {
  return (
    <div className="options" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" role="radio" aria-checked={value === o.value} className="option" onClick={() => onChange(o.value)}>
          <span className="grow">
            <span className="option__title" style={{ display: 'block' }}>{o.title}</span>
            {o.desc ? <span className="option__desc">{o.desc}</span> : null}
          </span>
          {value === o.value ? <Icon name="check" className="text-cyan" /> : null}
        </button>
      ))}
    </div>
  );
}

/** Escala 1–5 de toque único. */
export function ScaleInput({ label, value, onChange, low, high }: { label: string; value: number | null; onChange: (v: number) => void; low: string; high: string }) {
  const id = useId();
  return (
    <div className="stack-sm">
      <div className="row-between">
        <span id={id} className="field__label">{label}</span>
      </div>
      <div className="scale" role="radiogroup" aria-labelledby={id}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} de 5${n === 1 ? ` (${low})` : n === 5 ? ` (${high})` : ''}`} className="scale__btn" onClick={() => onChange(n)}>
            {n}
            {n === 1 ? <small>{low}</small> : n === 5 ? <small>{high}</small> : null}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------- Stepper grande ---------------------------- */

export function NumberStepper({ label, value, onChange, step = 1, min = 0, max = 999, unit, decimals = 1, placeholder = '—' }: {
  label: string; value: number | null; onChange: (v: number | null) => void; step?: number; min?: number; max?: number; unit?: string; decimals?: number; placeholder?: string;
}) {
  const id = useId();
  const [text, setText] = useState(value === null ? '' : formatNumber(value, decimals));
  useEffect(() => {
    if (parseDecimal(text) !== value) setText(value === null ? '' : formatNumber(value, decimals));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, decimals]);
  const bump = (dir: 1 | -1) => {
    const base = value ?? (dir > 0 ? min - step : min);
    const next = clamp(Math.round((base + dir * step) * 100) / 100, min, max);
    onChange(next);
  };
  return (
    <div className="stepper">
      <label className="stepper__label" htmlFor={id}>{label}</label>
      <div className="stepper__body">
        <button type="button" className="stepper__btn" onClick={() => bump(-1)} disabled={value !== null && value <= min} aria-label={`Diminuir ${label.toLowerCase()} em ${formatNumber(step)}`}>
          <Icon name="minus" />
        </button>
        <input
          id={id}
          className="stepper__input"
          inputMode={decimals > 0 ? 'decimal' : 'numeric'}
          value={text}
          placeholder={placeholder}
          onChange={(e) => {
            setText(e.target.value);
            const n = parseDecimal(e.target.value);
            onChange(n === null ? null : clamp(n, min, max));
          }}
          onFocus={(e) => e.currentTarget.select()}
          aria-describedby={unit ? `${id}-u` : undefined}
        />
        <button type="button" className="stepper__btn" onClick={() => bump(1)} disabled={value !== null && value >= max} aria-label={`Aumentar ${label.toLowerCase()} em ${formatNumber(step)}`}>
          <Icon name="plus" />
        </button>
      </div>
      {unit ? <span id={`${id}-u`} className="stepper__unit">{unit}</span> : null}
    </div>
  );
}
