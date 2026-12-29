'use client';

import React, { Suspense, createContext, useCallback, useContext, useEffect, useRef } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

interface NavigationHistoryContextValue {
  goBack: (fallbackHref: string) => void;
  hasPrevious: () => boolean;
}

const NavigationHistoryContext = createContext<NavigationHistoryContextValue | null>(null);

function RouteHistoryTracker({ stackRef }: { stackRef: React.MutableRefObject<string[]> }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams?.toString();
  const currentUrl = search ? `${pathname}?${search}` : pathname;

  useEffect(() => {
    const stack = stackRef.current;
    const last = stack[stack.length - 1];
    if (last === currentUrl) return;

    // If the user navigated back to the previous entry (e.g., via browser back or router.back()),
    // pop instead of pushing a duplicate so consecutive Back clicks continue unwinding accurately.
    if (stack.length >= 2 && stack[stack.length - 2] === currentUrl) {
      stack.pop();
      return;
    }

    stack.push(currentUrl);
    if (stack.length > 50) {
      stack.shift();
    }
  }, [currentUrl, stackRef]);

  return null;
}

export function NavigationHistoryProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const stackRef = useRef<string[]>([]);

  const hasPrevious = useCallback(() => stackRef.current.length > 1, []);

  const goBack = useCallback(
    (fallbackHref: string) => {
      if (stackRef.current.length > 1) {
        router.back();
        return;
      }
      router.push(fallbackHref);
    },
    [router]
  );

  return (
    <NavigationHistoryContext.Provider value={{ goBack, hasPrevious }}>
      <Suspense fallback={null}>
        <RouteHistoryTracker stackRef={stackRef} />
      </Suspense>
      {children}
    </NavigationHistoryContext.Provider>
  );
}

export function useSmartBack(fallbackHref: string) {
  const ctx = useContext(NavigationHistoryContext);
  const router = useRouter();

  return useCallback(() => {
    if (ctx) {
      ctx.goBack(fallbackHref);
      return;
    }
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
      return;
    }
    router.push(fallbackHref);
  }, [ctx, fallbackHref, router]);
}
