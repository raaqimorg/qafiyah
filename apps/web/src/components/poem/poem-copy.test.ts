import { describe, expect, it } from 'vitest';

import { getPoemSelectionRange, shareButtonTop } from './poem-copy';

const inside = {};
const outside = {};
const container = { contains: (node: unknown) => node === inside } as unknown as HTMLElement;

function selection({
  collapsed = false,
  ranges = 1,
  start = inside,
  end = inside,
}: {
  readonly collapsed?: boolean;
  readonly ranges?: number;
  readonly start?: object;
  readonly end?: object;
}): Selection {
  const range = { startContainer: start, endContainer: end };
  return {
    isCollapsed: collapsed,
    rangeCount: ranges,
    getRangeAt: () => range,
  } as unknown as Selection;
}

describe('getPoemSelectionRange', () => {
  it('gives the range of a selection inside the poem', () => {
    const inPoem = selection({});
    expect(getPoemSelectionRange(inPoem, container)).toBe(inPoem.getRangeAt(0));
  });

  it('gives nothing when there is no selection', () => {
    expect(getPoemSelectionRange(null, container)).toBeNull();
  });

  it('gives nothing for a collapsed selection', () => {
    expect(getPoemSelectionRange(selection({ collapsed: true }), container)).toBeNull();
  });

  it('gives nothing for a selection of more than one range', () => {
    expect(getPoemSelectionRange(selection({ ranges: 2 }), container)).toBeNull();
  });

  it('gives nothing when the selection starts outside the poem', () => {
    expect(getPoemSelectionRange(selection({ start: outside }), container)).toBeNull();
  });

  it('gives nothing when the selection ends outside the poem', () => {
    expect(getPoemSelectionRange(selection({ end: outside }), container)).toBeNull();
  });
});

describe('shareButtonTop', () => {
  it('places the button under the selection when it fits in the viewport', () => {
    expect(shareButtonTop({ top: 300, bottom: 400 }, 852)).toBe(400);
  });

  it('flips the button above the selection when it would fall below the viewport', () => {
    expect(shareButtonTop({ top: 300, bottom: 540 }, 568)).toBe(240);
  });

  it('pins the button to the viewport bottom when the selection fills the screen', () => {
    expect(shareButtonTop({ top: 20, bottom: 560 }, 568)).toBe(508);
  });
});
