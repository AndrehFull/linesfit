/**
 * Detecta texto corrompido pelo provedor do modelo: letras de outro alfabeto no meio do português
 * ("a評 ideia", "o" cirílico) ou símbolo de moeda colado na palavra ("mão€").
 * `source` é o que foi enviado ao modelo: letras que já estavam lá (ex.: nome próprio) são legítimas.
 */
export function looksGarbled(text: string, source = ''): boolean {
  if (/\uFFFD|\p{L}[€£¥]/u.test(text)) return true;
  for (const [ch] of text.matchAll(/\p{L}/gu)) {
    if (!/[\p{Script=Latin}\p{Script=Greek}\p{Script=Common}]/u.test(ch) && !source.includes(ch)) return true;
  }
  return false;
}
