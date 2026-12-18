'use client';

import { CookiesProvider } from 'react-cookie';
import { ConsentProvider } from '@/components/consent-provider';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <CookiesProvider>
      <ConsentProvider>{children}</ConsentProvider>
    </CookiesProvider>
  );
}
