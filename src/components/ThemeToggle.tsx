'use client';

import { useState } from 'react';
import { useCookies } from 'react-cookie';

export default function ThemeToggle({ initialTheme }: { initialTheme: 'light' | 'dark' }) {
  const [, setCookie] = useCookies(['theme']);
  const [theme, setTheme] = useState(initialTheme);

  const toggleTheme = () => {
    const newTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(newTheme);
    setCookie('theme', newTheme, { path: '/', maxAge: 60 * 60 * 24 * 365 });
    document.documentElement.classList.toggle('dark', newTheme === 'dark');
  };

  // Names the theme it switches to, like the label says; the bar is inverted,
  // so hover inverts back to the page colours.
  return (
    <button
      type="button"
      onClick={toggleTheme}
      className="t-btn t-btn-sm text-sel-foreground hover:bg-background hover:text-foreground focus-visible:bg-background focus-visible:text-foreground"
      aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
      aria-pressed={theme === 'dark'}
    >
      {theme === 'dark' ? 'Light' : 'Dark'}
    </button>
  );
}
