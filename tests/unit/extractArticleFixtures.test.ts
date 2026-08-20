import { readFile } from 'node:fs/promises';

import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';

import { extractArticle, getArticleExtractionQualityMetrics } from '../../src/content';

const pageUrl = 'https://example.com/articles/sample';

interface FixtureExpectation {
  name: string;
  title: string;
  author: string;
  bodyFragment: string;
  imageMarkdown?: string;
}

const fixtures: FixtureExpectation[] = [
  {
    name: 'newsArticleJsonLd.html',
    title: 'City Transit Opens a New Line',
    author: 'Alex Morgan',
    bodyFragment: 'new transit line',
    imageMarkdown: '![New train at a platform](https://example.com/images/train.jpg)',
  },
  {
    name: 'blogNoAuthor.html',
    title: 'How I Plan Weekly Learning',
    author: '未知',
    bodyFragment: 'deliberate learning',
  },
  {
    name: 'technicalDocumentation.html',
    title: 'Deploying a Service Safely',
    author: 'Documentation Team',
    bodyFragment: 'health endpoint',
    imageMarkdown: '![Deployment checklist](https://example.com/images/deploy-checklist.png)',
  },
  {
    name: 'longFormArticle.html',
    title: 'The Case for Patient Research',
    author: 'Morgan Lee',
    bodyFragment: 'rejected explanations',
    imageMarkdown: '![Research notebooks](https://example.com/articles/images/notebooks.jpg)',
  },
  {
    name: 'lazyImageArticle.html',
    title: 'Building a Better Garden',
    author: 'Riley Chen',
    bodyFragment: 'local climate',
    imageMarkdown: '![Seedlings in a raised bed](https://example.com/photos/seedlings.jpg)',
  },
  {
    name: 'dynamicContainerArticle.html',
    title: 'Working With Dynamic Interfaces',
    author: '未知',
    bodyFragment: 'stable reading region',
    imageMarkdown: '![Interface content region](https://example.com/assets/content-region.png)',
  },
];

async function loadFixture(name: string): Promise<Document> {
  const html = await readFile(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');
  return new JSDOM(html, { url: pageUrl }).window.document;
}

describe('extractArticle fixture regression suite', () => {
  it.each(fixtures)('extracts $name without site-specific rules', async (fixture) => {
    const result = extractArticle(await loadFixture(fixture.name), pageUrl);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.article).toMatchObject({
      title: fixture.title,
      author: fixture.author,
      sourceUrl: pageUrl,
    });
    expect(result.article.bodyMarkdown).toContain(fixture.bodyFragment);
    expect(result.article.bodyMarkdown).not.toContain('Search profile notifications');
    expect(result.article.bodyMarkdown).not.toContain('Version selector');
    if (fixture.imageMarkdown) {
      expect(result.article.bodyMarkdown).toContain(fixture.imageMarkdown);
      expect(result.article.imageCount).toBe(1);
    }
  });

  it('returns a failure for a non-article fixture instead of forwarding page markup', async () => {
    const result = extractArticle(await loadFixture('unsupportedPage.html'), pageUrl);

    expect(result).toEqual({ ok: false, reason: 'article-not-found' });
  });

  it('returns anonymous quality metrics without article content or source URLs', async () => {
    const success = extractArticle(await loadFixture('lazyImageArticle.html'), pageUrl);
    const failure = extractArticle(await loadFixture('unsupportedPage.html'), pageUrl);

    expect(getArticleExtractionQualityMetrics(success)).toMatchObject({
      outcome: 'succeeded',
      imageCount: 1,
    });
    expect(getArticleExtractionQualityMetrics(success)).not.toHaveProperty('bodyMarkdown');
    expect(getArticleExtractionQualityMetrics(success)).not.toHaveProperty('sourceUrl');
    expect(getArticleExtractionQualityMetrics(failure)).toEqual({
      characterCount: 0,
      errorReason: 'article-not-found',
      imageCount: 0,
      outcome: 'failed',
    });
  });
});
