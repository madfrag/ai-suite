import { describe, expect, it } from 'vitest';
import { LOCAL_MODEL_BYTES, aggregateProgress } from './local-protocol';

describe('aggregateProgress', () => {
  it('is 0 before any file reports', () => {
    expect(aggregateProgress(new Map())).toBe(0);
  });

  it('measures against the expected model size while few files are known, so the bar does not jump', () => {
    const files = new Map([['encoder.onnx', { loaded: 1_000_000, total: 2_000_000 }]]);
    expect(aggregateProgress(files)).toBeCloseTo(1_000_000 / LOCAL_MODEL_BYTES, 6);
  });

  it('uses the real total once it exceeds the expected size', () => {
    const files = new Map([
      ['big.onnx', { loaded: LOCAL_MODEL_BYTES, total: LOCAL_MODEL_BYTES * 2 }],
    ]);
    expect(aggregateProgress(files)).toBeCloseTo(0.5, 6);
  });

  it('sums across files and never exceeds 1', () => {
    const files = new Map([
      ['a', { loaded: LOCAL_MODEL_BYTES, total: LOCAL_MODEL_BYTES }],
      ['b', { loaded: 10, total: 5 }],
    ]);
    expect(aggregateProgress(files)).toBeLessThanOrEqual(1);
  });
});
