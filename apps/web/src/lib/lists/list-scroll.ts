const LOWER_PART = 0.85;

export function needsScroll(list: HTMLElement, viewportHeight: number): boolean {
  const { top } = list.getBoundingClientRect();
  return top < 0 || top > viewportHeight * LOWER_PART;
}

export function scrollToList(list: HTMLElement): void {
  list.scrollIntoView({ block: 'start' });
  list.focus({ preventScroll: true });
}
