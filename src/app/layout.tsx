import type { Metadata } from 'next';
import { Geist_Mono } from 'next/font/google';
import { cookies } from 'next/headers';
import Link from 'next/link';
import './globals.css';
import ThemeToggle from '@/components/ThemeToggle';
import Footer from '@/components/Footer';
import { KeyBar } from '@/components/term/KeyBar';
import { Providers } from '@/lib/providers';

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'AI Suite',
  description:
    'Experiments with AI providers: chat, summaries and image captions with OpenAI, Hugging Face, Groq and an in-browser model.',
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const theme = (await cookies()).get('theme')?.value === 'dark' ? 'dark' : 'light';
  const isDark = theme === 'dark';
  return (
    <html lang="en" className={isDark ? 'dark' : ''}>
      <body className={`${geistMono.variable} antialiased flex min-h-dvh flex-col`}>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:rounded focus:border focus:border-border focus:bg-background focus:px-4 focus:py-2 focus:text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        >
          Skip to main content
        </a>
        <Providers>
          <header className="sticky top-0 z-50 h-(--topbar-h) shrink-0 px-4 flex items-center justify-between gap-4 bg-sel text-sel-foreground t-inverted">
            <nav aria-label="Primary">
              <Link href="/" className="font-bold no-underline hover:underline">
                ~/ai-suite<span className="sr-only"> (Home)</span>
              </Link>
            </nav>
            <ThemeToggle initialTheme={theme} />
          </header>
          {children}
          <Footer />
          <KeyBar />
        </Providers>
      </body>
    </html>
  );
}
