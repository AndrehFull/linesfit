/** Séries temporais: EMA e normalização (usadas em gráficos e no holograma). */

export function ema(values: number[], alpha = 0.25): number[] {
  const out: number[] = [];
  values.forEach((v, i) => out.push(i === 0 ? v : alpha * v + (1 - alpha) * (out[i - 1] as number)));
  return out;
}

export function extent(values: number[]): [number, number] {
  if (!values.length) return [0, 1];
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of values) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (lo === hi) return [lo - 1, hi + 1];
  return [lo, hi];
}

/** Normaliza para 0–1 dado um intervalo. */
export function normalize(v: number, [lo, hi]: [number, number]): number {
  return hi === lo ? 0.5 : (v - lo) / (hi - lo);
}

export function dayNumber(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return Math.round(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) / 86_400_000);
}
