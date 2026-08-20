import { defineManifest } from '@crxjs/vite-plugin';

import {
  EXTENSION_PAGE_CSP,
  EXTENSION_PERMISSIONS,
  GATEWAY_HOST_PERMISSIONS,
} from './security';

export default defineManifest({
  manifest_version: 3,
  name: 'EN Translate',
  description: 'Translate the main content of the current English article into Chinese.',
  version: '0.1.0',
  action: {
    default_popup: 'src/popup/index.html',
  },
  background: {
    service_worker: 'src/background/serviceWorker.ts',
    type: 'module',
  },
  side_panel: {
    default_path: 'src/sidepanel/index.html',
  },
  content_security_policy: {
    extension_pages: EXTENSION_PAGE_CSP,
  },
  permissions: EXTENSION_PERMISSIONS,
  host_permissions: GATEWAY_HOST_PERMISSIONS,
});
