import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  requestTranslationForActiveTab,
  updateFromMessage,
  type TranslationViewState,
} from '../../src/sidepanel/useTranslationState';
import { createUserFacingError, type LatestTranslation, type TranslationSession } from '../../src/shared';

const session: TranslationSession = {
  sessionId: 'session-1',
  tabId: 7,
  status: 'extracting',
  accumulatedMarkdown: '',
  startedAt: '2026-08-21T08:00:00.000Z',
  updatedAt: '2026-08-21T08:00:00.000Z',
};

const result: LatestTranslation = {
  formatVersion: 1,
  title: '旧译文',
  author: 'Jane Doe',
  sourceUrl: 'https://example.com/old',
  translatedMarkdown: '# 旧译文\n\n> **作者**: Jane Doe\n> **原文链接**：https://example.com/old\n\n正文',
  completedAt: '2026-08-21T07:00:00.000Z',
  status: 'completed',
};

const emptyState: TranslationViewState = { session: null, result: null, error: null };

describe('translation side panel state updates', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('hydrates a newly started session before incremental events arrive', () => {
    const hydrated = updateFromMessage(emptyState, {
      type: 'translation/state',
      payload: { session, result },
    });

    expect(hydrated).toEqual({ session, result, error: null });
  });

  it('does not let a stale empty restore response erase an active session', () => {
    const activeState: TranslationViewState = { session, result, error: null };
    const updated = updateFromMessage(activeState, {
      type: 'translation/state',
      payload: { session: null, result: null },
    });

    expect(updated).toEqual(activeState);
  });

  it('returns to the latest result after cancellation', () => {
    const activeState: TranslationViewState = { session, result, error: null };
    const updated = updateFromMessage(activeState, {
      type: 'translation/failed',
      payload: {
        sessionId: session.sessionId,
        error: createUserFacingError('translation-cancelled'),
      },
    });

    expect(updated).toEqual({ session: null, result, error: null });
  });

  it('starts a new translation for the active browser tab', async () => {
    const sendMessage = vi.fn<() => Promise<void>>().mockResolvedValue();
    vi.stubGlobal('chrome', {
      tabs: { query: vi.fn().mockResolvedValue([{ id: 42 }]) },
      runtime: { sendMessage },
    });

    await requestTranslationForActiveTab();

    expect(sendMessage).toHaveBeenCalledWith({
      type: 'translation/start',
      payload: { tabId: 42 },
    });
  });

  it('rejects restart when there is no active browser tab', async () => {
    vi.stubGlobal('chrome', {
      tabs: { query: vi.fn().mockResolvedValue([]) },
      runtime: { sendMessage: vi.fn() },
    });

    await expect(requestTranslationForActiveTab()).rejects.toThrow('No active browser tab');
  });
});
