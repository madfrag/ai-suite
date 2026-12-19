import { useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

type Props = Omit<ComponentProps<'section'>, 'title'> & {
  title: ReactNode;
  /** The title's element: a heading level, or a plain line for windows that are not a section. */
  titleAs?: 'h1' | 'h2' | 'h3' | 'p';
  /**
   * For a window that frames one form field: the title becomes that field's
   * <label>, and the window is a plain box rather than a region (a region
   * named like its only field would just repeat it).
   */
  labelFor?: string;
  /** double (default), single line, or the red error box. */
  frame?: 'double' | 'single' | 'error';
  flat?: boolean;
  centerTitle?: boolean;
};

// A Far Manager style window: a framed box with its title set into the top line.
// It is a region named by its title, so screen readers can jump between windows.
export function Window({
  title,
  titleAs: Title = 'h2',
  labelFor,
  frame = 'double',
  flat = false,
  centerTitle = false,
  className,
  children,
  ...props
}: Props) {
  const titleId = useId();
  const classes = cn(
    't-win',
    frame === 'single' && 't-win-single',
    frame === 'error' && 't-win-error',
    flat && 't-win-flat',
    className
  );
  const titleClasses = cn('t-win-title', centerTitle && 't-win-title-center');

  if (labelFor) {
    return (
      <div className={classes} {...(props as ComponentProps<'div'>)}>
        <label htmlFor={labelFor} className={titleClasses}>
          {title}
        </label>
        {children}
      </div>
    );
  }

  return (
    <section aria-labelledby={titleId} className={classes} {...props}>
      <Title id={titleId} className={titleClasses}>
        {title}
      </Title>
      {children}
    </section>
  );
}
