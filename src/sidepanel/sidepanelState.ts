export type SidepanelPreviewState =
  | 'empty'
  | 'extracting'
  | 'streaming'
  | 'completed'
  | 'failed';

export interface SidepanelViewModel {
  state: SidepanelPreviewState;
  title?: string;
  author?: string;
  hostname?: string;
  content?: string;
  statusText: string;
  errorText?: string;
}

import type { LatestTranslation, TranslationSession, UserFacingError } from '../shared';

const previewArticle = {
  title: 'A Practical Guide to Translation',
  author: 'Jane Doe',
  hostname: 'example.com',
};

const previewMarkdown = `# 实用翻译指南

> **作者**: Jane Doe
> **原文链接**: https://example.com/articles/translation

这是一段完整的中文译文示例，用于展示文章的最终阅读状态。

![文章配图](https://example.com/images/translation.jpg)

译文保留 Markdown 的段落和图片结构。`;

const previewModels: Record<SidepanelPreviewState, SidepanelViewModel> = {
  empty: {
    state: 'empty',
    statusText: '暂无翻译结果',
  },
  extracting: {
    state: 'extracting',
    title: '正在识别当前文章',
    statusText: '正在提取文章',
  },
  streaming: {
    state: 'streaming',
    ...previewArticle,
    content: previewMarkdown,
    statusText: '正在翻译',
  },
  completed: {
    state: 'completed',
    ...previewArticle,
    content: previewMarkdown,
    statusText: '已完成 · 刚刚',
  },
  failed: {
    state: 'failed',
    statusText: '翻译未完成，最近一次成功结果未被修改。',
    errorText: '当前页面无法提取可翻译的文章正文。请打开一篇英文文章后重试。',
  },
};

export function getSidepanelPreviewState(value: string | null): SidepanelPreviewState {
  if (value === 'extracting' || value === 'streaming' || value === 'completed' || value === 'failed') {
    return value;
  }

  return 'empty';
}

export function getSidepanelViewModel(state: SidepanelPreviewState): SidepanelViewModel {
  return previewModels[state];
}

export function getSidepanelViewModelFromTranslationState(
  session: TranslationSession | null,
  result: LatestTranslation | null,
  error: UserFacingError | null,
): SidepanelViewModel {
  if (session) {
    const title = session.article?.title ?? '正在识别当前文章';
    const author = session.article?.author;
    const hostname = session.article ? new URL(session.article.sourceUrl).hostname : undefined;

    if (session.status === 'extracting') {
      return { state: 'extracting', title, author, hostname, statusText: '正在提取文章' };
    }

    if (session.status === 'translating' || session.status === 'streaming') {
      return {
        state: 'streaming',
        title,
        author,
        hostname,
        content: session.accumulatedMarkdown,
        statusText: '正在翻译',
      };
    }

    if (session.status === 'failed' || session.status === 'cancelled') {
      return {
        state: 'failed',
        title,
        author,
        hostname,
        statusText: '翻译未完成，最近一次成功结果未被修改。',
        errorText: session.error?.message ?? error?.message,
      };
    }
  }

  if (error) {
    return {
      state: 'failed',
      statusText: '翻译未完成，最近一次成功结果未被修改。',
      errorText: error.message,
    };
  }

  if (result) {
    return {
      state: 'completed',
      title: result.title,
      author: result.author,
      hostname: new URL(result.sourceUrl).hostname,
      content: result.translatedMarkdown,
      statusText: '已完成',
    };
  }

  return previewModels.empty;
}
