import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { KeyBar } from './KeyBar';

const meta = {
  title: 'term/KeyBar',
  component: KeyBar,
  parameters: {
    layout: 'fullscreen',
    nextjs: { appDirectory: true, navigation: { pathname: '/summarizer' } },
  },
  tags: ['autodocs'],
} satisfies Meta<typeof KeyBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OnSummarizer: Story = {};
