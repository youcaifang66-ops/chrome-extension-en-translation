import { Readability } from '@mozilla/readability';
import TurndownService from 'turndown';

import { ExtractedArticleSchema, type ExtractedArticle } from '../../shared/article';

const MIN_ARTICLE_TEXT_LENGTH = 140;
const IMAGE_SOURCE_ATTRIBUTES = ['data-src', 'data-original', 'data-lazy-src', 'src'];
const IMAGE_SOURCE_SET_ATTRIBUTES = ['data-srcset', 'srcset'];
const CONTENT_REMOVAL_SELECTOR = [
  'script',
  'style',
  'noscript',
  'form',
  'nav',
  'aside',
  'footer',
  'iframe',
  'button',
  'input',
  'textarea',
  'select',
  'svg',
].join(',');

type ExtractionMethod = 'readability' | 'semantic' | 'visible-text';

export type ArticleExtractionResult =
  | {
      ok: true;
      article: ExtractedArticle;
      method: ExtractionMethod;
    }
  | {
      ok: false;
      reason: 'invalid-page-url' | 'article-not-found';
    };

export interface ArticleExtractionQualityMetrics {
  characterCount: number;
  errorReason?: 'invalid-page-url' | 'article-not-found';
  imageCount: number;
  method?: ExtractionMethod;
  outcome: 'failed' | 'succeeded';
}

interface PageMetadata {
  author?: string;
  language?: string;
  title?: string;
}

interface ContentCandidate {
  element: HTMLElement;
  method: ExtractionMethod;
}

function toHttpUrl(value: string, baseUrl: string): string | undefined {
  try {
    const url = new URL(value, baseUrl);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function readJsonLdArticle(value: unknown): Record<string, unknown> | undefined {
  if (Array.isArray(value)) {
    return value.map(readJsonLdArticle).find((article) => article !== undefined);
  }

  if (typeof value !== 'object' || value === null) {
    return undefined;
  }

  const record = value as Record<string, unknown>;
  const types = Array.isArray(record['@type']) ? record['@type'] : [record['@type']];
  const isArticle = types.some(
    (type) => typeof type === 'string' && ['article', 'newsarticle', 'blogposting'].includes(type.toLowerCase()),
  );

  if (isArticle) {
    return record;
  }

  return Object.values(record)
    .map(readJsonLdArticle)
    .find((article) => article !== undefined);
}

function getStringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function getAuthorName(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    return value.map(getAuthorName).find((name) => name !== undefined);
  }

  if (typeof value === 'object' && value !== null) {
    return getStringValue((value as Record<string, unknown>).name);
  }

  return getStringValue(value);
}

function getMetaContent(document: Document, selectors: string[]): string | undefined {
  for (const selector of selectors) {
    const content = document.querySelector<HTMLMetaElement>(selector)?.content;
    const value = getStringValue(content);

    if (value) {
      return value;
    }
  }

  return undefined;
}

function collectMetadata(document: Document): PageMetadata {
  const jsonLdArticle = Array.from(document.querySelectorAll('script[type="application/ld+json"]'))
    .map((script) => {
      try {
        return readJsonLdArticle(JSON.parse(script.textContent ?? ''));
      } catch {
        return undefined;
      }
    })
    .find((article) => article !== undefined);

  const jsonLdTitle = jsonLdArticle ? getStringValue(jsonLdArticle.headline) : undefined;
  const jsonLdAuthor = jsonLdArticle ? getAuthorName(jsonLdArticle.author) : undefined;
  const jsonLdLanguage = jsonLdArticle ? getStringValue(jsonLdArticle.inLanguage) : undefined;

  return {
    title:
      jsonLdTitle ??
      getMetaContent(document, ['meta[property="og:title"]', 'meta[name="twitter:title"]']),
    author:
      jsonLdAuthor ??
      getMetaContent(document, ['meta[name="author"]', 'meta[property="article:author"]']) ??
      getStringValue(document.querySelector('[rel="author"]')?.textContent),
    language:
      jsonLdLanguage ??
      getStringValue(document.documentElement.lang) ??
      getMetaContent(document, ['meta[http-equiv="content-language"]']),
  };
}

function getSemanticHeading(document: Document): string | undefined {
  return getStringValue(
    document.querySelector('article h1, main h1, [role="main"] h1, h1')?.textContent,
  );
}

function getImageSource(image: HTMLImageElement): string | undefined {
  for (const attribute of IMAGE_SOURCE_ATTRIBUTES) {
    const value = image.getAttribute(attribute);
    if (value?.trim()) {
      return value.trim();
    }
  }

  for (const attribute of IMAGE_SOURCE_SET_ATTRIBUTES) {
    const sourceSet = image.getAttribute(attribute);
    const firstSource = sourceSet?.split(',')[0]?.trim().split(/\s+/)[0];
    if (firstSource) {
      return firstSource;
    }
  }

  return undefined;
}

function normalizeContentUrls(element: ParentNode, pageUrl: string): void {
  element.querySelectorAll<HTMLImageElement>('img').forEach((image) => {
    const source = getImageSource(image);
    const normalizedSource = source ? toHttpUrl(source, pageUrl) : undefined;

    if (!normalizedSource) {
      image.remove();
      return;
    }

    image.setAttribute('src', normalizedSource);
    image.removeAttribute('srcset');
  });

  element.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((anchor) => {
    const normalizedHref = toHttpUrl(anchor.getAttribute('href') ?? '', pageUrl);

    if (normalizedHref) {
      anchor.setAttribute('href', normalizedHref);
    } else {
      anchor.removeAttribute('href');
    }
  });
}

function cleanContent(element: HTMLElement, pageUrl: string): HTMLElement {
  const cleaned = element.cloneNode(true) as HTMLElement;
  cleaned.querySelectorAll(CONTENT_REMOVAL_SELECTOR).forEach((node) => node.remove());
  normalizeContentUrls(cleaned, pageUrl);
  return cleaned;
}

function getTextLength(element: Element): number {
  return element.textContent?.replace(/\s+/g, ' ').trim().length ?? 0;
}

function findSemanticCandidate(document: Document): HTMLElement | undefined {
  const candidates = Array.from(document.querySelectorAll<HTMLElement>('article, main, [role="main"]'));
  return candidates
    .filter((candidate) => getTextLength(candidate) >= MIN_ARTICLE_TEXT_LENGTH)
    .sort((left, right) => getTextLength(right) - getTextLength(left))[0];
}

function isVisibleContentCandidate(element: HTMLElement): boolean {
  if (element.closest('nav, aside, footer, header, [aria-hidden="true"]') || element.hidden) {
    return false;
  }

  const style = element.ownerDocument.defaultView?.getComputedStyle(element);
  return style?.display !== 'none' && style?.visibility !== 'hidden';
}

function findVisibleTextCandidate(document: Document): HTMLElement | undefined {
  const candidates = Array.from(document.querySelectorAll<HTMLElement>('section, div'));
  return candidates
    .filter(isVisibleContentCandidate)
    .filter((candidate) => getTextLength(candidate) >= MIN_ARTICLE_TEXT_LENGTH)
    .sort((left, right) => getTextLength(right) - getTextLength(left))[0];
}

function getReadabilityCandidate(document: Document, pageUrl: string): ContentCandidate | undefined {
  const documentClone = document.cloneNode(true) as Document;
  normalizeContentUrls(documentClone, pageUrl);

  const article = new Readability(documentClone, {
    charThreshold: MIN_ARTICLE_TEXT_LENGTH,
  }).parse();

  if (!article?.content || (article.textContent ?? '').trim().length < MIN_ARTICLE_TEXT_LENGTH) {
    return undefined;
  }

  const contentDocument = document.implementation.createHTMLDocument('Extracted article');
  contentDocument.body.innerHTML = article.content;
  const element = contentDocument.body.firstElementChild as HTMLElement | null;

  return element ? { element, method: 'readability' } : undefined;
}

function getContentCandidate(document: Document, pageUrl: string): ContentCandidate | undefined {
  const readabilityCandidate = getReadabilityCandidate(document, pageUrl);
  if (readabilityCandidate) {
    return readabilityCandidate;
  }

  const semanticCandidate = findSemanticCandidate(document);
  if (semanticCandidate) {
    return { element: semanticCandidate, method: 'semantic' };
  }

  const visibleTextCandidate = findVisibleTextCandidate(document);
  return visibleTextCandidate ? { element: visibleTextCandidate, method: 'visible-text' } : undefined;
}

function createMarkdown(element: HTMLElement): string {
  const turndown = new TurndownService({
    bulletListMarker: '-',
    codeBlockStyle: 'fenced',
    emDelimiter: '_',
    headingStyle: 'atx',
    linkStyle: 'inlined',
    strongDelimiter: '**',
  });

  turndown.addRule('normalized-image', {
    filter: (node) => node.nodeName === 'IMG',
    replacement: (_content, node) => {
      const image = node as HTMLImageElement;
      const alt = (image.getAttribute('alt') ?? '').replaceAll(']', '\\]');
      const source = image.getAttribute('src') ?? '';
      return source ? `![${alt}](${source})` : '';
    },
  });

  return turndown.turndown(element).trim();
}

function countMarkdownImages(markdown: string): number {
  return [...markdown.matchAll(/!\[/g)].length;
}

function getConfidence(method: ExtractionMethod): ExtractedArticle['confidence'] {
  if (method === 'readability') {
    return 'high';
  }

  return method === 'semantic' ? 'medium' : 'low';
}

export function extractArticle(document: Document, pageUrl: string): ArticleExtractionResult {
  const sourceUrl = toHttpUrl(pageUrl, pageUrl);
  if (!sourceUrl) {
    return { ok: false, reason: 'invalid-page-url' };
  }

  const metadata = collectMetadata(document);
  const semanticHeading = getSemanticHeading(document);
  const candidate = getContentCandidate(document, sourceUrl);
  if (!candidate) {
    return { ok: false, reason: 'article-not-found' };
  }

  const cleanedContent = cleanContent(candidate.element, sourceUrl);
  const bodyMarkdown = createMarkdown(cleanedContent);
  if (bodyMarkdown.length === 0) {
    return { ok: false, reason: 'article-not-found' };
  }

  const heading = cleanedContent.querySelector('h1')?.textContent;
  const article = ExtractedArticleSchema.parse({
    title:
      metadata.title ??
      getStringValue(heading) ??
      semanticHeading ??
      getStringValue(document.title) ??
      'Untitled article',
    author: metadata.author ?? '未知',
    sourceUrl,
    sourceLanguage: metadata.language ?? 'en',
    bodyMarkdown,
    imageCount: countMarkdownImages(bodyMarkdown),
    confidence: getConfidence(candidate.method),
  });

  return { ok: true, article, method: candidate.method };
}

export function getArticleExtractionQualityMetrics(
  result: ArticleExtractionResult,
): ArticleExtractionQualityMetrics {
  if (!result.ok) {
    return {
      characterCount: 0,
      errorReason: result.reason,
      imageCount: 0,
      outcome: 'failed',
    };
  }

  return {
    characterCount: result.article.bodyMarkdown.length,
    imageCount: result.article.imageCount,
    method: result.method,
    outcome: 'succeeded',
  };
}

export function extractCurrentPage(): ArticleExtractionResult {
  return extractArticle(document, window.location.href);
}
