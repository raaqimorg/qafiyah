import type { ReactNode } from 'react';

const ARABIC_RUN = /([؀-ۿݐ-ݿ]+(?:\s+[؀-ۿݐ-ݿ]+)*)/;
const LATIN_LETTER = /[A-Za-z]/;

export function ArabicRuns({ text }: { readonly text: string }): ReactNode {
  if (!LATIN_LETTER.test(text)) return text;
  const nodes: ReactNode[] = [];
  let offset = 0;
  text.split(ARABIC_RUN).forEach((part, index) => {
    if (part === '') return;
    nodes.push(
      index % 2 === 1 ? (
        <span key={offset} lang="ar">
          {part}
        </span>
      ) : (
        part
      )
    );
    offset += part.length;
  });
  return nodes;
}
