'use client';

import { useState } from 'react';
import { Button } from '@/components/term/Button';
import { Window } from '@/components/term/Window';

type SummaryCardProps = {
  title: string;
  content: string;
  onSave?: () => void;
  saved?: boolean;
};

export default function SummaryCard({ title, content, onSave, saved }: SummaryCardProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Window title={title} frame="single" flat>
      <p className="whitespace-pre-line leading-relaxed">{content}</p>
      <div className="flex items-center gap-3 mt-3">
        <Button size="sm" onClick={handleCopy} aria-label="Copy summary">
          {copied ? 'copied' : 'copy'}
          <span role="status" className="sr-only">
            {copied ? 'Copied to clipboard' : ''}
          </span>
        </Button>
        {onSave && (
          <Button size="sm" onClick={onSave} disabled={saved}>
            {/* aria-live (not role="status") — a role would exclude this text from
                the button's own accessible-name computation, silently naming it "". */}
            <span aria-live="polite">{saved ? 'Saved' : 'Save'}</span>
          </Button>
        )}
      </div>
    </Window>
  );
}
