import type { Placement } from '@floating-ui/dom';

export const COLLISION_PADDING = 8;

type Side = 'top' | 'right' | 'bottom' | 'left';

const ARROW_SIDE: Record<
  Side,
  { readonly base: Side; readonly origin: string; readonly transform: string }
> = {
  top: { base: 'bottom', origin: '', transform: 'translateY(100%)' },
  right: {
    base: 'left',
    origin: '0 0',
    transform: 'translateY(50%) rotate(90deg) translateX(-50%)',
  },
  bottom: { base: 'top', origin: 'center 0', transform: 'rotate(180deg)' },
  left: {
    base: 'right',
    origin: '100% 0',
    transform: 'translateY(50%) rotate(-90deg) translateX(50%)',
  },
};

function sideOf(placement: Placement): Side {
  const [side] = placement.split('-');
  return side === 'right' || side === 'bottom' || side === 'left' ? side : 'top';
}

export type ArrowData = { readonly x?: number; readonly y?: number; readonly centerOffset: number };

export function arrowPlacement(
  placement: Placement,
  data: ArrowData | undefined
): Record<
  'left' | 'top' | 'right' | 'bottom' | 'transformOrigin' | 'transform' | 'visibility',
  string
> {
  const arrow = ARROW_SIDE[sideOf(placement)];
  return {
    left: data?.x === undefined ? '' : `${data.x}px`,
    top: data?.y === undefined ? '' : `${data.y}px`,
    right: '',
    bottom: '',
    transformOrigin: arrow.origin,
    transform: arrow.transform,
    visibility: data !== undefined && data.centerOffset !== 0 ? 'hidden' : '',
    [arrow.base]: '0',
  };
}
