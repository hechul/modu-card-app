import { defineConfig } from '@apps-in-toss/web-framework/config';

// The console controls the SDK display name. Use the same label in the web UI.
export const displayName = '모두의카드 계산기';

export default defineConfig({
  appName: 'modu-card-app',
  permissions: [],
  webBundleDir: 'dist',
});
