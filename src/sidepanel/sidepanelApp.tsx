import { useState } from 'react';
import { MarkdownRenderer } from 'md-wx';

import { downloadLatestTranslation } from './markdownDownload';
import { getSidepanelViewModelFromTranslationState } from './sidepanelState';
import {
  requestTranslationCancellation,
  requestTranslationForActiveTab,
  useTranslationState,
} from './useTranslationState';
import { useStreamedMarkdown } from './useStreamedMarkdown';

function ArrowIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20">
      <path d="M4 10h12M11 5l5 5-5 5" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20">
      <path d="m5 5 10 10M15 5 5 15" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20">
      <path d="M10 3v9m0 0 4-4m-4 4L6 8M4 16h12" />
    </svg>
  );
}

function RefreshIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20">
      <path d="M15.5 7A6 6 0 1 0 16 12M15.5 7V3.5M15.5 7H12" />
    </svg>
  );
}

function StopIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20">
      <rect height="10" rx="2" width="10" x="5" y="5" />
    </svg>
  );
}

export function SidepanelApp() {
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [restartError, setRestartError] = useState<string | null>(null);
  const [isRestarting, setIsRestarting] = useState(false);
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

  async function handleRestart(): Promise<void> {
    setIsRestarting(true);
    setRestartError(null);
    setDownloadError(null);

    try {
      await requestTranslationForActiveTab();
    } catch {
      setRestartError('无法启动翻译，请确认当前标签页是可访问的英文网页。');
    } finally {
      setIsRestarting(false);
    }
  }

  return (
    <main aria-busy={isInProgress || isRestarting} className={`sidepanel sidepanel--${viewModel.state}`}>
      <header className="sidepanel__header">
        <div className="sidepanel__brand">
          <span aria-hidden="true" className="sidepanel__brand-mark">译</span>
          <div>
            <h1>EN Translate</h1>
            <p>AI Article Translator</p>
          </div>
        </div>
        <button
          aria-label="关闭侧栏"
          className="sidepanel__icon-button"
          onClick={() => window.close()}
          title="关闭侧栏"
          type="button"
        >
          <CloseIcon />
        </button>
      </header>

      <div className={`sidepanel__body sidepanel__body--${viewModel.state}`}>
        {viewModel.state === 'empty' ? (
          <section className="sidepanel__empty">
            <div aria-hidden="true" className="sidepanel__empty-visual">
              <span className="sidepanel__document-line sidepanel__document-line--long" />
              <span className="sidepanel__document-line" />
              <span className="sidepanel__document-line sidepanel__document-line--short" />
              <span className="sidepanel__translation-badge">中</span>
            </div>
            <div className="sidepanel__empty-copy">
              <span className="sidepanel__eyebrow">SMART TRANSLATION</span>
              <h2>读懂每一篇英文文章</h2>
              <p>智能提取正文与图片，实时生成结构清晰的中文 Markdown。</p>
            </div>
            <button
              className="sidepanel__primary-action sidepanel__primary-action--large"
              disabled={isRestarting}
              onClick={() => void handleRestart()}
              type="button"
            >
              <span>{isRestarting ? '正在启动…' : '翻译当前页面'}</span>
              {isRestarting ? <span aria-hidden="true" className="sidepanel__button-spinner" /> : <ArrowIcon />}
            </button>
            <p className="sidepanel__privacy-note">仅处理当前文章，译文保存在本地</p>
            {restartError && <p className="sidepanel__inline-error" role="alert">{restartError}</p>}
          </section>
        ) : (
          <>
            <section aria-label="文章摘要" className="sidepanel__article-summary">
              <span className="sidepanel__eyebrow">
                {isCompleted ? 'TRANSLATED ARTICLE' : viewModel.state === 'failed' ? 'TRANSLATION STATUS' : 'CURRENT ARTICLE'}
              </span>
              <h2>{viewModel.title ?? (viewModel.state === 'failed' ? '翻译未完成' : '正在识别当前文章')}</h2>
              {(viewModel.author || viewModel.hostname) && (
                <div className="sidepanel__article-meta">
                  {viewModel.author && <span className="sidepanel__author">{viewModel.author}</span>}
                  {viewModel.hostname && <span className="sidepanel__hostname">{viewModel.hostname}</span>}
                </div>
              )}
            </section>

            <section aria-label="文章操作" className="sidepanel__actions">
              {isInProgress && translationState.session && (
                <button
                  className="sidepanel__secondary-action"
                  onClick={() => requestTranslationCancellation(translationState.session!.sessionId)}
                  type="button"
                >
                  <StopIcon />
                  <span>取消翻译</span>
                </button>
              )}
              {isCompleted && (
                <>
                  <button
                    className="sidepanel__secondary-action"
                    disabled={isRestarting}
                    onClick={() => void handleRestart()}
                    type="button"
                  >
                    <RefreshIcon />
                    <span>{isRestarting ? '正在启动…' : '重新翻译'}</span>
                  </button>
                  <button className="sidepanel__primary-action" onClick={handleDownload} type="button">
                    <DownloadIcon />
                    <span>下载 .md</span>
                  </button>
                </>
              )}
              {viewModel.state === 'failed' && (
                <button
                  className="sidepanel__primary-action"
                  disabled={isRestarting}
                  onClick={() => void handleRestart()}
                  type="button"
                >
                  <RefreshIcon />
                  <span>{isRestarting ? '正在启动…' : '重新尝试'}</span>
                </button>
              )}
            </section>

            <section aria-label="译文内容" className="sidepanel__content">
              {viewModel.state === 'extracting' && (
                <div className="sidepanel__loading" role="status">
                  <span aria-hidden="true" className="sidepanel__loading-ring" />
                  <div>
                    <h3>正在解析文章</h3>
                    <p>识别正文结构、作者与图片…</p>
                  </div>
                </div>
              )}
              {(viewModel.state === 'streaming' || viewModel.state === 'completed') && (
                <article className="sidepanel__markdown-card">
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
                </article>
              )}
              {viewModel.state === 'failed' && (
                <div className="sidepanel__error-card" role="alert">
                  <span aria-hidden="true" className="sidepanel__error-icon">!</span>
                  <div>
                    <h3>这次没有完成翻译</h3>
                    <p>{viewModel.errorText}</p>
                  </div>
                </div>
              )}
              {restartError && <p className="sidepanel__inline-error" role="alert">{restartError}</p>}
              {isCompleted && downloadError && <p className="sidepanel__inline-error" role="alert">{downloadError}</p>}
            </section>
          </>
        )}
      </div>

      <footer className="sidepanel__status" role="status">
        <span
          aria-hidden="true"
          className={`sidepanel__status-indicator sidepanel__status-indicator--${viewModel.state}`}
        />
        <span className="sidepanel__status-text">{viewModel.statusText}</span>
        {isCompleted && <span className="sidepanel__saved-label">已保存到本地</span>}
      </footer>
    </main>
  );
}
