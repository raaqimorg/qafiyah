'use client';

import { Check, ChevronDown } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { textLinkVariants } from '@/components/ui/text-link';
import { useMessages } from '@/lib/i18n/messages-context';
import { cn } from '@/lib/utils';

import type { SelectOption } from '@/lib/constants/taxonomy-data';
import type { CountKind } from '@/lib/i18n/messages/types';
import type React from 'react';

const ALL_OPTION_VALUE = '__all__';

export const optionId = (listboxId: string, index: number): string =>
  `${listboxId}-option-${index}`;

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
  const listboxRef = useRef<HTMLUListElement>(null);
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

  const toggleOpen = (e?: React.SyntheticEvent) => {
    e?.stopPropagation();
    if (!disabled) {
      setOpen(!isOpen);
    }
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
    if (isOpen) listboxRef.current?.scrollIntoView({ block: 'nearest' });
  }, [isOpen]);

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
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleOpen();
      }
      return;
    }
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setHighlightedIndex((prev) => (prev + 1) % displayedOptions.length);
        break;
      case 'ArrowUp':
        e.preventDefault();
        setHighlightedIndex(
          (prev) => (prev - 1 + displayedOptions.length) % displayedOptions.length
        );
        break;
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
            className={cn(
              textLinkVariants({ variant: 'quiet' }),
              'text-micro text-text-subtle underline underline-offset-4 hover:text-text'
            )}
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
            'flex h-control-lg w-full items-center justify-between rounded-md border border-border-strong px-3 py-2 text-caption text-text-muted focus-ring transition-colors hover:bg-surface-hover',
            disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
            { 'border-text': isOpen }
          )}
          onClick={toggleOpen}
          onKeyDown={handleKeyDown}
          tabIndex={disabled ? -1 : 0}
          aria-labelledby={labelId}
          aria-activedescendant={isOpen ? optionId(listboxId, highlightedIndex) : undefined}
        >
          <div className="flex w-full min-w-0 items-center justify-between">
            <span className={cn('truncate-ink', selectedValues.length === 0 && 'text-text-subtle')}>
              {getDisplayValue()}
            </span>
            <ChevronDown
              className={cn(
                'size-(--icon-sm) shrink-0 transition-transform duration-200',
                isOpen && 'rotate-180'
              )}
            />
          </div>
        </div>

        {isOpen && (
          <ul
            ref={listboxRef}
            id={listboxId}
            className={cn(
              'absolute z-50 w-full overflow-auto rounded-md border border-border bg-surface-raised p-2',
              'max-h-60 focus:outline-none'
            )}
            role="listbox"
            aria-multiselectable={multiple}
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              marginTop: '0.25rem',
              overflowY: 'auto',
            }}
          >
            {displayedOptions.map((option, index) => {
              const isSelected = isOptionSelected(option);
              return (
                <li
                  key={option.value}
                  id={optionId(listboxId, index)}
                  role="option"
                  aria-selected={isSelected}
                  className={cn(
                    'flex min-h-control-md cursor-pointer items-center rounded-md px-2 text-caption',
                    index === highlightedIndex && 'bg-surface-hover',
                    isSelected && 'text-text'
                  )}
                  onClick={() => toggleOption(option)}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setHighlightedIndex(index)}
                >
                  <div className="flex items-center gap-2">
                    <div
                      className={cn(
                        'flex size-(--icon-sm) shrink-0 items-center justify-center border bg-surface-raised',
                        multiple ? 'rounded-sm' : 'rounded-full',
                        isSelected ? 'border-text bg-text' : 'border-border-strong'
                      )}
                    >
                      {isSelected &&
                        (multiple ? (
                          <Check className="size-3 text-surface" />
                        ) : (
                          <div className="size-2 rounded-full bg-surface forced-colors:bg-[CanvasText] forced-colors:forced-color-adjust-none" />
                        ))}
                    </div>
                    <span>{option.label}</span>
                    {showCounts && option.poemsCount !== undefined && (
                      <Badge variant="outline" className="shrink-0 text-xxs text-text-subtle">
                        {messages.number(option.poemsCount)}
                      </Badge>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
