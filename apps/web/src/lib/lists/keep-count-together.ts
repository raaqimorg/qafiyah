const TRAILING_COUNT = /\(([^()]*)\)$/;

export function keepCountTogether(heading: string): string {
  return heading.replace(TRAILING_COUNT, (count) => count.replaceAll(' ', '\u00A0'));
}
