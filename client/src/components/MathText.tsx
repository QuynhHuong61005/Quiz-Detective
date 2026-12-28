import React, { useMemo } from 'react';
import katex from 'katex';

interface MathTextProps {
  text: string;
  className?: string;
}

/**
 * Safely renders mixed Vietnamese text and KaTeX math expressions ($...$ and $$...$$).
 */
export function MathText({ text, className = '' }: MathTextProps) {
  const html = useMemo(() => {
    const raw = String(text ?? '');
    if (!raw.includes('$')) return null;

    const escapeHtml = (s: string) =>
      s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    // Replace $$...$$ first, then $...$
    let out = '';
    const regex = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
    let lastIndex = 0;
    let m: RegExpExecArray | null;

    while ((m = regex.exec(raw)) !== null) {
      out += escapeHtml(raw.slice(lastIndex, m.index));
      const isDisplay = m[1] !== undefined;
      const expr = isDisplay ? m[1] : m[2];
      try {
        out += katex.renderToString(expr, {
          displayMode: isDisplay,
          throwOnError: false,
          strict: false,
        });
      } catch {
        out += `<span class="text-stamp underline">${escapeHtml(m[0])}</span>`;
      }
      lastIndex = regex.lastIndex;
    }
    out += escapeHtml(raw.slice(lastIndex));
    return out;
  }, [text]);

  if (html === null) {
    return <span className={className}>{text}</span>;
  }
  return <span className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}
