'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const GITHUB_URL = 'https://github.com/madfrag/ai-suite';

function LegalNav() {
  return (
    <nav aria-label="Legal" className="flex items-center gap-4 text-xs">
      <Link href="/impressum" className="underline underline-offset-2 hover:text-hot">
        Impressum
      </Link>
      <Link href="/datenschutz" className="underline underline-offset-2 hover:text-hot">
        Datenschutz
      </Link>
    </nav>
  );
}

export default function Footer() {
  // The chat page is a fixed-height app view (only the message list scrolls),
  // so it gets a slim footer. Its height (h-10) must match the 2.5rem that
  // ChatUI subtracts from the viewport height.
  if (usePathname().startsWith('/chatbot')) {
    return (
      <footer className="h-10 shrink-0 border-t border-frame flex items-center justify-center text-muted-foreground">
        <LegalNav />
      </footer>
    );
  }

  return (
    <footer className="border-t border-frame px-4 py-4 flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
      <a
        href={GITHUB_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-2 hover:text-hot"
      >
        &copy; 2026 Rushan Engalychev · GitHub
      </a>
      <LegalNav />
    </footer>
  );
}
