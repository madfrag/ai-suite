import { describe, expect, it } from 'vitest';
import { shouldRefreshSummary } from './summarize';

describe('shouldRefreshSummary', () => {
  it('waits while 10 or fewer messages are uncovered', () => {
    expect(shouldRefreshSummary(6)).toBe(false);
    expect(shouldRefreshSummary(10)).toBe(false);
  });

  it('refreshes once more than 10 messages are uncovered', () => {
    expect(shouldRefreshSummary(11)).toBe(true);
  });
});
