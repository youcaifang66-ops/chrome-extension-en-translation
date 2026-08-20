import { useEffect, useState } from 'react';

import {
  getPopupPageState,
  openTranslationSidePanel,
  type PopupPageState,
} from './popupState';

export function PopupApp() {
  const [pageState, setPageState] = useState<PopupPageState>({ kind: 'loading' });
  const [isOpening, setIsOpening] = useState(false);
  const [openError, setOpenError] = useState(false);

  useEffect(() => {
    void chrome.tabs
      .query({ active: true, currentWindow: true })
      .then(([tab]) => setPageState(getPopupPageState(tab)))
      .catch(() => setPageState({ kind: 'unsupported' }));
  }, []);

  async function handleTranslate(): Promise<void> {
    if (pageState.kind !== 'supported') {
      return;
    }

    setIsOpening(true);
    setOpenError(false);

    try {
      await openTranslationSidePanel(pageState.tabId);
      window.close();
    } catch {
      setOpenError(true);
      setIsOpening(false);
    }
  }

  return (
    <main className="popup">
      <header className="popup__header">
        <h1>EN Translate</h1>
        <p>将当前英文文章翻译为中文</p>
      </header>

      {pageState.kind === 'loading' && (
        <p className="popup__status" role="status">
          正在读取当前页面…
        </p>
      )}

      {pageState.kind === 'supported' && (
        <>
          <section aria-label="当前页面" className="popup__page">
            <span className="popup__label">当前页面</span>
            <strong>{pageState.hostname}</strong>
          </section>
          {openError && (
            <p className="popup__error" role="alert">
              无法打开翻译侧栏，请重试。
            </p>
          )}
          <button
            className="popup__primary-action"
            disabled={isOpening}
            onClick={() => void handleTranslate()}
            type="button"
          >
            {isOpening ? '正在打开翻译…' : '翻译当前页面'}
          </button>
        </>
      )}

      {pageState.kind === 'unsupported' && (
        <section className="popup__unsupported" role="status">
          <p>当前页面暂不支持翻译</p>
          <span>请打开一个英文网页文章后重试。</span>
          <button onClick={() => window.close()} type="button">
            关闭
          </button>
        </section>
      )}
    </main>
  );
}
