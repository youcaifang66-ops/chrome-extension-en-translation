import { describe, expect, it } from 'vitest';

import {
  createUserFacingError,
  ExtractedArticleSchema,
  LatestTranslationSchema,
  parseExtensionMessage,
  TranslationSessionSchema,
} from '../../src/shared';

const timestamp = '2026-08-21T08:00:00.000Z';

const article = {
  title: 'A practical article',
  author: 'Jane Doe',
  sourceUrl: 'https://example.com/article',
  sourceLanguage: 'en',
  bodyMarkdown: 'A paragraph with an image.\n\n![Cover](https://example.com/cover.jpg)',
  imageCount: 1,
  confidence: 'high' as const,
};

describe('shared contracts', () => {
  it('accepts a normalized extracted article', () => {
    expect(ExtractedArticleSchema.parse(article)).toEqual(article);
  });

  it('rejects an article with an unsafe source URL', () => {
    expect(
      ExtractedArticleSchema.safeParse({
        ...article,
        sourceUrl: 'javascript:alert(1)',
      }).success,
    ).toBe(false);
  });

  it('rejects an article missing required title or body fields', () => {
    const withoutTitle: Record<string, unknown> = { ...article };
    const withoutBodyMarkdown: Record<string, unknown> = { ...article };
    delete withoutTitle.title;
    delete withoutBodyMarkdown.bodyMarkdown;

    expect(ExtractedArticleSchema.safeParse(withoutTitle).success).toBe(false);
    expect(ExtractedArticleSchema.safeParse(withoutBodyMarkdown).success).toBe(false);
  });

  it('rejects an unknown translation session status', () => {
    expect(
      TranslationSessionSchema.safeParse({
        sessionId: 'session-1',
        tabId: 1,
        status: 'waiting',
        accumulatedMarkdown: '',
        startedAt: timestamp,
        updatedAt: timestamp,
      }).success,
    ).toBe(false);
  });

  it('accepts a latest translation only when it is completed', () => {
    expect(
      LatestTranslationSchema.safeParse({
        formatVersion: 1,
        title: '实用文章',
        author: 'Jane Doe',
        sourceUrl: article.sourceUrl,
        translatedMarkdown: '# 实用文章\n\n正文',
        completedAt: timestamp,
        status: 'completed',
      }).success,
    ).toBe(true);
  });

  it('parses a translation delta message and rejects missing payload fields', () => {
    expect(
      parseExtensionMessage({
        type: 'translation/delta',
        payload: {
          sessionId: 'session-1',
          delta: '正在生成',
        },
      }),
    ).toMatchObject({ type: 'translation/delta' });

    expect(() =>
      parseExtensionMessage({
        type: 'translation/delta',
        payload: { sessionId: 'session-1' },
      }),
    ).toThrow();
  });

  it('maps internal error codes to safe user-facing messages', () => {
    expect(createUserFacingError('article-not-found')).toEqual({
      code: 'article-not-found',
      message: '未识别到可翻译的文章正文，请打开一篇英文文章后重试。',
      retryable: true,
    });
  });
});
