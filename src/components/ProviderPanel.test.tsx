import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import ProviderPanel from './ProviderPanel';

const base = {
  title: 'OpenAI',
  description: 'Server · OpenAI vision',
  runLabel: 'Caption with OpenAI',
  status: 'idle' as const,
  onRun: () => {},
};

describe('ProviderPanel', () => {
  it('shows the title, description and a run button', () => {
    render(<ProviderPanel {...base} />);
    expect(screen.getByRole('heading', { name: 'OpenAI' })).toBeInTheDocument();
    expect(screen.getByText('Server · OpenAI vision')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Caption with OpenAI' })).toBeEnabled();
  });

  it('calls onRun when the button is clicked', () => {
    const onRun = vi.fn();
    render(<ProviderPanel {...base} onRun={onRun} />);
    fireEvent.click(screen.getByRole('button', { name: 'Caption with OpenAI' }));
    expect(onRun).toHaveBeenCalledTimes(1);
  });

  it('disables the button and shows the busy label while loading', () => {
    render(<ProviderPanel {...base} status="loading" busyLabel="Captioning…" />);
    expect(screen.getByRole('button', { name: 'Captioning…' })).toBeDisabled();
  });

  it('renders the result only when done, with the duration', () => {
    const { rerender } = render(
      <ProviderPanel {...base} status="idle">
        <p>a caption</p>
      </ProviderPanel>
    );
    expect(screen.queryByText('a caption')).not.toBeInTheDocument();

    rerender(
      <ProviderPanel {...base} status="done" durationMs={1234}>
        <p>a caption</p>
      </ProviderPanel>
    );
    expect(screen.getByText('a caption')).toBeInTheDocument();
    expect(screen.getByText('Took 1.2 s')).toBeInTheDocument();
  });

  it('shows the error message', () => {
    render(<ProviderPanel {...base} status="error" error="Daily limit reached" />);
    expect(screen.getByText('Daily limit reached')).toBeInTheDocument();
  });

  it('announces results in a polite live region', () => {
    render(
      <ProviderPanel {...base} status="done">
        <p>a caption</p>
      </ProviderPanel>
    );
    expect(screen.getByText('a caption').closest('[aria-live="polite"]')).not.toBeNull();
  });

  it('shows the daily total before the first run, then what is left', () => {
    const { rerender } = render(<ProviderPanel {...base} limit={{ remaining: null, total: 15 }} />);
    expect(screen.getByText('15 per day')).toBeInTheDocument();

    rerender(<ProviderPanel {...base} limit={{ remaining: 12, total: 15 }} />);
    expect(screen.getByText('12 of 15 left today')).toBeInTheDocument();
  });

  it('disables the button and says why when the daily limit is used up', () => {
    render(<ProviderPanel {...base} limit={{ remaining: 0, total: 15 }} />);
    expect(screen.getByRole('button', { name: 'Caption with OpenAI' })).toBeDisabled();
    expect(screen.getByText('Daily limit reached. Try again tomorrow.')).toBeInTheDocument();
  });

  it('disables the button with a reason when disabled', () => {
    render(<ProviderPanel {...base} disabled disabledReason="Choose an image first." />);
    expect(screen.getByRole('button', { name: 'Caption with OpenAI' })).toBeDisabled();
    expect(screen.getByText('Choose an image first.')).toBeInTheDocument();
  });

  it('replaces the run button with the setup slot', () => {
    render(<ProviderPanel {...base} setup={<button>Download model</button>} />);
    expect(screen.getByRole('button', { name: 'Download model' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Caption with OpenAI' })).not.toBeInTheDocument();
  });
});
