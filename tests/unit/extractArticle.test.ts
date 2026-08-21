import { readFile } from 'node:fs/promises';

import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';

import { extractArticle } from '../../src/content';

const pageUrl = 'https://example.com/articles/translation';

async function loadFixture(name: string): Promise<Document> {
  const html = await readFile(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');
  return new JSDOM(html, { url: pageUrl }).window.document;
}

describe('extractArticle', () => {
  it('extracts article metadata, ordered body Markdown, and lazy-loaded images', async () => {
    const result = extractArticle(await loadFixture('readabilityArticle.html'), pageUrl);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.article.title).toBe('A Practical Article About Translation');
    expect(result.article.author).toBe('Jane Doe');
    expect(result.article.sourceUrl).toBe(pageUrl);
    expect(result.article.bodyMarkdown).toContain(
      '![Translation illustration](https://example.com/images/translation.png)',
    );
    expect(result.article.bodyMarkdown).not.toContain('Home · Latest');
    expect(result.article.imageCount).toBe(1);
  });

  it('rejects pages without article-length content', () => {
    const dom = new JSDOM('<main><p>Too short to be an article.</p></main>', { url: pageUrl });
    const result = extractArticle(dom.window.document, pageUrl);

    expect(result).toEqual({ ok: false, reason: 'article-not-found' });
  });

  it('uses the unknown author placeholder when a valid article has no author metadata', () => {
    const repeatedText = 'This is enough article text to make the main content meaningful and readable. ';
    const dom = new JSDOM(
      `<article><h1>Untitled author</h1><p>${repeatedText.repeat(4)}</p></article>`,
      { url: pageUrl },
    );
    const result = extractArticle(dom.window.document, pageUrl);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.article.author).toBe('未知');
  });

  it('prefers the article heading over a generic document title', () => {
    const repeatedText = 'This is enough article text to make the main content meaningful and readable. ';
    const dom = new JSDOM(
      `<title>Example Site</title><article><h1>Specific Article Heading</h1><p>${repeatedText.repeat(4)}</p></article>`,
      { url: pageUrl },
    );
    const result = extractArticle(dom.window.document, pageUrl);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.article.title).toBe('Specific Article Heading');
  });

  it('extracts a lazy image from data-srcset when no direct source exists', () => {
    const repeatedText = 'This is enough article text to make the main content meaningful and readable. ';
    const dom = new JSDOM(
      `<article><h1>Lazy responsive image</h1><p>${repeatedText.repeat(4)}</p><img alt="Responsive" data-srcset="/small.jpg 480w, /large.jpg 1200w" /></article>`,
      { url: pageUrl },
    );
    const result = extractArticle(dom.window.document, pageUrl);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.article.bodyMarkdown).toContain('![Responsive](https://example.com/small.jpg)');
    expect(result.article.imageCount).toBe(1);
  });

  it('drops image sources that do not use HTTP(S)', () => {
    const repeatedText = 'This is article content that is intentionally repeated to pass the readability threshold. ';
    const dom = new JSDOM(
      `<article><h1>Safe images only</h1><p>${repeatedText.repeat(3)}</p><img alt="Unsafe" src="javascript:alert(1)" /></article>`,
      { url: pageUrl },
    );
    const result = extractArticle(dom.window.document, pageUrl);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.article.bodyMarkdown).not.toContain('![Unsafe]');
    expect(result.article.imageCount).toBe(0);
  });
});
