import type { ExtractedArticle } from '../../../src/shared/article.js';

export const TRANSLATION_SYSTEM_PROMPT = `You translate English web articles into Simplified Chinese.

Return Markdown only. Preserve the original Markdown structure, links, code blocks, and every image source URL. Translate the article title and body. Keep the author name unchanged. Do not add commentary, explanations, or text before or after the required format.

Use this exact structure:
# [translated article title]

> **作者**: [author name]
> **原文链接**：[original article URL]

[translated Markdown body]`;

export function createTranslationUserPrompt(article: ExtractedArticle): string {
  return `Translate the following extracted article. The source URL and Markdown image URLs are immutable.

Article title: ${article.title}
Author: ${article.author}
Source URL: ${article.sourceUrl}

Article Markdown:
---
${article.bodyMarkdown}
---`;
}
