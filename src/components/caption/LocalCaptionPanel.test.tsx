import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import LocalCaptionPanel from './LocalCaptionPanel';
import type { LocalPhase } from '@/lib/caption/use-local-captioner';

const run = {
  status: 'idle' as const,
  result: null,
  error: '',
  remaining: null,
  durationMs: null,
  run: vi.fn(),
  reset: vi.fn(),
};

function renderPanel(overrides: { phase?: LocalPhase; progress?: number; error?: string } = {}) {
  const captioner = {
    phase: 'not-downloaded' as LocalPhase,
    progress: 0,
    error: '',
    download: vi.fn(),
    caption: vi.fn(),
    ...overrides,
  };
  return render(<LocalCaptionPanel captioner={captioner} run={run} hasImage />);
}

describe('LocalCaptionPanel accessibility', () => {
  it('announces a download failure to screen readers', () => {
    renderPanel({ phase: 'error', error: 'Failed to fetch model files' });
    expect(screen.getByRole('alert')).toHaveTextContent('Failed to fetch model files');
  });

  it('announces that the download started, without reading out every percentage', () => {
    renderPanel({ phase: 'downloading', progress: 0.42 });

    const status = screen.getByText(/downloading model/i);
    expect(status.closest('[aria-live="polite"]')).not.toBeNull();
    // The visual percentage is hidden from the live region so it isn't re-announced on each tick.
    expect(screen.getByText('42%')).toHaveAttribute('aria-hidden', 'true');
  });

  it('announces when the model is ready', () => {
    const { rerender } = renderPanel({ phase: 'downloading', progress: 0.9 });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();

    rerender(
      <LocalCaptionPanel
        captioner={{
          phase: 'ready',
          progress: 1,
          error: '',
          download: vi.fn(),
          caption: vi.fn(),
        }}
        run={run}
        hasImage
      />
    );
    expect(screen.getByRole('status')).toHaveTextContent(/model ready/i);
  });
});

describe('LocalCaptionPanel download source', () => {
  it('says where the model downloads from before the visitor presses Download', () => {
    renderPanel();

    expect(screen.getByRole('link', { name: 'Xenova/vit-gpt2-image-captioning' })).toHaveAttribute(
      'href',
      'https://huggingface.co/Xenova/vit-gpt2-image-captioning'
    );
    expect(screen.getByText(/cdn\.jsdelivr\.net/)).toBeInTheDocument();
  });
});
