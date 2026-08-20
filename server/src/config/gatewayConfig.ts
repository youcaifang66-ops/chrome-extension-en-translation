import { z } from 'zod';

const environmentSchema = z.object({
  GATEWAY_HOST: z.string().trim().min(1).default('127.0.0.1'),
  GATEWAY_PORT: z.coerce.number().int().min(1).max(65_535).default(8787),
  TRANSLATION_PROVIDER_BASE_URL: z.string().url().optional(),
  TRANSLATION_MODEL: z.string().trim().min(1).optional(),
  TRANSLATION_API_KEY: z.string().trim().min(1).optional(),
  TRANSLATION_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(120_000).default(30_000),
  TRANSLATION_MAX_RETRIES: z.coerce.number().int().min(0).max(2).default(1),
  TRANSLATION_MAX_ARTICLE_CHARS: z.coerce.number().int().min(1_000).max(500_000).default(50_000),
  ALLOWED_EXTENSION_ORIGINS: z.string().optional(),
});

export interface GatewayConfig {
  host: string;
  port: number;
  providerBaseUrl?: string;
  model?: string;
  apiKey?: string;
  timeoutMs: number;
  maxRetries: number;
  maxArticleChars: number;
  allowedExtensionOrigins: string[];
}

export function loadGatewayConfig(environment: NodeJS.ProcessEnv = process.env): GatewayConfig {
  const parsed = environmentSchema.parse(environment);
  const allowedExtensionOrigins = (parsed.ALLOWED_EXTENSION_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return {
    host: parsed.GATEWAY_HOST,
    port: parsed.GATEWAY_PORT,
    providerBaseUrl: parsed.TRANSLATION_PROVIDER_BASE_URL,
    model: parsed.TRANSLATION_MODEL,
    apiKey: parsed.TRANSLATION_API_KEY,
    timeoutMs: parsed.TRANSLATION_TIMEOUT_MS,
    maxRetries: parsed.TRANSLATION_MAX_RETRIES,
    maxArticleChars: parsed.TRANSLATION_MAX_ARTICLE_CHARS,
    allowedExtensionOrigins,
  };
}

export function isProviderConfigured(config: GatewayConfig): boolean {
  return Boolean(config.providerBaseUrl && config.model && config.apiKey);
}
