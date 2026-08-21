import { extractCurrentPage } from './index';
import { parseExtensionMessage } from '../shared/messages';

const handleExtractionMessage: Parameters<typeof chrome.runtime.onMessage.addListener>[0] = (
  message: unknown,
  _sender,
  sendResponse,
) => {
  let parsed;
  try {
    parsed = parseExtensionMessage(message);
  } catch {
    return false;
  }

  if (parsed.type === 'extraction/ping') {
    sendResponse({ ok: true });
    return false;
  }

  if (parsed.type !== 'extraction/start') {
    return false;
  }

  const result = extractCurrentPage();
  sendResponse(
    result.ok
      ? { ok: true, article: result.article }
      : { ok: false, reason: result.reason },
  );
  return false;
};

export function onExecute(): void {
  chrome.runtime.onMessage.removeListener(handleExtractionMessage);
  chrome.runtime.onMessage.addListener(handleExtractionMessage);
}
