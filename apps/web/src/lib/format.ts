/** Formatação pt-BR (números, unidades, datas). Puro e testável. */

const LOCALE = 'pt-BR';

export function formatNumber(value: number | null | undefined, maxDecimals = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat(LOCALE, { maximumFractionDigits: maxDecimals, minimumFractionDigits: 0 }).format(value);
}

export function formatKg(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return `${formatNumber(value, 1)} kg`;
}

export function formatKcal(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return `${formatNumber(Math.round(value), 0)} kcal`;
}

export function formatGrams(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return `${formatNumber(Math.round(value), 0)} g`;
}

export function formatCm(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return `${formatNumber(value, 1)} cm`;
}

export function formatPercent(value: number | null | undefined, maxDecimals = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${formatNumber(value, maxDecimals)}%`;
}

/** Diferença com sinal: +1,2 kg / −0,4 kg (usa sinal de menos tipográfico). */
export function formatDelta(value: number | null | undefined, unit = '', maxDecimals = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const abs = formatNumber(Math.abs(value), maxDecimals);
  const sign = value > 0 ? '+' : value < 0 ? '−' : '±';
  return `${sign}${abs}${unit ? ` ${unit}` : ''}`;
}

/** Converte "YYYY-MM-DD" para Date local ao meio-dia (evita saltos de fuso). */
export function parseIsoDate(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, 12, 0, 0);
}

function toDate(value: string | Date): Date {
  if (value instanceof Date) return value;
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? parseIsoDate(value) : new Date(value);
}

/** "25 dez" */
export function formatShortDate(value: string | Date): string {
  const s = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short' }).format(toDate(value));
  return s.replace('.', '').replace(' de ', ' ');
}

/** "sexta-feira, 25 de dezembro" */
export function formatLongDate(value: string | Date): string {
  return new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' }).format(toDate(value));
}

/** "14:05" */
export function formatTime(value: string | Date): string {
  return new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit' }).format(toDate(value));
}

/** mm:ss para cronômetro. */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** "agora", "há 5 min", "há 3 h", "ontem", "há 4 dias", ou data curta. */
export function formatRelative(value: string | Date, now: Date = new Date()): string {
  const d = toDate(value);
  const diff = (now.getTime() - d.getTime()) / 1000;
  if (diff < 60) return 'agora';
  if (diff < 3600) return `há ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `há ${Math.floor(diff / 3600)} h`;
  const days = Math.floor(diff / 86400);
  if (days === 1) return 'ontem';
  if (days < 7) return `há ${days} dias`;
  return formatShortDate(d);
}

/** Data local "YYYY-MM-DD". */
export function localIsoDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Faixa de reps: "8–12" ou "10". */
export function formatRepRange(min: number, max: number): string {
  return min === max ? String(min) : `${min}–${max}`;
}

export function formatRest(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s ? `${m}min${String(s).padStart(2, '0')}` : `${m} min`;
}

/** Converte um número digitado em pt-BR ("72,5") em number; vazio → null. */
export function parseDecimal(input: string): number | null {
  const t = input.trim().replace(/\s/g, '').replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
