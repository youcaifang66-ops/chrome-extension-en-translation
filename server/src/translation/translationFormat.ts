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

function getMarkdownLinkSources(markdown: string): string[] {
  return [...markdown.matchAll(/(?<!!)\[[^\]\n]*]\((https?:\/\/[^)\s]+)\)/g)].map((match) => match[1]);
}

function containsAllSourceOccurrences(sourceValues: string[], translatedValues: string[]): boolean {
  const translatedCounts = new Map<string, number>();
  for (const value of translatedValues) {
    translatedCounts.set(value, (translatedCounts.get(value) ?? 0) + 1);
  }

  for (const value of sourceValues) {
    const remaining = translatedCounts.get(value) ?? 0;
    if (remaining === 0) {
      return false;
    }

    translatedCounts.set(value, remaining - 1);
  }

  return true;
}

export function createLatestTranslation(
  translatedMarkdown: string,
  article: ExtractedArticle,
  completedAt: string = new Date().toISOString(),
): LatestTranslation {
  const normalizedMarkdown = translatedMarkdown.trim();
  const sourceUrl = escapeRegularExpression(article.sourceUrl);
  const author = escapeRegularExpression(article.author);
  const fixedHeader = new RegExp(
    `^#\\s+[^\\n]+\\n\\n>\\s+\\*\\*作者\\*\\*:\\s+${author}\\s*\\n>\\s+\\*\\*原文链接\\*\\*[:：]\\s*${sourceUrl}\\n\\n[\\s\\S]+$`,
  );

  if (!fixedHeader.test(normalizedMarkdown)) {
    throw new TranslationFormatError();
  }

  const sourceImageUrls = getMarkdownImageSources(article.bodyMarkdown);
  const translatedImageUrls = getMarkdownImageSources(normalizedMarkdown);
  const sourceLinkUrls = getMarkdownLinkSources(article.bodyMarkdown);
  const translatedLinkUrls = getMarkdownLinkSources(normalizedMarkdown);

  if (
    !containsAllSourceOccurrences(sourceImageUrls, translatedImageUrls) ||
    !containsAllSourceOccurrences(sourceLinkUrls, translatedLinkUrls)
  ) {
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
