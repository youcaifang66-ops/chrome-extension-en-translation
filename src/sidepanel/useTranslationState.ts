import { useEffect, useState } from 'react';

import {
  parseExtensionMessage,
  type LatestTranslation,
  type TranslationSession,
  type UserFacingError,
} from '../shared';

export interface TranslationViewState {
  session: TranslationSession | null;
  result: LatestTranslation | null;
  error: UserFacingError | null;
}

const initialState: TranslationViewState = { session: null, result: null, error: null };

export function updateFromMessage(current: TranslationViewState, message: unknown): TranslationViewState {
  const parsed = parseExtensionMessage(message);

  switch (parsed.type) {
    case 'translation/state': {
      if (current.session && !parsed.payload.session) {
        return {
          ...current,
          result: parsed.payload.result ?? current.result,
        };
      }

      return { session: parsed.payload.session, result: parsed.payload.result, error: parsed.payload.session?.error ?? null };
    }
    case 'translation/latest':
      return { ...current, result: parsed.payload.result };
    case 'extraction/progress':
      return {
        ...current,
        error: null,
        session: current.session && current.session.sessionId === parsed.payload.sessionId
          ? { ...current.session, status: 'extracting' }
          : current.session,
      };
    case 'extraction/completed':
      return {
        ...current,
        session: current.session && current.session.sessionId === parsed.payload.sessionId
          ? { ...current.session, article: parsed.payload.article, status: 'translating' }
          : current.session,
      };
    case 'translation/started':
      return {
        ...current,
        session: current.session && current.session.sessionId === parsed.payload.sessionId
          ? { ...current.session, status: 'translating' }
          : current.session,
      };
    case 'translation/delta':
      return {
        ...current,
        session: current.session && current.session.sessionId === parsed.payload.sessionId
          ? {
              ...current.session,
              status: 'streaming',
              accumulatedMarkdown: `${current.session.accumulatedMarkdown}${parsed.payload.delta}`,
            }
          : current.session,
      };
    case 'translation/completed':
      return { session: null, result: parsed.payload.result, error: null };
    case 'translation/failed':
      if (parsed.payload.error.code === 'translation-cancelled') {
        return { session: null, result: current.result, error: null };
      }

      return {
        ...current,
        error: parsed.payload.error,
        session: current.session && current.session.sessionId === parsed.payload.sessionId
          ? { ...current.session, status: 'failed', error: parsed.payload.error }
          : current.session,
      };
    default:
      return current;
  }
}

export function useTranslationState(): TranslationViewState {
  const [state, setState] = useState<TranslationViewState>(initialState);

  useEffect(() => {
    const listener = (message: unknown): void => {
      try {
        setState((current) => updateFromMessage(current, message));
      } catch {
        // Ignore messages that are not part of the extension contract.
      }
    };
    chrome.runtime.onMessage.addListener(listener);

    void chrome.runtime
      .sendMessage({ type: 'translation/read-state', payload: {} })
      .then((message) => setState((current) => updateFromMessage(current, message)))
      .catch(() => undefined);

    return () => chrome.runtime.onMessage.removeListener(listener);
  }, []);

  return state;
}

export function requestTranslationCancellation(sessionId: string): void {
  void chrome.runtime.sendMessage({ type: 'translation/cancel', payload: { sessionId } }).catch(() => undefined);
}

export async function requestTranslationForActiveTab(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) {
    throw new Error('No active browser tab is available.');
  }

  await chrome.runtime.sendMessage({ type: 'translation/start', payload: { tabId: tab.id } });
}
