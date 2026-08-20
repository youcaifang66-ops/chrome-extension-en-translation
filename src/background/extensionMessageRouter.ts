import { parseExtensionMessage, type ExtensionMessage } from '../shared';
import type { RestoredTranslationState } from './translationSessionCoordinator';

export interface TranslationSessionController {
  start(tabId: number): Promise<void>;
  cancel(sessionId: string): Promise<void>;
  restoreState(): Promise<RestoredTranslationState>;
}

export type MessageResponseSender = (response: ExtensionMessage) => void;

export function routeExtensionMessage(
  controller: TranslationSessionController,
  message: unknown,
  sendResponse: MessageResponseSender,
): boolean {
  let parsed: ExtensionMessage;
  try {
    parsed = parseExtensionMessage(message);
  } catch {
    return false;
  }

  if (parsed.type === 'translation/start') {
    void controller.start(parsed.payload.tabId);
    return false;
  }

  if (parsed.type === 'translation/cancel') {
    void controller.cancel(parsed.payload.sessionId);
    return false;
  }

  if (parsed.type === 'translation/read-state') {
    void controller.restoreState().then((state) => {
      sendResponse({ type: 'translation/state', payload: state });
    });
    return true;
  }

  if (parsed.type === 'translation/read-latest') {
    void controller.restoreState().then(({ result }) => {
      sendResponse({ type: 'translation/latest', payload: { result } });
    });
    return true;
  }

  return false;
}
