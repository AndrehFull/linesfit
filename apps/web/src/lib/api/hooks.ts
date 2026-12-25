'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { getApi, type LinesFitApi } from './index';

/**
 * Cache mínimo estilo SWR: chave → { data, error, carregando }.
 * - `useApi(key, fetcher)` busca na montagem e reaproveita cache entre telas;
 * - `invalidate(...prefixos)` refaz as buscas das chaves que começam com o prefixo;
 * - `useMutation(fn, { invalidate })` executa e revalida.
 */
interface Entry<T = unknown> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  promise: Promise<void> | null;
  fetcher: ((api: LinesFitApi) => Promise<T>) | null;
  updatedAt: number;
}

const cache = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();
const EMPTY: Entry = { data: undefined, error: undefined, loading: false, promise: null, fetcher: null, updatedAt: 0 };

function emit(key: string) {
  listeners.get(key)?.forEach((l) => l());
}

function entry(key: string): Entry {
  let e = cache.get(key);
  if (!e) {
    e = { ...EMPTY };
    cache.set(key, e);
  }
  return e;
}

function revalidate(key: string): Promise<void> {
  const e = entry(key);
  if (!e.fetcher) return Promise.resolve();
  if (e.promise) return e.promise;
  const fetcher = e.fetcher;
  cache.set(key, { ...e, loading: true });
  emit(key);
  const p = fetcher(getApi()).then(
    (data) => { cache.set(key, { ...entry(key), data, error: undefined, loading: false, promise: null, updatedAt: Date.now() }); },
    (error: unknown) => { cache.set(key, { ...entry(key), error, loading: false, promise: null }); },
  ).finally(() => emit(key));
  cache.set(key, { ...entry(key), promise: p });
  return p;
}

/** Revalida todas as chaves que começam com algum dos prefixos (ou todas, sem argumentos). */
export function invalidate(...prefixes: string[]): Promise<void[]> {
  const keys = [...cache.keys()].filter((k) => !prefixes.length || prefixes.some((p) => k === p || k.startsWith(`${p}:`) || k.startsWith(p)));
  return Promise.all(keys.map((k) => {
    const e = entry(k);
    if (listeners.get(k)?.size) return revalidate(k);
    cache.set(k, { ...e, updatedAt: 0 });
    return Promise.resolve();
  }));
}

/**
 * O coach responde em segundo plano após check-in/treino/refeição:
 * revalida as chaves de novo depois de alguns instantes.
 */
export function revalidateSoon(prefixes: string[] = ['coach', 'today'], delays: number[] = [1500, 4500]): void {
  if (typeof window === 'undefined') return;
  for (const d of delays) window.setTimeout(() => { void invalidate(...prefixes); }, d);
}

/** Atualiza o cache localmente (otimista). */
export function mutateCache<T>(key: string, updater: (prev: T | undefined) => T | undefined): void {
  const e = entry(key);
  cache.set(key, { ...e, data: updater(e.data as T | undefined) });
  emit(key);
}

/** Limpa todo o cache (logout / troca de conta). */
export function clearCache(): void {
  const keys = [...cache.keys()];
  cache.clear();
  keys.forEach(emit);
}

const STALE_MS = 15_000;

export interface ApiState<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  reload: () => Promise<void>;
}

export function useApi<T>(key: string | null, fetcher: (api: LinesFitApi) => Promise<T>): ApiState<T> {
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const subscribe = useCallback((cb: () => void) => {
    if (!key) return () => {};
    let set = listeners.get(key);
    if (!set) listeners.set(key, (set = new Set()));
    set.add(cb);
    return () => { set.delete(cb); };
  }, [key]);
  const snapshot = useCallback(() => (key ? cache.get(key) ?? EMPTY : EMPTY), [key]);
  const e = useSyncExternalStore(subscribe, snapshot, () => EMPTY) as Entry<T>;

  useEffect(() => {
    if (!key) return;
    const cur = entry(key);
    cache.set(key, { ...cur, fetcher: (api) => fetcherRef.current(api) });
    if (!cur.promise && (cur.updatedAt === 0 || Date.now() - cur.updatedAt > STALE_MS || cur.error)) void revalidate(key);
  }, [key]);

  const reload = useCallback(() => (key ? revalidate(key) : Promise.resolve()), [key]);
  return { data: e.data, error: e.error, loading: (e.loading || (!!key && e.data === undefined && !e.error)), reload };
}

export interface MutationState<A extends unknown[], R> {
  run: (...args: A) => Promise<R>;
  pending: boolean;
  error: unknown;
  reset: () => void;
}

export function useMutation<A extends unknown[], R>(
  fn: (api: LinesFitApi, ...args: A) => Promise<R>,
  opts: { invalidate?: string[]; onSuccess?: (result: R) => void } = {},
): MutationState<A, R> {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(undefined);
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const fnRef = useRef(fn);
  fnRef.current = fn;

  const run = useCallback(async (...args: A) => {
    setPending(true);
    setError(undefined);
    try {
      const r = await fnRef.current(getApi(), ...args);
      optsRef.current.onSuccess?.(r);
      if (optsRef.current.invalidate) void invalidate(...optsRef.current.invalidate);
      return r;
    } catch (err) {
      setError(err);
      throw err;
    } finally {
      setPending(false);
    }
  }, []);
  return { run, pending, error, reset: () => setError(undefined) };
}
