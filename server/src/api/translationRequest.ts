import { z } from 'zod';

import { ExtractedArticleSchema } from '../../../src/shared/article.js';

export const TranslationRequestSchema = z.object({
  article: ExtractedArticleSchema,
});

export type TranslationRequest = z.infer<typeof TranslationRequestSchema>;

export function parseTranslationRequest(
  input: unknown,
  maxArticleChars: number,
): TranslationRequest {
  const request = TranslationRequestSchema.parse(input);

  if (request.article.bodyMarkdown.length > maxArticleChars) {
    throw new Error('Article content exceeds the configured size limit.');
  }

  return request;
}
