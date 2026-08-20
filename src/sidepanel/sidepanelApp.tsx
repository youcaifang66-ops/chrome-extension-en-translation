import { useState } from 'react';
import { MarkdownRenderer } from 'md-wx';

import { downloadLatestTranslation } from './markdownDownload';
import { getSidepanelViewModelFromTranslationState } from './sidepanelState';
import { requestTranslationCancellation, useTranslationState } from './useTranslationState';
import { useStreamedMarkdown } from './useStreamedMarkdown';

export function SidepanelApp() {
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const translationState = useTranslationState();
  const viewModel = getSidepanelViewModelFromTranslationState(
    translationState.session,
    translationState.result,
    translationState.error,
  );

  const isInProgress = viewModel.state === 'extracting' || viewModel.state === 'streaming';
  const isCompleted = viewModel.state === 'completed';
  const markdown = useStreamedMarkdown({
    isStreaming: viewModel.state === 'streaming',
    markdown: viewModel.content ?? '',
    streamKey: viewModel.state,
  });

  function handleDownload(): void {
    if (!translationState.result) {
      return;
    }

    try {
      downloadLatestTranslation(translationState.result);
      setDownloadError(null);
    } catch {
      setDownloadError('下载失败，请稍后重试。');
    }
  }

  return (
    <main className="sidepanel">
      <header className="sidepanel__header">
        <h1>EN Translate</h1>
        <button aria-label="关闭侧栏" className="sidepanel__close" onClick={() => window.close()} type="button">
          ×
        </button>
      </header>

      {viewModel.state === 'empty' && (
        <section className="sidepanel__empty" role="status">
          <h2>翻译当前页面的英文文章</h2>
          <p>点击浏览器工具栏中的“翻译当前页面”。</p>
        </section>
      )}

      {viewModel.state !== 'empty' && (
        <>
          <section aria-label="文章摘要" className="sidepanel__article-summary">
            <h2>{viewModel.title}</h2>
            {viewModel.author && viewModel.hostname && <p>{`${viewModel.author} · ${viewModel.hostname}`}</p>}
          </section>

          <section aria-label="文章操作" className="sidepanel__actions">
            {isInProgress && translationState.session && (
              <button
                className="sidepanel__secondary-action"
                onClick={() => requestTranslationCancellation(translationState.session!.sessionId)}
                type="button"
              >
                取消翻译
              </button>
            )}
            {isCompleted && (
              <>
                <button className="sidepanel__secondary-action" disabled type="button">
                  重新翻译
                </button>
                <button className="sidepanel__primary-action" onClick={handleDownload} type="button">
                  下载 .md
                </button>
              </>
            )}
            {viewModel.state === 'failed' && (
              <button className="sidepanel__secondary-action" disabled type="button">
                重试
              </button>
            )}
          </section>

          <section aria-label="译文内容" className="sidepanel__content">
            {viewModel.state === 'extracting' && (
              <div className="sidepanel__loading" role="status">
                <span aria-hidden="true" className="sidepanel__loading-mark">
                  ◌ ◌ ◌
                </span>
                <p>正在提取正文与图片</p>
              </div>
            )}
            {(viewModel.state === 'streaming' || viewModel.state === 'completed') && (
              <div className="sidepanel__markdown">
                <MarkdownRenderer
                  defaultViewMode="mobile"
                  enableCopy={false}
                  enableThemeSwitch={false}
                  enableViewModeToggle={false}
                  markdown={markdown}
                  showSettings={false}
                  theme="minimal"
                />
                {viewModel.state === 'streaming' && <span aria-hidden="true" className="sidepanel__typing-cursor" />}
              </div>
            )}
            {viewModel.state === 'failed' && <p className="sidepanel__error">{viewModel.errorText}</p>}
            {isCompleted && downloadError && <p className="sidepanel__error" role="alert">{downloadError}</p>}
          </section>
        </>
      )}

      <footer className="sidepanel__status" role="status">
        <span aria-hidden="true" className={`sidepanel__status-indicator sidepanel__status-indicator--${viewModel.state}`} />
        {viewModel.statusText}
      </footer>
    </main>
  );
}
