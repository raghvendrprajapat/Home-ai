import { expect, it } from 'vitest';
import { startScreenEnabled } from './flow';

// D93: the start screen is the default; only an explicit "off" (the older browser suites) opens the planner directly.
it('is on unless the build says off', () => {
  expect(startScreenEnabled(undefined)).toBe(true);
  expect(startScreenEnabled('')).toBe(true);
  expect(startScreenEnabled('on')).toBe(true);
  expect(startScreenEnabled('off')).toBe(false);
});
