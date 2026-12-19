import Link from 'next/link';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

// [ Label ] buttons. The main action is marked by its red fill only.
type Look = { variant?: 'primary' | 'normal'; size?: 'md' | 'sm' };

function lookClasses({ variant = 'normal', size = 'md' }: Look, className?: string) {
  return cn(
    't-btn',
    variant === 'primary' && 't-btn-primary',
    size === 'sm' && 't-btn-sm',
    className
  );
}

export function Button({
  variant,
  size,
  className,
  type = 'button',
  ...props
}: ComponentProps<'button'> & Look) {
  return <button type={type} className={lookClasses({ variant, size }, className)} {...props} />;
}

export function ButtonLink({
  variant,
  size,
  className,
  ...props
}: ComponentProps<typeof Link> & Look) {
  return <Link className={lookClasses({ variant, size }, className)} {...props} />;
}
