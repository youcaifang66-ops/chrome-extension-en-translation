import type { ExtensionMessage } from '../shared';

export type PopupPageState =
  | { kind: 'loading' }
  | { kind: 'supported'; hostname: string; tabId: number }
  | { kind: 'unsupported' };

export function getPopupPageState(
  tab: Pick<chrome.tabs.Tab, 'id' | 'url'> | undefined,
): PopupPageState {
  if (tab?.id === undefined || tab.url === undefined) {
    return { kind: 'unsupported' };
  }

  try {
    const url = new URL(tab.url);

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return { kind: 'unsupported' };
    }

    return {
      kind: 'supported',
      hostname: url.hostname,
      tabId: tab.id,
    };
  } catch {
    return { kind: 'unsupported' };
  }
}

export async function openTranslationSidePanel(tabId: number): Promise<void> {
  await chrome.sidePanel.open({ tabId });

  const message: ExtensionMessage = {
    type: 'translation/start',
    payload: { tabId },
  };

  await chrome.runtime.sendMessage(message).catch(() => undefined);
}
