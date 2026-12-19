import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { fn } from 'storybook/test';
import { Button } from './Button';

const meta = {
  title: 'term/Button',
  component: Button,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
  args: { onClick: fn(), children: 'Send' },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Primary: Story = { args: { variant: 'primary' } };
export const Normal: Story = { args: { children: 'New Chat' } };
export const Small: Story = { args: { size: 'sm', children: 'copy' } };
export const Disabled: Story = { args: { variant: 'primary', disabled: true } };
export const Busy: Story = {
  args: {
    variant: 'primary',
    disabled: true,
    children: (
      <>
        <span className="t-spinner" aria-hidden="true" /> Summarizing...
      </>
    ),
  },
};
