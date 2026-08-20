import { describe, expect, it } from 'vitest';

import { createMarkdownBlob, createMarkdownFilename } from '../../src/sidepanel/markdownDownload';

describe('Markdown download helpers', () => {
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
});
