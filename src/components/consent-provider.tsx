'use client';

import { createContext, useSyncExternalStore } from 'react';
import {
  getConsentServerSnapshot,
  getConsentSnapshot,
  subscribeConsent,
  type ConsentStatus,
} from '@/lib/consent';

export const ConsentContext = createContext<{ consent: ConsentStatus }>({ consent: 'unknown' });

/** Shares the visitor's stored consent (localStorage) with every page. */
export function ConsentProvider({ children }: { children: React.ReactNode }) {
  const consent = useSyncExternalStore(
    subscribeConsent,
    getConsentSnapshot,
    getConsentServerSnapshot
  );
  return <ConsentContext.Provider value={{ consent }}>{children}</ConsentContext.Provider>;
}
