import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { Window } from './Window';

const meta = {
  title: 'term/Window',
  component: Window,
  parameters: { layout: 'padded' },
  tags: ['autodocs'],
  args: {
    title: 'Text Summarizer',
    children: <p className="text-sm">Paste long articles and get concise summaries.</p>,
  },
  decorators: [
    (Story) => (
      <div className="max-w-md pt-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Window>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Double: Story = {};
export const Single: Story = { args: { frame: 'single', flat: true, title: 'Summary' } };
export const Error: Story = {
  args: {
    frame: 'error',
    flat: true,
    title: 'Error',
    children: <p>The answer was interrupted. Please send your message again.</p>,
  },
};
export const CenteredTitle: Story = { args: { centerTitle: true, title: 'Before you continue' } };
