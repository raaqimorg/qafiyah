'use client';

import { CircleX, Search } from 'lucide-react';
import {
  type ChangeEventHandler,
  type KeyboardEventHandler,
  type MouseEventHandler,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
} from 'react';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { searchTextDirection } from '@/lib/i18n/locales';
import { useMessages } from '@/lib/i18n/messages-context';
import { MAX_SEARCH_QUERY_LENGTH } from '@qafiyah/config';

type Props = {
  readonly inputValue: string;
  readonly validationError: string | null;
  readonly searchLabel: string;
  readonly clearLabel: string;
  readonly onKeyDown: KeyboardEventHandler<HTMLInputElement>;
  readonly onInputChange: ChangeEventHandler<HTMLInputElement>;
  readonly onTextTypedBeforeHydration: (text: string) => void;
  readonly onInputBlur: () => void;
  readonly onClearInput: () => void;
  readonly onSearch: () => void;
  readonly hasQueryToShow: boolean;
  readonly placeholder: string;
};

export const SEARCH_FIELD = {
  errorRow: 'mb-2 flex min-h-lh items-center text-micro md:text-caption',
  error: 'text-start text-micro text-danger md:text-caption',
  input: 'px-14 text-start placeholder-shown:pe-2 [&::-webkit-search-cancel-button]:hidden',
  start:
    'absolute top-1/2 inset-s-2 -translate-y-1/2 focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-4 focus-visible:outline-text',
  end: 'absolute top-1/2 inset-e-2 -translate-y-1/2 focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-4 focus-visible:outline-text',
} as const;

export const SEARCH_INPUT_ATTRIBUTES = {
  type: 'search',
  inputMode: 'search',
  enterKeyHint: 'search',
  autoComplete: 'off',
  autoCorrect: 'off',
  autoCapitalize: 'off',
  spellCheck: false,
} as const;

export function textTypedBeforeHydration(fieldText: string, inputValue: string): string | null {
  return fieldText !== '' && fieldText !== inputValue ? fieldText : null;
}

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
  onTextTypedBeforeHydration,
  onInputBlur,
  onClearInput,
  onSearch,
  placeholder,
  hasQueryToShow,
}: Props) {
  const messages = useMessages();
  const wasFocusedRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = useId();

  const adoptTextTypedBeforeHydration = useEffectEvent(() => {
    const text = textTypedBeforeHydration(inputRef.current?.value ?? '', inputValue);
    if (text !== null) onTextTypedBeforeHydration(text);
  });

  useLayoutEffect(() => {
    adoptTextTypedBeforeHydration();
  }, []);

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
    <div className="w-full">
      <div className={SEARCH_FIELD.errorRow}>
        {validationError !== null && (
          <p id={errorId} role="alert" className={SEARCH_FIELD.error}>
            {validationError}
          </p>
        )}
      </div>
      <div className="relative">
        <Input
          ref={inputRef}
          {...SEARCH_INPUT_ATTRIBUTES}
          placeholder={placeholder}
          maxLength={MAX_SEARCH_QUERY_LENGTH}
          value={inputValue}
          onChange={onInputChange}
          onKeyDown={onKeyDown}
          onBlur={onInputBlur}
          onMouseDown={handleInputMouseDown}
          onClick={handleInputClick}
          label={searchLabel}
          labelHidden
          variant="underline"
          className={SEARCH_FIELD.input}
          aria-invalid={validationError === null ? undefined : true}
          aria-describedby={validationError === null ? undefined : errorId}
          dir={searchTextDirection(messages.locale)}
        />
        <Button
          size="icon"
          variant="plain"
          onClick={onSearch}
          aria-label={searchLabel}
          className={SEARCH_FIELD.start}
        >
          <Icon icon={Search} />
        </Button>
        {hasQueryToShow && (
          <Button
            size="icon"
            variant="plain"
            onMouseDown={preventInputBlur}
            onClick={() => {
              onClearInput();
              inputRef.current?.focus();
            }}
            aria-label={clearLabel}
            className={SEARCH_FIELD.end}
          >
            <Icon icon={CircleX} />
          </Button>
        )}
      </div>
    </div>
  );
}
