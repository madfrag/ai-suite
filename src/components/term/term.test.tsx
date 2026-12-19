import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Checkbox } from './Checkbox';
import { Window } from './Window';
import { KeyBar } from './KeyBar';

const pathname = vi.hoisted(() => ({ value: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => pathname.value }));

describe('Checkbox', () => {
  it('is a real, labelled checkbox that reports changes', () => {
    const onChange = vi.fn();
    render(<Checkbox label="Private mode" checked={false} onChange={onChange} />);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Private mode' }));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('can be a radio button', () => {
    render(<Checkbox type="radio" name="p" label="OpenAI" defaultChecked />);
    expect(screen.getByRole('radio', { name: 'OpenAI' })).toBeChecked();
  });
});

describe('Window', () => {
  it('names its region after the title, at the heading level asked for', () => {
    render(
      <Window title="Previous Summaries" titleAs="h2">
        content
      </Window>
    );
    expect(
      screen.getByRole('heading', { level: 2, name: 'Previous Summaries' })
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Previous Summaries' })).toHaveTextContent('content');
  });
});

describe('KeyBar', () => {
  it('marks the section the visitor is in, nested pages included', () => {
    pathname.value = '/chatbot/abc';
    render(<KeyBar />);

    expect(screen.getByRole('link', { name: /Chat/ })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: /Home/ })).not.toHaveAttribute('aria-current');
  });

  it('marks Home only on the home page itself', () => {
    pathname.value = '/';
    render(<KeyBar />);
    expect(screen.getByRole('link', { name: /Home/ })).toHaveAttribute('aria-current', 'page');
  });
});

describe('Window around a form field', () => {
  it('uses its title as the field label and adds no region of the same name', () => {
    render(
      <Window title="Input Text" labelFor="field">
        <textarea id="field" />
      </Window>
    );
    expect(screen.getByLabelText('Input Text').tagName).toBe('TEXTAREA');
    expect(screen.queryByRole('region')).toBeNull();
  });
});
