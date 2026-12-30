import { afterEach, describe, expect, it, vi } from 'vitest';
import { installChunkReloadHandler } from './chunkReload';

function dispatchPreloadError(target: Window): Event {
  const event = new Event('vite:preloadError', { cancelable: true });
  target.dispatchEvent(event);
  return event;
}

describe('installChunkReloadHandler', () => {
  afterEach(() => {
    window.sessionStorage.clear();
  });

  it('prevents the error and reloads the page once to fetch a fresh index.html', () => {
    const reload = vi.fn();
    const dispose = installChunkReloadHandler({ target: window, now: () => 1_000_000, reload });

    const event = dispatchPreloadError(window);

    expect(event.defaultPrevented).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    dispose();
  });

  it('does not reload twice in the same document', () => {
    const reload = vi.fn();
    const dispose = installChunkReloadHandler({ target: window, now: () => 1_000_000, reload });

    dispatchPreloadError(window);
    const secondEvent = dispatchPreloadError(window);

    expect(secondEvent.defaultPrevented).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
    dispose();
  });

  it('does not reload again in a new document within the cooldown window', () => {
    const firstReload = vi.fn();
    const firstDispose = installChunkReloadHandler({
      target: window,
      now: () => 1_000_000,
      reload: firstReload,
    });
    dispatchPreloadError(window);
    firstDispose();

    const reload = vi.fn();
    const dispose = installChunkReloadHandler({ target: window, now: () => 1_003_000, reload });
    const event = dispatchPreloadError(window);

    expect(event.defaultPrevented).toBe(false);
    expect(firstReload).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
    dispose();
  });

  it('allows a reload in a new document after the cooldown expires', () => {
    const firstReload = vi.fn();
    const firstDispose = installChunkReloadHandler({
      target: window,
      now: () => 1_000_000,
      reload: firstReload,
    });
    dispatchPreloadError(window);
    firstDispose();

    const reload = vi.fn();
    const dispose = installChunkReloadHandler({ target: window, now: () => 1_015_000, reload });
    dispatchPreloadError(window);

    expect(reload).toHaveBeenCalledTimes(1);
    dispose();
  });
});
