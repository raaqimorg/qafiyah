import { Idiomorph } from 'idiomorph';

import { localeRoute } from '@/lib/i18n/locales';
import { feelingsUrl } from '@/lib/urls';

const LEAVE_DURATION_MILLISECONDS = 300;

const isFeelingNode = (node: Node): node is HTMLElement | SVGElement =>
  (node instanceof HTMLElement || node instanceof SVGElement) &&
  Object.hasOwn(node.dataset, 'feelingNode');

const isFeelingPath = (path: string): boolean =>
  path === feelingsUrl() || path.startsWith(`${feelingsUrl()}/`);

export const isFeelingNavigation = (from: URL, to: URL): boolean => {
  const fromRoute = localeRoute(from.pathname);
  const toRoute = localeRoute(to.pathname);
  return (
    fromRoute?.locale === toRoute?.locale &&
    isFeelingPath(fromRoute?.path ?? from.pathname) &&
    isFeelingPath(toRoute?.path ?? to.pathname)
  );
};

function fadeOutBeforeRemoving(node: Node): boolean {
  if (!isFeelingNode(node)) return true;
  node.removeAttribute('id');
  if (node instanceof HTMLElement) node.inert = true;
  node.style.setProperty('--leave-duration', `${LEAVE_DURATION_MILLISECONDS}ms`);
  node.dataset['leaving'] = '';
  setTimeout(() => {
    if (Object.hasOwn(node.dataset, 'leaving')) node.remove();
  }, LEAVE_DURATION_MILLISECONDS);
  return false;
}

function markEntering(node: Node): void {
  if (node instanceof HTMLElement || node instanceof SVGElement) node.dataset['entering'] = '';
}

function mainOf(page: ParentNode): Element {
  const main = page.querySelector('#main');
  if (main === null) throw new Error('a feelings page has no #main to morph');
  return main;
}

export function morphMain(current: ParentNode, next: ParentNode): void {
  const main = mainOf(current);
  const focus = { left: false };
  void Idiomorph.morph(main, mainOf(next), {
    callbacks: {
      beforeNodeRemoved: (node) => {
        if (node.contains(document.activeElement)) focus.left = true;
        return fadeOutBeforeRemoving(node);
      },
      afterNodeAdded: markEntering,
    },
  });
  if (focus.left && main instanceof HTMLElement) main.focus({ preventScroll: true });
}
