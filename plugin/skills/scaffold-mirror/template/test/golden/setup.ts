/**
 * Vitest setup, shared by every segment's tests.
 *
 * 1. React 19 only flushes `act()` work synchronously when IS_REACT_ACT_ENVIRONMENT is set.
 * 2. jsdom lacks some browser APIs that real widgets call (every browser the app supports has
 *    them). These are inert *browser* shims, never Mendix-client shims: an observer that never
 *    fires. A widget whose DOM depends on an observer firing will show that in the vite-dev
 *    spike (a real browser), not here.
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class InertObserver {
  constructor(_callback?: unknown, _options?: unknown) {}
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): [] {
    return [];
  }
  readonly root = null;
  readonly rootMargin = "0px";
  readonly thresholds: readonly number[] = [];
}

const g = globalThis as Record<string, unknown>;
if (typeof g.window !== "undefined") {
  if (typeof g.IntersectionObserver === "undefined") g.IntersectionObserver = InertObserver;
  if (typeof g.ResizeObserver === "undefined") g.ResizeObserver = InertObserver;
}
