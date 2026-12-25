import { Fragment, type ReactNode } from 'react';

/**
 * Markdown leve e seguro: parágrafos, listas (- / 1.), títulos (#), **negrito**, *itálico*, `código`.
 * Gera apenas nós React (texto é sempre escapado; nada de HTML bruto).
 */

type Block =
  | { kind: 'p'; lines: string[] }
  | { kind: 'ul'; items: string[] }
  | { kind: 'ol'; items: string[] }
  | { kind: 'h'; text: string };

export function parseBlocks(src: string): Block[] {
  const blocks: Block[] = [];
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  for (const raw of lines) {
    const line = raw.trimEnd();
    const last = blocks[blocks.length - 1];
    if (!line.trim()) {
      blocks.push({ kind: 'p', lines: [] });
      continue;
    }
    const ul = /^\s*[-*•]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    const h = /^\s*#{1,6}\s+(.*)$/.exec(line);
    if (ul) {
      if (last?.kind === 'ul') last.items.push(ul[1] ?? '');
      else blocks.push({ kind: 'ul', items: [ul[1] ?? ''] });
    } else if (ol) {
      if (last?.kind === 'ol') last.items.push(ol[1] ?? '');
      else blocks.push({ kind: 'ol', items: [ol[1] ?? ''] });
    } else if (h) {
      blocks.push({ kind: 'h', text: h[1] ?? '' });
    } else if (last?.kind === 'p') {
      last.lines.push(line);
    } else {
      blocks.push({ kind: 'p', lines: [line] });
    }
  }
  return blocks.filter((b) => b.kind !== 'p' || b.lines.length > 0);
}

const INLINE = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g;

export function renderInline(text: string, keyPrefix = 'i'): ReactNode[] {
  const out: ReactNode[] = [];
  let lastIndex = 0;
  let i = 0;
  for (const m of text.matchAll(INLINE)) {
    const idx = m.index ?? 0;
    if (idx > lastIndex) out.push(text.slice(lastIndex, idx));
    const tok = m[0];
    const key = `${keyPrefix}-${i++}`;
    if (tok.startsWith('**') || tok.startsWith('__')) out.push(<strong key={key}>{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith('`')) out.push(<code key={key}>{tok.slice(1, -1)}</code>);
    else out.push(<em key={key}>{tok.slice(1, -1)}</em>);
    lastIndex = idx + tok.length;
  }
  if (lastIndex < text.length) out.push(text.slice(lastIndex));
  return out;
}

export function Markdown({ source, className }: { source: string; className?: string }) {
  const blocks = parseBlocks(source);
  return (
    <div className={className ? `md ${className}` : 'md'}>
      {blocks.map((b, bi) => {
        if (b.kind === 'ul') return <ul key={bi}>{b.items.map((it, ii) => <li key={ii}>{renderInline(it, `${bi}-${ii}`)}</li>)}</ul>;
        if (b.kind === 'ol') return <ol key={bi}>{b.items.map((it, ii) => <li key={ii}>{renderInline(it, `${bi}-${ii}`)}</li>)}</ol>;
        if (b.kind === 'h') return <p key={bi} className="md-h">{renderInline(b.text, `${bi}`)}</p>;
        return (
          <p key={bi}>
            {b.lines.map((l, li) => (
              <Fragment key={li}>
                {li > 0 ? <br /> : null}
                {renderInline(l, `${bi}-${li}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}

/** Texto puro (sem marcações), para prévias. */
export function stripMarkdown(src: string): string {
  return src.replace(/\*\*|__|`/g, '').replace(/^\s*[-*•]\s+/gm, '• ').replace(/^\s*#+\s+/gm, '').replace(/\n{2,}/g, ' ').replace(/\n/g, ' ').trim();
}
