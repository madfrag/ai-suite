import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

type Props = Omit<ComponentProps<'input'>, 'type'> & {
  label: ReactNode;
  type?: 'checkbox' | 'radio';
};

// [x] and (•) in Far Manager style, drawn by CSS over a real input, so
// keyboard, forms and screen readers behave as usual.
export function Checkbox({ label, type = 'checkbox', className, ...props }: Props) {
  return (
    <label className={cn('t-check', type === 'radio' && 't-check-radio', className)}>
      <input type={type} {...props} />
      <span className="t-check-box" aria-hidden="true" />
      <span>{label}</span>
    </label>
  );
}
