'use client';

import { Search, X } from 'lucide-react';
import {
  type ChangeEventHandler,
  type KeyboardEventHandler,
  type MouseEventHandler,
  useRef,
} from 'react';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { searchTextDir } from '@/lib/i18n/locales';
import { useMessages } from '@/lib/i18n/messages-context';
import { cn } from '@/lib/utils';
import { MAX_QUERY_LENGTH } from '@qafiyah/config';

type Props = {
  readonly inputValue: string;
  readonly validationError: string | null;
  readonly searchLabel: string;
  readonly clearLabel: string;
  readonly onKeyDown: KeyboardEventHandler<HTMLInputElement>;
  readonly onInputChange: ChangeEventHandler<HTMLInputElement>;
  readonly onInputBlur: () => void;
  readonly onClearInput: () => void;
  readonly onSearch: () => void;
  readonly hasQueryToShow: boolean;
  readonly placeholder: string;
};

const preventInputBlur: MouseEventHandler = (event) => {
  event.preventDefault();
};

export function SearchInput({
  inputValue,
  validationError,
  searchLabel,
  clearLabel,
  onKeyDown,
  onInputChange,
  onInputBlur,
  onClearInput,
  onSearch,
  placeholder,
  hasQueryToShow,
}: Props) {
  const messages = useMessages();
  const wasFocusedRef = useRef(false);

  const handleInputMouseDown: MouseEventHandler<HTMLInputElement> = (event) => {
    wasFocusedRef.current = event.currentTarget === document.activeElement;
  };

  const handleInputClick: MouseEventHandler<HTMLInputElement> = (event) => {
    if (wasFocusedRef.current) return;
    const el = event.currentTarget;
    if (el.value.length > 0 && el.selectionStart === 0 && el.selectionEnd === 0) {
      const end = el.value.length;
      el.setSelectionRange(end, end);
    }
  };

  return (
    <div tabIndex={-1} className="w-full">
      <div tabIndex={-1} className={cn('mb-2 flex h-4 items-center justify-between')}>
        {validationError !== null && (
          <p
            role="alert"
            tabIndex={-1}
            className={cn('text-start text-xxs text-danger md:text-caption')}
          >
            {validationError}
          </p>
        )}
      </div>
      <div tabIndex={-1} className="relative">
        <Input
          tabIndex={0}
          placeholder={placeholder}
          maxLength={MAX_QUERY_LENGTH}
          value={inputValue}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          autoSave="off"
          spellCheck={false}
          onChange={onInputChange}
          onKeyDown={onKeyDown}
          onBlur={onInputBlur}
          onMouseDown={handleInputMouseDown}
          onClick={handleInputClick}
          enterKeyHint="search"
          label={searchLabel}
          labelHidden
          variant="underline"
          className={cn('px-14 text-start', {
            'border-danger focus-visible:border-danger': validationError,
          })}
          dir={searchTextDir(messages.locale)}
        />
        <Button
          size="icon"
          variant="subtle"
          onClick={onSearch}
          aria-label={searchLabel}
          className="absolute inset-s-2 top-1/2 -translate-y-1/2"
        >
          <Icon icon={Search} />
        </Button>
        {hasQueryToShow && (
          <div
            tabIndex={-1}
            className="absolute inset-e-2 top-1/2 flex -translate-y-1/2 items-center"
          >
            <Button
              size="icon"
              variant="subtle"
              tabIndex={0}
              onMouseDown={preventInputBlur}
              onClick={onClearInput}
              aria-label={clearLabel}
            >
              <Icon icon={X} size="sm" />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
