import { afterEach, describe, expect, it, vi } from 'vitest';

describe('content extraction bridge', () => {
  afterEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
  });

  it('re-registers its listener whenever the injected loader executes', async () => {
    const addListener = vi.fn();
    const removeListener = vi.fn();
    vi.stubGlobal('chrome', {
      runtime: {
        onMessage: { addListener, removeListener },
      },
    });

    const { onExecute } = await import('../../src/content/bridge');
    onExecute();
    onExecute();

    expect(addListener).toHaveBeenCalledTimes(2);
    expect(removeListener).toHaveBeenCalledTimes(2);
    expect(addListener.mock.calls[0]?.[0]).toBe(addListener.mock.calls[1]?.[0]);
  });
});
