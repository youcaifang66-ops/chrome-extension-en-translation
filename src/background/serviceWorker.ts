import type { ExtensionMessage } from '../shared';
import { createChromeContentExtractor, createChromeStore } from './chromeAdapters';
import { routeExtensionMessage } from './extensionMessageRouter';
import { createTranslationGatewayClient } from './translationGatewayClient';
import { TranslationSessionCoordinator } from './translationSessionCoordinator';

const coordinator = new TranslationSessionCoordinator({
  contentExtractor: createChromeContentExtractor(),
  gatewayClient: createTranslationGatewayClient(),
  localStore: createChromeStore('local'),
  sessionStore: createChromeStore('session'),
  broadcast(message: ExtensionMessage) {
    void chrome.runtime.sendMessage(message).catch(() => undefined);
  },
});

void chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch(() => undefined);

chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  return routeExtensionMessage(coordinator, message, sendResponse) || undefined;
});
