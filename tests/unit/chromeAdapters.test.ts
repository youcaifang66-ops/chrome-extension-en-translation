import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/content/bridge.ts?script', () => ({ default: 'assets/extraction-bridge-loader.js' }));

import { createChromeContentExtractor } from '../../src/background/chromeAdapters';
import { ContentExtractionError } from '../../src/background/translationSessionCoordinator';

const article = {
  title: 'Ready bridge article',
  author: 'Jane Doe',
  sourceUrl: 'https://example.com/article',
  sourceLanguage: 'en',
  bodyMarkdown: 'Source paragraph',
  imageCount: 0,
  confidence: 'high' as const,
};

describe('Chrome content extractor', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('waits for the asynchronously loaded extraction bridge before requesting the article', async () => {
    vi.useFakeTimers();
    const sendMessage = vi
      .fn()
      .mockRejectedValueOnce(new Error('Receiving end does not exist.'))
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: true, article });
    const executeScript = vi.fn().mockResolvedValue([]);
    vi.stubGlobal('chrome', {
      scripting: { executeScript },
      tabs: { sendMessage },
    });

    const extraction = createChromeContentExtractor().extract(9, 'session-1');
    await vi.runAllTimersAsync();

    await expect(extraction).resolves.toEqual(article);
    expect(executeScript).toHaveBeenCalledOnce();
    expect(sendMessage.mock.calls.map((call) => call[1].type)).toEqual([
      'extraction/ping',
      'extraction/ping',
      'extraction/ping',
      'extraction/start',
    ]);
  });

  it('allows the extraction bridge to take longer than the former 250 ms window', async () => {
    vi.useFakeTimers();
    const sendMessage = vi
      .fn()
      .mockRejectedValueOnce(new Error('Receiving end does not exist.'))
      .mockRejectedValueOnce(new Error('Receiving end does not exist.'))
      .mockRejectedValueOnce(new Error('Receiving end does not exist.'))
      .mockRejectedValueOnce(new Error('Receiving end does not exist.'))
      .mockRejectedValueOnce(new Error('Receiving end does not exist.'))
      .mockRejectedValueOnce(new Error('Receiving end does not exist.'))
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: true, article });
    vi.stubGlobal('chrome', {
      scripting: { executeScript: vi.fn().mockResolvedValue([]) },
      tabs: { sendMessage },
    });

    const extraction = createChromeContentExtractor().extract(9, 'session-slow');
    await vi.runAllTimersAsync();

    await expect(extraction).resolves.toEqual(article);
  });

  it('reports an unavailable page bridge separately from a translation service failure', async () => {
    vi.stubGlobal('chrome', {
      scripting: { executeScript: vi.fn().mockRejectedValue(new Error('Cannot access this page')) },
      tabs: { sendMessage: vi.fn() },
    });

    await expect(createChromeContentExtractor().extract(9, 'session-2')).rejects.toMatchObject({
      reason: 'bridge-unavailable',
    } satisfies Partial<ContentExtractionError>);
  });
});
