import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createMarkdownBlob,
  createMarkdownFilename,
  downloadLatestTranslation,
} from '../../src/sidepanel/markdownDownload';
import type { LatestTranslation } from '../../src/shared';

describe('Markdown download helpers', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('creates a safe Markdown filename from a translated title', () => {
    expect(createMarkdownFilename('  中文: 标题 / 示例?  ')).toBe('中文 标题 示例.md');
  });

  it('uses a stable filename when the title contains no usable characters', () => {
    expect(createMarkdownFilename(' . : / * ? " < > | ')).toBe('translated-article.md');
  });

  it('keeps the final translated Markdown unchanged in the downloaded blob', async () => {
    const markdown = '# 中文标题\n\n> **作者**: Jane\n> **原文链接**: https://example.com\n\n![图](https://example.com/image.jpg)';

    expect(await createMarkdownBlob(markdown).text()).toBe(markdown);
  });

  it('keeps the object URL alive until the browser has accepted the download click', () => {
    vi.useFakeTimers();
    const click = vi.fn();
    const remove = vi.fn();
    const append = vi.fn();
    const createObjectURL = vi.fn().mockReturnValue('blob:translation');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('window', { setTimeout });
    vi.stubGlobal('document', {
      createElement: () => ({ click, remove, style: {}, href: '', download: '' }),
      body: { append },
    });
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });

    const result: LatestTranslation = {
      formatVersion: 1,
      title: '中文标题',
      author: 'Jane Doe',
      sourceUrl: 'https://example.com/article',
      translatedMarkdown: '# 中文标题\n\n正文',
      completedAt: '2026-08-21T08:00:00.000Z',
      status: 'completed',
    };

    downloadLatestTranslation(result);

    expect(click).toHaveBeenCalledOnce();
    expect(remove).toHaveBeenCalledOnce();
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:translation');
  });
});
