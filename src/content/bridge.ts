import { extractCurrentPage } from './index';
import { parseExtensionMessage } from '../shared/messages';

const bridgeKey = '__enTranslateExtractionBridgeInstalled__';
const bridgeScope = globalThis as typeof globalThis & Record<string, boolean | undefined>;

if (!bridgeScope[bridgeKey]) {
  bridgeScope[bridgeKey] = true;

  chrome.runtime.onMessage.addListener((message: unknown) => {
    const parsed = parseExtensionMessage(message);
    if (parsed.type !== 'extraction/start') {
      return undefined;
    }

    const result = extractCurrentPage();
    return result.ok
      ? { ok: true, article: result.article }
      : { ok: false, reason: result.reason };
  });
}
