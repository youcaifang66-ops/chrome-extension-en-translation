import { describe, expect, it } from 'vitest';

import manifest from '../../src/manifest';

describe('extension toolbar entry', () => {
  it('opens the full-height side panel instead of an action popup', async () => {
    if (typeof manifest === 'function') {
      throw new Error('Expected this project to use a static extension manifest.');
    }

    const resolvedManifest = await manifest;
    expect(resolvedManifest.action).toEqual({ default_title: '打开 EN Translate' });
    expect(resolvedManifest.side_panel).toEqual({ default_path: 'src/sidepanel/index.html' });
    expect(resolvedManifest.host_permissions).toEqual(['http://*/*', 'https://*/*']);
  });
});
