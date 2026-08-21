import { afterEach, describe, expect, it } from 'vitest';

import { createGatewayApp } from '../src/api/gatewayApp.js';
import { loadGatewayConfig, type GatewayConfig } from '../src/config/gatewayConfig.js';
import type { TranslationProvider } from '../src/providers/openAICompatibleProvider.js';

const allowedOrigin = 'chrome-extension://test-extension';

const config: GatewayConfig = {
  host: '127.0.0.1',
  port: 8787,
  providerBaseUrl: 'https://provider.example.com/v1',
  model: 'test-model',
  apiKey: 'test-secret',
  timeoutMs: 30_000,
  maxRetries: 1,
  maxArticleChars: 10_000,
  allowedExtensionOrigins: [allowedOrigin],
};

const article = {
  title: 'A practical article',
  author: 'Jane Doe',
  sourceUrl: 'https://example.com/article',
  sourceLanguage: 'en',
  bodyMarkdown: 'Article body',
  imageCount: 0,
  confidence: 'high',
};

describe('Translation Gateway skeleton', () => {
  const apps: ReturnType<typeof createGatewayApp>[] = [];

  afterEach(async () => {
    await Promise.all(apps.splice(0).map((app) => app.close()));
  });

  it('reports healthy without exposing provider secrets', async () => {
    const app = createGatewayApp({ config });
    apps.push(app);

    const response = await app.inject({ method: 'GET', url: '/health' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok', providerConfigured: true });
    expect(response.body).not.toContain(config.apiKey ?? '');
  });

  it('rejects a translation request from an unapproved origin', async () => {
    const app = createGatewayApp({ config });
    apps.push(app);

    const response = await app.inject({
      method: 'POST',
      url: '/v1/translations/stream',
      payload: { article },
    });

    expect(response.statusCode).toBe(403);
    expect(response.json().code).toBe('source-not-allowed');
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('returns restricted CORS headers for the configured extension origin', async () => {
    const app = createGatewayApp({ config });
    apps.push(app);

    const response = await app.inject({
      method: 'OPTIONS',
      url: '/v1/translations/stream',
      headers: {
        origin: allowedOrigin,
        'access-control-request-method': 'POST',
        'access-control-request-private-network': 'true',
      },
    });

    expect(response.statusCode).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe(allowedOrigin);
    expect(response.headers['access-control-allow-methods']).toContain('POST');
    expect(response.headers['access-control-allow-headers']).toContain('Content-Type');
    expect(response.headers['access-control-allow-private-network']).toBe('true');
    expect(response.headers.vary).toBe('Origin');
  });

  it('rejects a request that does not match the article contract', async () => {
    const app = createGatewayApp({ config });
    apps.push(app);

    const response = await app.inject({
      method: 'POST',
      url: '/v1/translations/stream',
      headers: { origin: allowedOrigin },
      payload: { article: { ...article, bodyMarkdown: '' } },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('invalid-request');
  });

  it('accepts a valid request but does not call a provider in the skeleton', async () => {
    const app = createGatewayApp({
      config: { ...config, apiKey: undefined, model: undefined, providerBaseUrl: undefined },
    });
    apps.push(app);

    const response = await app.inject({
      method: 'POST',
      url: '/v1/translations/stream',
      headers: { origin: allowedOrigin },
      payload: { article },
    });

    expect(response.statusCode).toBe(501);
    expect(response.json().code).toBe('translation-not-configured');
  });

  it('forwards ordered provider deltas and emits a validated completion event', async () => {
    const provider: TranslationProvider = {
      async *streamTranslation() {
        yield '# 实用文章\n\n> **作者**: Jane Doe\n';
        yield '> **原文链接**：https://example.com/article\n\n中文正文';
      },
    };
    const app = createGatewayApp({ config, translationProvider: provider });
    apps.push(app);

    const response = await app.inject({
      method: 'POST',
      url: '/v1/translations/stream',
      headers: { origin: allowedOrigin },
      payload: { article },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBe(allowedOrigin);
    expect(response.headers['access-control-allow-private-network']).toBe('true');
    expect(response.body).toContain('event: translation/started');
    expect(response.body).toContain('event: translation/delta');
    expect(response.body).toContain('event: translation/completed');
    expect(response.body).toContain('中文正文');
  });

  it('returns a safe stream failure when provider output fails format validation', async () => {
    const provider: TranslationProvider = {
      async *streamTranslation() {
        yield '# Missing required header\n\nOnly a body';
      },
    };
    const app = createGatewayApp({ config, translationProvider: provider });
    apps.push(app);

    const response = await app.inject({
      method: 'POST',
      url: '/v1/translations/stream',
      headers: { origin: allowedOrigin },
      payload: { article },
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('event: translation/failed');
    expect(response.body).toContain('invalid-translation-format');
    expect(response.body).not.toContain('event: translation/completed');
  });

  it('validates numeric configuration and parses allowed origins', () => {
    const loaded = loadGatewayConfig({
      GATEWAY_PORT: '8788',
      TRANSLATION_TIMEOUT_MS: '45000',
      TRANSLATION_MAX_RETRIES: '2',
      ALLOWED_EXTENSION_ORIGINS: `${allowedOrigin}, chrome-extension://another-extension`,
    });

    expect(loaded.port).toBe(8788);
    expect(loaded.timeoutMs).toBe(45_000);
    expect(loaded.maxRetries).toBe(2);
    expect(loaded.allowedExtensionOrigins).toEqual([
      allowedOrigin,
      'chrome-extension://another-extension',
    ]);
  });
});
