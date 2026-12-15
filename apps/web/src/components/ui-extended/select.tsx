'use client';

import { Check, ChevronDown } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { cardVariants } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { inputVariants } from '@/components/ui/input';
import { textLinkVariants } from '@/components/ui/text-link';
import { useMessages } from '@/lib/i18n/messages-context';
import { cn } from '@/lib/utils';

import type { SelectOption } from '@/lib/constants/taxonomy-data';
import type { CountKind } from '@/lib/i18n/messages/types';
import type React from 'react';

const ALL_OPTION_VALUE = '__all__';

export const optionId = (listboxId: string, index: number): string =>
  `${listboxId}-option-${index}`;

export const activeOptionId = (
  listboxId: string,
  index: number,
  count: number
): string | undefined => (index >= 0 && index < count ? optionId(listboxId, index) : undefined);

export const firstSelectedIndex = (selected: readonly boolean[]): number =>
  Math.max(0, selected.indexOf(true));

export const nextOptionIndex = (
  key: string,
  current: number,
  count: number
): number | undefined => {
  if (count === 0) return undefined;
  switch (key) {
    case 'ArrowDown':
      return (current + 1) % count;
    case 'ArrowUp':
      return (current - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return undefined;
  }
};

type ListboxProps = {
  readonly id: string;
  readonly labelledBy: string;
  readonly multiple: boolean;
  readonly showCounts: boolean;
  readonly highlightedIndex: number;
  readonly options: readonly SelectOption[];
  readonly isSelected: (option: SelectOption) => boolean;
  readonly onToggle: (option: SelectOption) => void;
  readonly onHighlight: (index: number) => void;
};

export function SelectListbox({
  id,
  labelledBy,
  multiple,
  showCounts,
  highlightedIndex,
  options,
  isSelected: isOptionSelected,
  onToggle,
  onHighlight,
}: ListboxProps) {
  const messages = useMessages();
  return (
    <ul
      id={id}
      className={cn(
        cardVariants({ variant: 'popover' }),
        'absolute inset-x-0 z-50 mt-1 max-h-60 overflow-y-auto p-2 focus:outline-none'
      )}
      role="listbox"
      aria-labelledby={labelledBy}
      aria-multiselectable={multiple}
    >
      {options.map((option, index) => {
        const isSelected = isOptionSelected(option);
        return (
          <li
            key={option.value}
            id={optionId(id, index)}
            role="option"
            aria-selected={isSelected}
            className={cn(
              'flex min-h-control-md cursor-pointer items-center rounded-md px-2 text-caption active:bg-surface-pressed',
              index === highlightedIndex && 'bg-surface-hover',
              isSelected && 'text-text'
            )}
            onClick={() => onToggle(option)}
            onMouseDown={(e) => e.preventDefault()}
            onMouseEnter={() => onHighlight(index)}
          >
            <div className="flex items-center gap-2">
              <div
                aria-hidden="true"
                className={cn(
                  'flex size-(--icon-sm) shrink-0 items-center justify-center border bg-surface-raised',
                  multiple ? 'rounded-sm' : 'rounded-full',
                  isSelected ? 'border-text bg-text' : 'border-border-strong'
                )}
              >
                {isSelected &&
                  (multiple ? (
                    <Icon icon={Check} size="xs" className="text-surface" />
                  ) : (
                    <div className="size-2 rounded-full bg-surface forced-colors:bg-system-text forced-colors:forced-color-adjust-none" />
                  ))}
              </div>
              <span>{option.label}</span>
              {showCounts && option.poemsCount !== undefined && (
                <Badge>{messages.number(option.poemsCount)}</Badge>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

type Props = {
  readonly label: string;
  readonly options: readonly SelectOption[];
  readonly value: string | readonly string[];
  readonly onChange: (value: string | string[]) => void;
  readonly placeholder: string;
  readonly placeholderCount?: CountKind;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly multiple?: boolean;
  readonly sortOptions?: boolean;
  readonly clearValue?: string;
  readonly allOptionLabel?: string;
  readonly showCounts?: boolean;
  readonly onOpenChange?: ((isOpen: boolean) => void) | undefined;
  readonly onEscape?: () => void;
};

export function Select({
  label,
  options,
  value,
  onChange,
  placeholder,
  placeholderCount,
  disabled = false,
  className,
  multiple = false,
  sortOptions = true,
  clearValue,
  allOptionLabel,
  showCounts = false,
  onOpenChange,
  onEscape,
}: Props) {
  const messages = useMessages();
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const comboboxRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const labelId = useId();
  const selectedValues = useMemo(() => (typeof value === 'string' ? [value] : value), [value]);

  const visibleOptions = useMemo(
    () =>
      sortOptions
        ? [...options].sort((a, b) => a.label.localeCompare(b.label, 'ar'))
        : [...options],
    [options, sortOptions]
  );

  const displayedOptions = useMemo(
    () =>
      multiple && allOptionLabel !== undefined
        ? [{ value: ALL_OPTION_VALUE, label: allOptionLabel }, ...visibleOptions]
        : visibleOptions,
    [visibleOptions, multiple, allOptionLabel]
  );

  const isAllSelected = useMemo(() => selectedValues.length === 0, [selectedValues.length]);

  const isOptionSelected = useCallback(
    (option: SelectOption) =>
      option.value === ALL_OPTION_VALUE ? isAllSelected : selectedValues.includes(option.value),
    [isAllSelected, selectedValues]
  );

  const setOpen = useCallback(
    (next: boolean) => {
      setIsOpen(next);
      onOpenChange?.(next);
    },
    [onOpenChange]
  );

  const openList = () => {
    setHighlightedIndex(
      firstSelectedIndex(displayedOptions.map((option) => isOptionSelected(option)))
    );
    setOpen(true);
  };

  const toggleOpen = (e?: React.SyntheticEvent) => {
    e?.stopPropagation();
    if (disabled) return;
    if (isOpen) setOpen(false);
    else openList();
  };

  const toggleOption = useCallback(
    (option: SelectOption) => {
      if (multiple) {
        if (option.value === ALL_OPTION_VALUE) {
          onChange([]);
        } else if (selectedValues.includes(option.value)) {
          onChange(selectedValues.filter((v) => v !== option.value));
        } else {
          onChange([...selectedValues, option.value]);
        }
      } else {
        onChange(option.value);
        setOpen(false);
      }
    },
    [multiple, onChange, selectedValues, setOpen]
  );

  const canClear = multiple ? selectedValues.length > 0 : value !== (clearValue ?? '');

  const clearSelection = (e?: React.SyntheticEvent) => {
    e?.stopPropagation();
    onChange(multiple ? [] : (clearValue ?? ''));
    comboboxRef.current?.focus();
  };

  const getDisplayValue = () => {
    if (selectedValues.length === 0) return placeholder;
    if (selectedValues.length === 1) {
      const option = options.find((o) => o.value === selectedValues[0]);
      return option?.label ?? placeholder;
    }
    return placeholderCount
      ? messages.count(placeholderCount, selectedValues.length)
      : String(selectedValues.length);
  };

  useEffect(() => {
    if (!isOpen) return;
    const id = activeOptionId(listboxId, highlightedIndex, displayedOptions.length);
    if (id !== undefined)
      document.querySelector(`#${CSS.escape(id)}`)?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, listboxId, highlightedIndex, displayedOptions.length]);

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !(e.target instanceof Node && containerRef.current.contains(e.target))
      ) {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, setOpen]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (!isOpen) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        toggleOpen();
      }
      return;
    }
    const next = nextOptionIndex(e.key, highlightedIndex, displayedOptions.length);
    if (next !== undefined) {
      e.preventDefault();
      setHighlightedIndex(next);
      return;
    }
    switch (e.key) {
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (displayedOptions[highlightedIndex] !== undefined)
          toggleOption(displayedOptions[highlightedIndex]);
        break;
      case 'Escape':
        e.preventDefault();
        onEscape?.();
        setOpen(false);
        break;
      case 'Tab':
        setOpen(false);
        break;
    }
  };

  return (
    <div ref={containerRef} className={cn('flex w-full min-w-0 flex-col gap-2', className)}>
      <div className="flex w-full items-center justify-between gap-2">
        <p id={labelId} className="block text-caption text-text-muted">
          {label}
        </p>
        {canClear && (
          <button
            type="button"
            onClick={clearSelection}
            className={cn(textLinkVariants({ variant: 'subtle' }), 'text-micro')}
            aria-label={`${messages.chrome.clear} ${label}`}
          >
            {messages.chrome.clear}
          </button>
        )}
      </div>
      <div className="relative w-full min-w-0">
        <div
          ref={comboboxRef}
          role="combobox"
          aria-expanded={isOpen}
          aria-haspopup="listbox"
          aria-controls={listboxId}
          className={cn(
            inputVariants({ variant: 'box', size: 'lg' }),
            'items-center justify-between py-2 text-text-muted hover:bg-surface-hover active:bg-surface-pressed',
            disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
            { 'border-text': isOpen }
          )}
          onClick={toggleOpen}
          onKeyDown={handleKeyDown}
          tabIndex={disabled ? -1 : 0}
          aria-labelledby={labelId}
          aria-activedescendant={
            isOpen
              ? activeOptionId(listboxId, highlightedIndex, displayedOptions.length)
              : undefined
          }
        >
          <div className="flex w-full min-w-0 items-center justify-between">
            <span className={cn('truncate-ink', selectedValues.length === 0 && 'text-text-subtle')}>
              {getDisplayValue()}
            </span>
            <Icon
              icon={ChevronDown}
              size="sm"
              className={cn(
                'shrink-0 motion-safe:transition-transform motion-safe:duration-fast',
                isOpen && 'rotate-180'
              )}
            />
          </div>
        </div>

        {isOpen && (
          <SelectListbox
            id={listboxId}
            labelledBy={labelId}
            multiple={multiple}
            showCounts={showCounts}
            highlightedIndex={highlightedIndex}
            options={displayedOptions}
            isSelected={isOptionSelected}
            onToggle={toggleOption}
            onHighlight={setHighlightedIndex}
          />
        )}
      </div>
    </div>
  );
}
