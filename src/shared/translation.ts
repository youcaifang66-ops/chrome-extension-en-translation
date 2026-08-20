import { z } from 'zod';

import { ExtractedArticleSchema } from './article.js';
import { UserFacingErrorSchema } from './errors.js';

export const TranslationStatusSchema = z.enum([
  'idle',
  'extracting',
  'translating',
  'streaming',
  'completed',
  'failed',
  'cancelled',
]);

const timestampSchema = z.string().datetime({ offset: true });

export const TranslationSessionSchema = z.object({
  sessionId: z.string().trim().min(1),
  tabId: z.number().int().nonnegative(),
  article: ExtractedArticleSchema.optional(),
  status: TranslationStatusSchema,
  accumulatedMarkdown: z.string(),
  error: UserFacingErrorSchema.optional(),
  startedAt: timestampSchema,
  updatedAt: timestampSchema,
});

export const LatestTranslationSchema = z.object({
  formatVersion: z.literal(1),
  title: z.string().trim().min(1),
  author: z.string().trim().min(1),
  sourceUrl: z.string().url(),
  translatedMarkdown: z.string().trim().min(1),
  completedAt: timestampSchema,
  status: z.literal('completed'),
});

export type TranslationStatus = z.infer<typeof TranslationStatusSchema>;
export type TranslationSession = z.infer<typeof TranslationSessionSchema>;
export type LatestTranslation = z.infer<typeof LatestTranslationSchema>;
