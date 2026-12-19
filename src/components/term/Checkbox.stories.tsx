import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { Checkbox } from './Checkbox';

const meta = {
  title: 'term/Checkbox',
  component: Checkbox,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
  args: { label: 'Private mode' },
} satisfies Meta<typeof Checkbox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Unchecked: Story = {};
export const Checked: Story = { args: { defaultChecked: true } };
export const Disabled: Story = { args: { disabled: true } };
export const Radio: Story = {
  args: { label: 'OpenAI (Bullet Points)' },
  render: (args) => (
    <fieldset className="flex gap-6">
      <legend className="sr-only">Summary type</legend>
      <Checkbox type="radio" name="story-radio" label="HuggingFace (Short Summary)" />
      <Checkbox {...args} type="radio" name="story-radio" defaultChecked />
    </fieldset>
  ),
};
