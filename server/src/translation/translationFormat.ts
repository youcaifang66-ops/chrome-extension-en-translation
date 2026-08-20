import type { ExtractedArticle } from '../../../src/shared/article.js';
import { LatestTranslationSchema, type LatestTranslation } from '../../../src/shared/translation.js';

export class TranslationFormatError extends Error {
  constructor() {
    super('Translation output does not match the required Markdown format.');
    this.name = 'TranslationFormatError';
  }
}

function escapeRegularExpression(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getMarkdownImageSources(markdown: string): string[] {
  return [...markdown.matchAll(/!\[[^\]\n]*]\((https?:\/\/[^)\s]+)\)/g)].map((match) => match[1]);
}

export function createLatestTranslation(
  translatedMarkdown: string,
  article: ExtractedArticle,
  completedAt: string = new Date().toISOString(),
): LatestTranslation {
  const normalizedMarkdown = translatedMarkdown.trim();
  const sourceUrl = escapeRegularExpression(article.sourceUrl);
  const fixedHeader = new RegExp(
    `^#\\s+[^\\n]+\\n\\n>\\s+\\*\\*作者\\*\\*:\\s+[^\\n]+\\n>\\s+\\*\\*原文链接\\*\\*[:：]\\s*${sourceUrl}\\n\\n[\\s\\S]+$`,
  );

  if (!fixedHeader.test(normalizedMarkdown)) {
    throw new TranslationFormatError();
  }

  const sourceImageUrls = getMarkdownImageSources(article.bodyMarkdown);
  const translatedImageUrls = new Set(getMarkdownImageSources(normalizedMarkdown));

  if (sourceImageUrls.some((imageUrl) => !translatedImageUrls.has(imageUrl))) {
    throw new TranslationFormatError();
  }

  return LatestTranslationSchema.parse({
    formatVersion: 1,
    title: normalizedMarkdown.match(/^#\s+([^\n]+)/)?.[1] ?? '',
    author: article.author,
    sourceUrl: article.sourceUrl,
    translatedMarkdown: normalizedMarkdown,
    completedAt,
    status: 'completed',
  });
}
