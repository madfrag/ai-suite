'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

// Far Manager's function-key bar, used as the main navigation. The numbers
// are only labels: no single-key shortcuts, which would clash with typing
// and with screen-reader keys.
export const KEYBAR_ITEMS = [
  { label: 'Home', href: '/' },
  { label: 'Chat', href: '/chatbot' },
  { label: 'Summary', href: '/summarizer' },
  { label: 'Caption', href: '/image-caption' },
  { label: 'About', href: '/about' },
] as const;

function isCurrent(pathname: string, href: string) {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
}

export function KeyBar() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="t-keybar">
      {KEYBAR_ITEMS.map((item, i) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={isCurrent(pathname, item.href) ? 'page' : undefined}
        >
          <b aria-hidden="true">{i + 1}</b>
          <span>{item.label}</span>
        </Link>
      ))}
    </nav>
  );
}
