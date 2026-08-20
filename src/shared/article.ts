import { z } from 'zod';

const httpUrlSchema = z
  .string()
  .url()
  .refine((value) => {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  }, 'Only HTTP(S) URLs are supported.');

export const ArticleConfidenceSchema = z.enum(['high', 'medium', 'low']);

export const ExtractedArticleSchema = z.object({
  title: z.string().trim().min(1),
  author: z.string().trim().min(1),
  sourceUrl: httpUrlSchema,
  sourceLanguage: z.string().trim().min(2).max(35),
  bodyMarkdown: z.string().trim().min(1),
  imageCount: z.number().int().nonnegative(),
  confidence: ArticleConfidenceSchema,
});

export type ArticleConfidence = z.infer<typeof ArticleConfidenceSchema>;
export type ExtractedArticle = z.infer<typeof ExtractedArticleSchema>;
