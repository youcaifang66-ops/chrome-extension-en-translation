import { describe, expect, it } from 'vitest';

import { createLatestTranslation, TranslationFormatError } from '../src/translation/translationFormat.js';
import { createTranslationUserPrompt, TRANSLATION_SYSTEM_PROMPT } from '../src/translation/translationPrompt.js';

const article = {
  title: 'An Article',
  author: 'Jane Doe',
  sourceUrl: 'https://example.com/article',
  sourceLanguage: 'en',
  bodyMarkdown: 'Original body\n\n![Cover](https://example.com/cover.png)',
  imageCount: 1,
  confidence: 'high' as const,
};

describe('translation format constraints', () => {
  it('creates a prompt that keeps source URLs immutable', () => {
    const prompt = createTranslationUserPrompt(article);

    expect(TRANSLATION_SYSTEM_PROMPT).toContain('Return Markdown only');
    expect(prompt).toContain(article.sourceUrl);
    expect(prompt).toContain('![Cover](https://example.com/cover.png)');
  });

  it('accepts a complete translation that preserves the source URL and image', () => {
    const result = createLatestTranslation(
      `# 一篇文章

> **作者**: Jane Doe
> **原文链接**：https://example.com/article

中文正文

![封面](https://example.com/cover.png)`,
      article,
      '2026-08-21T08:00:00.000Z',
    );

    expect(result.status).toBe('completed');
    expect(result.title).toBe('一篇文章');
  });

  it('rejects a translation that changes the source URL or drops an image', () => {
    expect(() =>
      createLatestTranslation(
        `# 一篇文章

> **作者**: Jane Doe
> **原文链接**：https://example.com/other

中文正文`,
        article,
      ),
    ).toThrow(TranslationFormatError);

    expect(() =>
      createLatestTranslation(
        `# 一篇文章

> **作者**: Jane Doe
> **原文链接**：https://example.com/article

中文正文`,
        article,
      ),
    ).toThrow(TranslationFormatError);
  });

  it('rejects a translation that changes the author header', () => {
    expect(() =>
      createLatestTranslation(
        `# 一篇文章

> **作者**: 其他作者
> **原文链接**：https://example.com/article

中文正文

![封面](https://example.com/cover.png)`,
        article,
      ),
    ).toThrow(TranslationFormatError);
  });

  it('requires every repeated image and inline link occurrence to be preserved', () => {
    const articleWithRepeatedResources = {
      ...article,
      bodyMarkdown:
        '[参考资料](https://example.com/reference)\n\n![第一张](https://example.com/shared.png)\n\n![第二张](https://example.com/shared.png)',
      imageCount: 2,
    };
    const incompleteTranslation = `# 一篇文章

> **作者**: Jane Doe
> **原文链接**：https://example.com/article

中文正文

![仅保留一张](https://example.com/shared.png)`;

    expect(() => createLatestTranslation(incompleteTranslation, articleWithRepeatedResources)).toThrow(
      TranslationFormatError,
    );
  });
});
