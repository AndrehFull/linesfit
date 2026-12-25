import type { Experience, MuscleGroup, Workout } from '@linesfit/contracts';

export const DAY_MS = 86_400_000;
export const DEFAULT_TIMEZONE = 'America/Sao_Paulo';

/** lowercases and strips accents/diacritics; collapses whitespace */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timezone: string): Intl.DateTimeFormat {
  const cached = formatterCache.get(timezone);
  if (cached) return cached;
  let fmt: Intl.DateTimeFormat;
  try {
    fmt = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
  } catch {
    fmt = new Intl.DateTimeFormat('en-CA', { timeZone: DEFAULT_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
  }
  formatterCache.set(timezone, fmt);
  return fmt;
}

/** local calendar date (YYYY-MM-DD) of an instant in the given IANA timezone */
export function localDate(date: Date | string, timezone: string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const parts = formatterFor(timezone).formatToParts(d);
  const get = (type: string): string => parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** days since epoch for a YYYY-MM-DD string (calendar arithmetic, timezone-free) */
export function dayNumber(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return Math.floor(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) / DAY_MS);
}

export function dateFromDayNumber(n: number): string {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

export function addDays(isoDate: string, days: number): string {
  return dateFromDayNumber(dayNumber(isoDate) + days);
}

/** ISO week key, e.g. 2026-W52, for a YYYY-MM-DD calendar date */
export function isoWeekKey(isoDate: string): string {
  const n = dayNumber(isoDate);
  const date = new Date(n * DAY_MS);
  const weekday = (date.getUTCDay() + 6) % 7; // Monday = 0
  const thursday = n - weekday + 3;
  const thursdayDate = new Date(thursday * DAY_MS);
  const year = thursdayDate.getUTCFullYear();
  const jan1 = Math.floor(Date.UTC(year, 0, 1) / DAY_MS);
  const week = Math.floor((thursday - jan1) / 7) + 1;
  return `${year}-W${String(week).padStart(2, '0')}`;
}

/** Monday (YYYY-MM-DD) of the ISO week containing the date */
export function weekStart(isoDate: string): string {
  const n = dayNumber(isoDate);
  const weekday = (new Date(n * DAY_MS).getUTCDay() + 6) % 7;
  return dateFromDayNumber(n - weekday);
}

export function round(value: number, decimals = 1): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/** pt-BR number formatting: 52.5 → "52,5" */
export function fmt(value: number, decimals = 1): string {
  const r = round(value, decimals);
  return Number.isInteger(r) ? String(r) : r.toFixed(decimals).replace(/0+$/, '').replace('.', ',');
}

export function signedPct(value: number, decimals = 1): string {
  const s = fmt(Math.abs(value), decimals);
  return `${value > 0 ? '+' : value < 0 ? '−' : ''}${s}%`;
}

export function workoutTime(w: Workout): number {
  return new Date(w.completedAt ?? w.startedAt).getTime();
}

export function completedWorkouts(workouts: Workout[]): Workout[] {
  return workouts.filter((w) => w.status === 'completed').sort((a, b) => workoutTime(a) - workoutTime(b));
}

/** weekly set targets per muscle by experience (spec: ~10 / ~14 / ~18 for major muscles) */
export const BASE_WEEKLY_SETS: Record<Experience, number> = { beginner: 10, intermediate: 14, advanced: 18 };

export const MUSCLE_VOLUME_FACTOR: Record<MuscleGroup, number> = {
  chest: 1, back: 1, shoulders: 0.9, biceps: 0.7, triceps: 0.7, forearms: 0.4,
  core: 0.6, glutes: 0.8, quads: 1, hamstrings: 0.8, calves: 0.6,
};

export function weeklyTargetSets(muscle: MuscleGroup, experience: Experience): number {
  return Math.round(BASE_WEEKLY_SETS[experience] * MUSCLE_VOLUME_FACTOR[muscle]);
}

export const MUSCLE_LABELS: Record<MuscleGroup, string> = {
  chest: 'peito', back: 'costas', shoulders: 'ombros', biceps: 'bíceps', triceps: 'tríceps', forearms: 'antebraços',
  core: 'core', glutes: 'glúteos', quads: 'quadríceps', hamstrings: 'posteriores de coxa', calves: 'panturrilhas',
};

export type JointRegion = 'shoulder' | 'elbow' | 'wrist' | 'lower_back' | 'knee' | 'hip' | 'ankle' | 'neck';

export const JOINT_LABELS: Record<JointRegion | 'other', string> = {
  shoulder: 'ombro', elbow: 'cotovelo', wrist: 'punho', lower_back: 'lombar', knee: 'joelho',
  hip: 'quadril', ankle: 'tornozelo', neck: 'pescoço', other: 'outro local',
};

const INJURY_PATTERNS: Array<[JointRegion, RegExp]> = [
  ['knee', /\b(joelho|joelhos|menisco|patela|ligamento cruzado|lca|condromalacia)\b/],
  ['shoulder', /\b(ombro|ombros|manguito|rotador|supraespinhal|bursite no ombro)\b/],
  ['lower_back', /\b(lombar|lombalgia|coluna|hernia|hernias|ciatico|ciatica|costas baixa|parte baixa das costas|protrusao)\b/],
  ['elbow', /\b(cotovelo|cotovelos|epicondilite|cotovelo de tenista)\b/],
  ['wrist', /\b(punho|punhos|pulso|pulsos|tunel do carpo)\b/],
  ['hip', /\b(quadril|quadris|virilha)\b/],
  ['ankle', /\b(tornozelo|tornozelos|tendao de aquiles|aquiles)\b/],
  ['neck', /\b(pescoco|cervical)\b/],
];

/** extracts joint regions mentioned in free text (injuries/pain reports) */
export function jointRegionsFromText(text: string): JointRegion[] {
  const t = normalizeText(text);
  if (!t) return [];
  // "nenhuma", "sem lesões" etc.
  if (/^(nenhuma?|nao|nada|sem (lesao|lesoes|dor|dores)|n\/a|-)\.?$/.test(t)) return [];
  return INJURY_PATTERNS.filter(([, re]) => re.test(t)).map(([region]) => region);
}
