/**
 * Minimal replacement for jest-date-mock: only the clock is faked, so real
 * timers (e.g. Libs.sleep) keep working.
 */
const TIMER_APIS = [
  'cancelAnimationFrame',
  'cancelIdleCallback',
  'clearImmediate',
  'clearInterval',
  'clearTimeout',
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'requestAnimationFrame',
  'requestIdleCallback',
  'setImmediate',
  'setInterval',
  'setTimeout',
] as const;

export const advanceTo = (date: Date | number): void => {
  // `as never`: Jest does not export its FakeableAPI type.
  jest.useFakeTimers({ doNotFake: [...TIMER_APIS] as never, now: date });
};

export const clear = (): void => {
  jest.useRealTimers();
};
