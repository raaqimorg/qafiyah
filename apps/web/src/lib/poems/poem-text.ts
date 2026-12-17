export function formatPoemQuote(text: string, signature: string): string {
  return `${text.trim()}\n\n${signature}`;
}

export function formatPoemText(verses: readonly (readonly string[])[], poetName: string): string {
  const text = verses.map((parts) => parts.join('\n')).join('\n\n');
  return verses.length === 0 ? poetName : `${text}\n\n${poetName}`;
}
