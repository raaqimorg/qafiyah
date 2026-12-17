const LOWER_VIEWPORT_FRACTION = 0.85;

export function isListOutOfView(list: HTMLElement, viewportHeight: number): boolean {
  const { top } = list.getBoundingClientRect();
  return top < 0 || top > viewportHeight * LOWER_VIEWPORT_FRACTION;
}

export function scrollToList(list: HTMLElement): void {
  list.scrollIntoView({ block: 'start' });
  list.focus({ preventScroll: true });
}
