import React from 'react';

interface HighlightTextProps {
  text: string;
  query: string;
  isPhone?: boolean;
  isNumericCode?: boolean;
  highlightClassName?: string;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const HIGHLIGHT_SPAN_CLASS =
  'bg-yellow-300 text-slate-950 font-black rounded-[4px] px-0.5 ring-1 ring-amber-600/80 shadow-[0_1px_0_rgba(180,83,9,0.45)] box-decoration-clone';

function mergeRanges(ranges: Array<[number, number]>): Array<[number, number]> {
  if (ranges.length === 0) return [];
  const sorted = [...ranges].sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged: Array<[number, number]> = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const [start, end] = sorted[i];
    const last = merged[merged.length - 1];
    if (start <= last[1]) {
      last[1] = Math.max(last[1], end);
    } else {
      merged.push([start, end]);
    }
  }
  return merged;
}

export const HighlightText: React.FC<HighlightTextProps> = ({
  text,
  query,
  isPhone = false,
  isNumericCode = false,
  highlightClassName = HIGHLIGHT_SPAN_CLASS,
}) => {
  const trimmed = query.trim();
  if (!trimmed || !text) {
    return <>{text}</>;
  }

  // 1. Collect matched index ranges via direct phrase or individual tokens
  const ranges: Array<[number, number]> = [];
  const directRegex = new RegExp(escapeRegExp(trimmed), 'gi');
  let match: RegExpExecArray | null;
  while ((match = directRegex.exec(text)) !== null) {
    if (match[0].length === 0) {
      directRegex.lastIndex += 1;
      continue;
    }
    ranges.push([match.index, match.index + match[0].length]);
  }

  // 2. If direct phrase didn't match, try multi-token matching (e.g. "Sri Rao")
  if (ranges.length === 0) {
    const tokens = Array.from(
      new Set(
        trimmed
          .split(/\s+/)
          .map((t) => t.trim())
          .filter(Boolean)
      )
    ).sort((a, b) => b.length - a.length);

    if (tokens.length > 0) {
      const tokenRegex = new RegExp(tokens.map(escapeRegExp).join('|'), 'gi');
      while ((match = tokenRegex.exec(text)) !== null) {
        if (match[0].length === 0) {
          tokenRegex.lastIndex += 1;
          continue;
        }
        ranges.push([match.index, match.index + match[0].length]);
      }
    }
  }

  if (ranges.length > 0) {
    const merged = mergeRanges(ranges);
    const nodes: React.ReactNode[] = [];
    let cursor = 0;

    merged.forEach(([start, end], idx) => {
      if (start > cursor) {
        nodes.push(
          <React.Fragment key={`t-${idx}-${cursor}`}>
            {text.slice(cursor, start)}
          </React.Fragment>
        );
      }
      nodes.push(
        <span key={`m-${idx}-${start}`} className={highlightClassName}>
          {text.slice(start, end)}
        </span>
      );
      cursor = end;
    });

    if (cursor < text.length) {
      nodes.push(
        <React.Fragment key={`t-end-${cursor}`}>{text.slice(cursor)}</React.Fragment>
      );
    }

    return <>{nodes}</>;
  }

  // 3. Fallback stripped alphanumeric / digits match for Account Numbers & Phone Numbers
  if (isPhone || isNumericCode) {
    const pattern = isPhone ? /\d/ : /[a-zA-Z0-9]/;
    const cleanQuery = trimmed
      .toLowerCase()
      .split('')
      .filter((ch) => pattern.test(ch))
      .join('');

    if (cleanQuery.length > 0) {
      const charPositions: number[] = [];
      let cleanText = '';
      for (let i = 0; i < text.length; i++) {
        if (pattern.test(text[i])) {
          charPositions.push(i);
          cleanText += text[i].toLowerCase();
        }
      }

      const matchIdx = cleanText.indexOf(cleanQuery);
      if (matchIdx !== -1) {
        const startCharIdx = charPositions[matchIdx];
        const endCharIdx = charPositions[matchIdx + cleanQuery.length - 1] + 1;
        return (
          <>
            {text.slice(0, startCharIdx)}
            <span className={highlightClassName}>{text.slice(startCharIdx, endCharIdx)}</span>
            {text.slice(endCharIdx)}
          </>
        );
      }
    }
  }

  return <>{text}</>;
};
