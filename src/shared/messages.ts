import { z } from 'zod';

import { ExtractedArticleSchema } from './article';
import { UserFacingErrorSchema } from './errors';
import { LatestTranslationSchema } from './translation';
import { TranslationSessionSchema } from './translation';

const sessionIdSchema = z.string().trim().min(1);

export const ExtensionMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('extraction/ping'),
    payload: z.object({}),
  }),
  z.object({
    type: z.literal('extraction/start'),
    payload: z.object({
      sessionId: sessionIdSchema,
    }),
  }),
  z.object({
    type: z.literal('translation/start'),
    payload: z.object({
      tabId: z.number().int().nonnegative(),
    }),
  }),
  z.object({
    type: z.literal('translation/cancel'),
    payload: z.object({
      sessionId: sessionIdSchema,
    }),
  }),
  z.object({
    type: z.literal('extraction/progress'),
    payload: z.object({
      sessionId: sessionIdSchema,
      phase: z.enum(['starting', 'parsing', 'normalizing']),
    }),
  }),
  z.object({
    type: z.literal('extraction/completed'),
    payload: z.object({
      sessionId: sessionIdSchema,
      article: ExtractedArticleSchema,
    }),
  }),
  z.object({
    type: z.literal('translation/started'),
    payload: z.object({
      sessionId: sessionIdSchema,
    }),
  }),
  z.object({
    type: z.literal('translation/delta'),
    payload: z.object({
      sessionId: sessionIdSchema,
      delta: z.string().min(1),
    }),
  }),
  z.object({
    type: z.literal('translation/completed'),
    payload: z.object({
      sessionId: sessionIdSchema,
      result: LatestTranslationSchema,
    }),
  }),
  z.object({
    type: z.literal('translation/failed'),
    payload: z.object({
      sessionId: sessionIdSchema,
      error: UserFacingErrorSchema,
    }),
  }),
  z.object({
    type: z.literal('translation/read-latest'),
    payload: z.object({}),
  }),
  z.object({
    type: z.literal('translation/latest'),
    payload: z.object({
      result: LatestTranslationSchema.nullable(),
    }),
  }),
  z.object({
    type: z.literal('translation/read-state'),
    payload: z.object({}),
  }),
  z.object({
    type: z.literal('translation/state'),
    payload: z.object({
      session: TranslationSessionSchema.nullable(),
      result: LatestTranslationSchema.nullable(),
    }),
  }),
]);

export type ExtensionMessage = z.infer<typeof ExtensionMessageSchema>;

export function parseExtensionMessage(input: unknown): ExtensionMessage {
  return ExtensionMessageSchema.parse(input);
}
