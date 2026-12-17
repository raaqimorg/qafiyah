import { useCallback, useEffect, useRef } from 'react';

import { captureEvent } from '@/lib/analytics/capture-event';

export function usePageviewCapture(): () => void {
  const lastSearchRef = useRef<string | null>(null);

  const capturePageview = useCallback(() => {
    const search = window.location.search;
    if (search === lastSearchRef.current) return;
    lastSearchRef.current = search;
    captureEvent('$pageview');
  }, []);

  useEffect(() => {
    lastSearchRef.current = window.location.search;
    window.addEventListener('popstate', capturePageview);
    return () => window.removeEventListener('popstate', capturePageview);
  }, [capturePageview]);

  return capturePageview;
}
