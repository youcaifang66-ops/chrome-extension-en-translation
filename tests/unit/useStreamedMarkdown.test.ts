import { describe, expect, it } from 'vitest';

import { appendMarkdownChunk } from '../../src/sidepanel/useStreamedMarkdown';

describe('appendMarkdownChunk', () => {
  it('appends the next characters in their original order', () => {
    expect(appendMarkdownChunk('# 中', '# 中文标题', 2)).toBe('# 中文标');
  });

  it('does not duplicate content after reaching the target', () => {
    expect(appendMarkdownChunk('# 中文标题', '# 中文标题', 8)).toBe('# 中文标题');
  });

  it('replaces content when a new stream does not share the previous prefix', () => {
    expect(appendMarkdownChunk('旧译文', '新译文', 2)).toBe('新译文');
  });
});
