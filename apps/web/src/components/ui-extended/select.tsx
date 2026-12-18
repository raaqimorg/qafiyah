import { Check, ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Icon } from '@/components/ui/icon';
import { inputVariants } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { textLinkVariants } from '@/components/ui/text-link';
import { cn } from '@/lib/class-names';
import { useMessages } from '@/lib/i18n/messages-context';

import type { CountNoun } from '@/lib/i18n/messages/types';
import type { SelectOption } from '@/lib/search/filter-options';
import type React from 'react';

export const ALL_OPTION_VALUE = '__all__';

export function toggleOption(chosen: readonly string[], option: string): string[] {
  if (option === ALL_OPTION_VALUE) return [];
  return chosen.includes(option) ? chosen.filter((value) => value !== option) : [...chosen, option];
}

type OptionContentProps = {
  readonly label: string;
  readonly isChosen: boolean;
  readonly showCounts: boolean;
  readonly poemCount: number | undefined;
  readonly detail?: string | undefined;
};

export function SelectOptionContent({
  label,
  isChosen,
  showCounts,
  poemCount,
  detail,
}: OptionContentProps) {
  const messages = useMessages();
  return (
    <div className="flex min-w-0 flex-1 items-center gap-x-2">
      <div
        aria-hidden="true"
        className={cn(
          'flex size-(--icon-sm) shrink-0 items-center justify-center rounded-sm border bg-surface-raised',
          isChosen ? 'border-text bg-text' : 'border-border-strong'
        )}
      >
        {isChosen && <Icon icon={Check} size="xs" className="text-surface" />}
      </div>
      <span className="min-w-0 flex-1 wrap-anywhere">{label}</span>
      {showCounts && poemCount !== undefined && (
        <span className="shrink-0">
          <Badge>{messages.number(poemCount)}</Badge>
        </span>
      )}
      {detail !== undefined && (
        <span className="shrink-0">
          <Badge>{detail}</Badge>
        </span>
      )}
    </div>
  );
}

type ShellProps = {
  readonly label: string;
  readonly shownValue: string;
  readonly isEmpty: boolean;
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  readonly onClear: () => void;
  readonly onEscape?: (() => void) | undefined;
  readonly className?: string | undefined;
  readonly children: React.ReactNode;
};

export function SelectShell({
  label,
  shownValue,
  isEmpty,
  isOpen,
  onOpenChange,
  onClear,
  onEscape,
  className,
  children,
}: ShellProps) {
  const messages = useMessages();
  const labelId = useId();
  const valueId = useId();
  return (
    <div className={cn('flex w-full min-w-0 flex-col gap-2', className)}>
      <div className="flex w-full flex-wrap items-center justify-between gap-x-2">
        <p id={labelId} className="block min-w-0 text-caption wrap-anywhere text-text-muted">
          {label}
        </p>
        {!isEmpty && (
          <button
            type="button"
            onClick={onClear}
            className={cn(textLinkVariants({ variant: 'subtle' }), 'text-micro')}
            aria-label={`${messages.layout.clear} ${label}`}
          >
            {messages.layout.clear}
          </button>
        )}
      </div>
      <Popover open={isOpen} onOpenChange={onOpenChange}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-labelledby={`${labelId} ${valueId}`}
            onKeyDown={(event) => {
              if (!isOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
                event.preventDefault();
                onOpenChange(true);
              }
            }}
            className={cn(
              inputVariants({ variant: 'box', size: 'lg' }),
              'cursor-pointer items-center justify-between gap-2 py-2 text-text-muted hover:bg-surface-hover active:bg-surface-pressed',
              isOpen && 'border-text'
            )}
          >
            <span
              id={valueId}
              className={cn('truncate-ink min-w-0', isEmpty && 'text-text-subtle')}
            >
              {shownValue}
            </span>
            <Icon
              icon={ChevronDown}
              size="sm"
              className={cn(
                'shrink-0 motion-safe:transition-transform motion-safe:duration-fast',
                isOpen && 'rotate-180'
              )}
            />
          </button>
        </PopoverTrigger>
        <PopoverContent
          aria-label={label}
          className="flex w-(--radix-popover-trigger-width) min-w-48 flex-col overflow-hidden p-0"
          onEscapeKeyDown={() => onEscape?.()}
          onOpenAutoFocus={(event) => {
            if (window.matchMedia('(pointer: coarse)').matches) {
              event.preventDefault();
              if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus();
            }
          }}
        >
          {children}
        </PopoverContent>
      </Popover>
    </div>
  );
}

export function closeOnTab(close: () => void) {
  return (event: React.KeyboardEvent) => {
    if (event.key === 'Tab') {
      event.preventDefault();
      close();
    }
  };
}

type Props = {
  readonly label: string;
  readonly options: readonly SelectOption[];
  readonly value: readonly string[];
  readonly onChange: (value: string[]) => void;
  readonly placeholder: string;
  readonly placeholderNoun?: CountNoun;
  readonly className?: string;
  readonly allOptionLabel?: string;
  readonly showCounts?: boolean;
  readonly onOpenChange?: ((isOpen: boolean) => void) | undefined;
  readonly onEscape?: (() => void) | undefined;
};

export function Select({
  label,
  options,
  value,
  onChange,
  placeholder,
  placeholderNoun,
  className,
  allOptionLabel,
  showCounts = false,
  onOpenChange,
  onEscape,
}: Props) {
  const messages = useMessages();
  const [isOpen, setIsOpen] = useState(false);

  const shownOptions =
    allOptionLabel === undefined
      ? options
      : [{ value: ALL_OPTION_VALUE, label: allOptionLabel }, ...options];

  const isOptionChosen = (option: SelectOption): boolean =>
    option.value === ALL_OPTION_VALUE ? value.length === 0 : value.includes(option.value);

  const setOpen = (next: boolean) => {
    setIsOpen(next);
    onOpenChange?.(next);
  };

  const shownValue = (): string => {
    if (value.length === 0) return placeholder;
    if (value.length === 1) return options.find((o) => o.value === value[0])?.label ?? placeholder;
    return placeholderNoun ? messages.count(placeholderNoun, value.length) : String(value.length);
  };

  return (
    <SelectShell
      label={label}
      shownValue={shownValue()}
      isEmpty={value.length === 0}
      isOpen={isOpen}
      onOpenChange={setOpen}
      onClear={() => onChange([])}
      onEscape={onEscape}
      className={className}
    >
      <Command className="min-h-0" onKeyDown={closeOnTab(() => setOpen(false))}>
        <CommandInput
          placeholder={messages.layout.searchIn(label)}
          aria-label={messages.layout.searchIn(label)}
        />
        <CommandList label={label} className="min-h-0">
          <CommandEmpty>{messages.layout.noMatches}</CommandEmpty>
          {shownOptions.map((option) => {
            const isChosen = isOptionChosen(option);
            return (
              <CommandItem
                key={option.value}
                value={option.value}
                keywords={[option.label]}
                aria-checked={isChosen}
                onSelect={() => onChange(toggleOption(value, option.value))}
              >
                <SelectOptionContent
                  label={option.label}
                  isChosen={isChosen}
                  showCounts={showCounts}
                  poemCount={option.poemCount}
                />
              </CommandItem>
            );
          })}
        </CommandList>
      </Command>
    </SelectShell>
  );
}
