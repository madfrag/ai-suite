'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

type Props = {
  label: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
};

// The "previous chats / previous summaries" picker: a full-width bar that
// opens a list floating over the page, like a select. It floats rather than
// pushing the page down, so the chat's fixed-height layout keeps its room.
// Like a select it closes on Escape (focus goes back to the bar) and on a
// click anywhere outside it.
export function HistoryDropdown({ label, open, onOpenChange, children }: Props) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) onOpenChange(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open, onOpenChange]);

  return (
    <div
      ref={rootRef}
      className="relative w-full"
      onKeyDown={(e) => {
        if (open && e.key === 'Escape') {
          onOpenChange(false);
          triggerRef.current?.focus();
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => onOpenChange(!open)}
        className="t-dropdown-trigger"
      >
        <span>{label}</span>
        <span aria-hidden="true">{open ? '[-]' : '[+]'}</span>
      </button>
      {open && (
        <div id={listId} className="t-dropdown t-win t-win-single">
          {children}
        </div>
      )}
    </div>
  );
}
