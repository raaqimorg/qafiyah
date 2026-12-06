'use client';

import { Loader2, SearchIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export function LoadingState() {
  return (
    <div className="flex justify-center p-6">
      <Loader2 className="h-6 w-6 animate-spin text-text-subtle" />
    </div>
  );
}

type Suggestion = {
  readonly text: string;
  readonly actionLabel: string;
  readonly onAction: () => void;
};

export function NoResultsState({
  noResultsText,
  suggestion,
}: {
  readonly noResultsText: string;
  readonly suggestion?: Suggestion | undefined;
}) {
  return (
    <Card role="status" className="border-border bg-surface-sunken shadow-none">
      <CardContent className="flex flex-col items-center justify-center p-8 text-text-subtle">
        <SearchIcon className="mb-3 h-10 w-10 text-text-subtle" />
        <p className="text-center text-base">{noResultsText}</p>
        {suggestion && (
          <>
            <p className="mt-2 text-center text-sm">{suggestion.text}</p>
            <Button
              type="button"
              onClick={suggestion.onAction}
              variant="outline"
              size="sm"
              className="mt-4 text-sm"
            >
              {suggestion.actionLabel}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
