import OpenAI from 'openai';

import type { ExtractedArticle } from '../../../src/shared/article.js';
import type { GatewayConfig } from '../config/gatewayConfig.js';
import { createTranslationUserPrompt, TRANSLATION_SYSTEM_PROMPT } from '../translation/translationPrompt.js';

export interface TranslationProvider {
  streamTranslation(article: ExtractedArticle, options: { signal: AbortSignal }): AsyncIterable<string>;
}

export class TranslationCancelledError extends Error {
  constructor() {
    super('Translation was cancelled.');
    this.name = 'TranslationCancelledError';
  }
}

export class TranslationProviderError extends Error {
  constructor() {
    super('Translation provider is unavailable.');
    this.name = 'TranslationProviderError';
  }
}

interface OpenAICompatibleProviderConfig {
  apiKey: string;
  baseURL: string;
  maxRetries: number;
  model: string;
  timeoutMs: number;
}

function isRetryableProviderError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }

  const status = 'status' in error && typeof error.status === 'number' ? error.status : undefined;
  const name = error instanceof Error ? error.name : '';

  return status === 408 || status === 429 || (status !== undefined && status >= 500) ||
    name === 'APIConnectionError' || name === 'APIConnectionTimeoutError';
}

function waitForRetry(signal: AbortSignal, delayMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(resolve, delayMs);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timeoutId);
        reject(new TranslationCancelledError());
      },
      { once: true },
    );
  });
}

export class OpenAICompatibleProvider implements TranslationProvider {
  private readonly client: OpenAI;

  constructor(private readonly config: OpenAICompatibleProviderConfig) {
    this.client = new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseURL,
      maxRetries: 0,
      timeout: config.timeoutMs,
    });
  }

  async *streamTranslation(article: ExtractedArticle, { signal }: { signal: AbortSignal }): AsyncIterable<string> {
    for (let attempt = 0; attempt <= this.config.maxRetries; attempt += 1) {
      let emittedContent = false;

      try {
        const stream = await this.client.chat.completions.create(
          {
            model: this.config.model,
            stream: true,
            messages: [
              { role: 'system', content: TRANSLATION_SYSTEM_PROMPT },
              { role: 'user', content: createTranslationUserPrompt(article) },
            ],
          },
          { signal },
        );

        for await (const chunk of stream) {
          const delta = chunk.choices[0]?.delta.content;
          if (delta) {
            emittedContent = true;
            yield delta;
          }
        }

        return;
      } catch (error) {
        if (signal.aborted) {
          throw new TranslationCancelledError();
        }

        if (!emittedContent && attempt < this.config.maxRetries && isRetryableProviderError(error)) {
          await waitForRetry(signal, 200 * (attempt + 1));
          continue;
        }

        throw new TranslationProviderError();
      }
    }
  }
}

export function createOpenAICompatibleProvider(config: GatewayConfig): TranslationProvider | undefined {
  if (!config.providerBaseUrl || !config.model || !config.apiKey) {
    return undefined;
  }

  return new OpenAICompatibleProvider({
    apiKey: config.apiKey,
    baseURL: config.providerBaseUrl,
    maxRetries: config.maxRetries,
    model: config.model,
    timeoutMs: config.timeoutMs,
  });
}
