/**
 * Mensagens de erro seguras para log. Erros de consulta do drizzle (DrizzleQueryError) trazem
 * `Failed query: <sql>\nparams: <valores>` — os parâmetros contêm conteúdo do usuário (notas, refeições,
 * mensagens do coach), que nunca deve ir para o log (doc 06). Aqui fica só a causa do Postgres.
 */
const PARAMS_RE = /\n?params:[\s\S]*$/;

export function safeErrorText(message: string): string {
  return message.replace(PARAMS_RE, ' [params omitidos]');
}

export function safeErrorMessage(error: unknown): string {
  if (!(error instanceof Error)) return 'erro desconhecido';
  const e = error as Error & { query?: unknown; params?: unknown; cause?: unknown };
  if (typeof e.query === 'string' || Array.isArray(e.params) || /^Failed query:/.test(e.message)) {
    const cause = e.cause as { code?: string; message?: string } | undefined;
    const code = cause?.code ? ` (${cause.code})` : '';
    return `falha de consulta ao banco${code}: ${cause?.message ?? 'sem detalhes'}`;
  }
  return safeErrorText(e.message);
}

/** Stack sem a primeira linha (que repete a mensagem, possivelmente com parâmetros). */
export function safeStack(error: unknown): string | undefined {
  if (!(error instanceof Error) || !error.stack) return undefined;
  const lines = error.stack.split('\n');
  const firstFrame = lines.findIndex((l) => /^\s+at /.test(l));
  return firstFrame >= 0 ? lines.slice(firstFrame).join('\n') : undefined;
}
