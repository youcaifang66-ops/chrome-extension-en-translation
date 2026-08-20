import { describe, expect, it } from 'vitest';

import {
  EXTENSION_PAGE_CSP,
  EXTENSION_PERMISSIONS,
  GATEWAY_HOST_PERMISSIONS,
} from '../../src/manifest/security';

describe('extension security baseline', () => {
  it('keeps the extension CSP self-contained and permissions minimal', () => {
    expect(EXTENSION_PAGE_CSP).toBe("script-src 'self'; object-src 'self';");
    expect(EXTENSION_PERMISSIONS).toEqual(['activeTab', 'scripting', 'storage', 'sidePanel']);
    expect(GATEWAY_HOST_PERMISSIONS).toEqual(['http://127.0.0.1:8787/*']);
  });
});
