import { describe, expect, it } from 'vitest';

import { getPopupPageState } from '../../src/popup/popupState';

describe('getPopupPageState', () => {
  it('accepts an active HTTP(S) tab and exposes its hostname', () => {
    expect(
      getPopupPageState({
        id: 7,
        url: 'https://www.example.com/articles/translation',
      }),
    ).toEqual({
      kind: 'supported',
      hostname: 'www.example.com',
      tabId: 7,
    });
  });

  it('rejects Chrome internal pages and tabs without an address', () => {
    expect(getPopupPageState({ id: 7, url: 'chrome://extensions/' })).toEqual({
      kind: 'unsupported',
    });
    expect(getPopupPageState({ id: 7, url: undefined })).toEqual({ kind: 'unsupported' });
  });
});
