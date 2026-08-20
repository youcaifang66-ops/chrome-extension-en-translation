import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createTranslationGatewayClient,
  TranslationGatewayTimeoutError,
} from '../../src/background/translationGatewayClient';

const article = {
  title: 'A practical article',
  author: 'Jane Doe',
  sourceUrl: 'https://example.com/article',
  sourceLanguage: 'en',
  bodyMarkdown: 'A meaningful article body.',
  imageCount: 0,
  confidence: 'high' as const,
};

async function consumeStream(stream: AsyncIterable<unknown>): Promise<void> {
  for await (const event of stream) {
    // The timeout test only needs the stream to begin consuming its response.
    void event;
  }
}

describe('translation gateway client', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('turns a gateway request timeout into a distinct recoverable error', async () => {
    vi.stubGlobal(
      'fetch',
      (_url: string, options: { signal: AbortSignal }) =>
        new Promise<Response>((_resolve, reject) => {
          options.signal.addEventListener(
            'abort',
            () => reject(new DOMException('The request was aborted.', 'AbortError')),
            { once: true },
          );
        }),
    );
    const client = createTranslationGatewayClient('https://gateway.example.test/stream', 1);

    await expect(consumeStream(client.stream(article, new AbortController().signal))).rejects.toBeInstanceOf(
      TranslationGatewayTimeoutError,
    );
  });

  it('keeps user cancellation distinct from a gateway timeout', async () => {
    vi.stubGlobal(
      'fetch',
      (_url: string, options: { signal: AbortSignal }) =>
        new Promise<Response>((_resolve, reject) => {
          options.signal.addEventListener(
            'abort',
            () => reject(new DOMException('The request was aborted.', 'AbortError')),
            { once: true },
          );
        }),
    );
    const controller = new AbortController();
    const client = createTranslationGatewayClient('https://gateway.example.test/stream', 5_000);
    const pending = consumeStream(client.stream(article, controller.signal));
    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
});
