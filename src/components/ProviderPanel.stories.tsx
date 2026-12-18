import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { fn } from 'storybook/test';
import ProviderPanel from './ProviderPanel';

const meta = {
  title: 'components/ProviderPanel',
  component: ProviderPanel,
  parameters: { layout: 'padded' },
  tags: ['autodocs'],
  args: {
    title: 'OpenAI',
    description: 'Server · OpenAI vision',
    runLabel: 'Caption with OpenAI',
    status: 'idle',
    onRun: fn(),
    limit: { remaining: null, total: 15 },
  },
} satisfies Meta<typeof ProviderPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {};

export const Loading: Story = {
  args: { status: 'loading', busyLabel: 'Captioning…' },
};

export const Done: Story = {
  args: {
    status: 'done',
    durationMs: 1840,
    limit: { remaining: 12, total: 15 },
    children: 'A golden retriever lying on a grey couch next to a window.',
  },
};

export const ErrorState: Story = {
  args: { status: 'error', error: 'Hugging Face is rate-limiting requests right now.' },
};

export const LimitReached: Story = {
  args: { limit: { remaining: 0, total: 15 } },
};

export const WithSetup: Story = {
  args: {
    title: 'On your device',
    description: 'Browser · small model, nothing leaves your device',
    setup: (
      <button className="border border-border px-4 py-2 rounded text-sm">Download model</button>
    ),
  },
};
