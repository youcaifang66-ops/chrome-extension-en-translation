import Fastify, { type FastifyInstance } from 'fastify';
import type { ServerResponse } from 'node:http';
import { ZodError } from 'zod';

import { createUserFacingError } from '../../../src/shared/errors.js';
import { type GatewayConfig, isProviderConfigured } from '../config/gatewayConfig.js';
import {
  createOpenAICompatibleProvider,
  TranslationCancelledError,
  TranslationProviderError,
  type TranslationProvider,
} from '../providers/openAICompatibleProvider.js';
import { createLatestTranslation, TranslationFormatError } from '../translation/translationFormat.js';
import { parseTranslationRequest } from './translationRequest.js';

interface GatewayAppOptions {
  config: GatewayConfig;
  translationProvider?: TranslationProvider;
}

function isAllowedOrigin(origin: string | undefined, config: GatewayConfig): boolean {
  return origin !== undefined && config.allowedExtensionOrigins.includes(origin);
}

function writeStreamEvent(response: ServerResponse, event: string, data: unknown): void {
  response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export function createGatewayApp({ config, translationProvider }: GatewayAppOptions): FastifyInstance {
  const configuredProvider = translationProvider ?? createOpenAICompatibleProvider(config);
  const app = Fastify({
    bodyLimit: config.maxArticleChars * 2,
    logger: false,
  });

  app.addHook('onRequest', async (request, reply) => {
    const origin = request.headers.origin;
    if (!isAllowedOrigin(origin, config)) {
      return;
    }

    reply
      .header('Access-Control-Allow-Origin', origin)
      .header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
      .header('Access-Control-Allow-Headers', 'Content-Type')
      .header('Access-Control-Allow-Private-Network', 'true')
      .header('Vary', 'Origin');
  });

  app.options('*', async (request, reply) => {
    if (!isAllowedOrigin(request.headers.origin, config)) {
      return reply.code(403).send({
        code: 'source-not-allowed',
        message: 'Request source is not allowed.',
      });
    }

    return reply.code(204).send();
  });

  app.get('/health', async () => ({
    status: 'ok',
    providerConfigured: isProviderConfigured(config),
  }));

  app.post('/v1/translations/stream', async (request, reply) => {
    if (!isAllowedOrigin(request.headers.origin, config)) {
      return reply.code(403).send({
        code: 'source-not-allowed',
        message: 'Request source is not allowed.',
      });
    }

    let translationRequest;
    try {
      translationRequest = parseTranslationRequest(request.body, config.maxArticleChars);
    } catch (error) {
      if (error instanceof ZodError) {
        return reply.code(400).send({
          code: 'invalid-request',
          message: 'Request does not match the translation contract.',
        });
      }

      return reply.code(413).send({
        code: 'article-too-large',
        message: 'Article content exceeds the configured size limit.',
      });
    }

    if (!configuredProvider) {
      return reply.code(501).send({
        code: 'translation-not-configured',
        message: 'Translation streaming has not been configured yet.',
      });
    }

    const abortController = new AbortController();
    request.raw.once('aborted', () => abortController.abort());

    reply.hijack();
    reply.raw.writeHead(200, {
      'Access-Control-Allow-Origin': request.headers.origin,
      'Access-Control-Allow-Private-Network': 'true',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'Content-Type': 'text/event-stream; charset=utf-8',
      Vary: 'Origin',
    });

    try {
      writeStreamEvent(reply.raw, 'translation/started', {});
      let translatedMarkdown = '';

      for await (const delta of configuredProvider.streamTranslation(translationRequest.article, {
        signal: abortController.signal,
      })) {
        translatedMarkdown += delta;
        writeStreamEvent(reply.raw, 'translation/delta', { delta });
      }

      const result = createLatestTranslation(translatedMarkdown, translationRequest.article);
      writeStreamEvent(reply.raw, 'translation/completed', { result });
    } catch (error) {
      const userFacingError =
        error instanceof TranslationFormatError
          ? createUserFacingError('invalid-translation-format')
          : error instanceof TranslationCancelledError
            ? createUserFacingError('translation-cancelled')
            : error instanceof TranslationProviderError
              ? createUserFacingError('translation-unavailable')
              : createUserFacingError('unknown-error');

      writeStreamEvent(reply.raw, 'translation/failed', { error: userFacingError });
    } finally {
      reply.raw.end();
    }

    return reply;
  });

  return app;
}
