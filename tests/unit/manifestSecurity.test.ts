import { describe, expect, it } from 'vitest';

import {
  EXTENSION_PAGE_CSP,
  EXTENSION_PERMISSIONS,
  EXTENSION_HOST_PERMISSIONS,
} from '../../src/manifest/security';

describe('extension security baseline', () => {
  it('keeps the extension CSP self-contained and permissions minimal', () => {
    expect(EXTENSION_PAGE_CSP).toBe("script-src 'self'; object-src 'self';");
    expect(EXTENSION_PERMISSIONS).toEqual(['scripting', 'storage', 'sidePanel']);
    expect(EXTENSION_HOST_PERMISSIONS).toEqual(['http://*/*', 'https://*/*']);
  });
});
