import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  manifest: ({ browser }) => ({
    name: 'Web Study Workbench',
    description:
      'Local-first cross-platform web study workbench with learning status workflow, optional WebDAV sync, Anki review loop, and optional BYOK AI tutor.',
    permissions: ['storage', 'unlimitedStorage', 'activeTab'],
    host_permissions: ['https://*/*', 'http://*/*'],
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: 'web-study-workbench@wsw.dev',
              strict_min_version: '121.0',
              data_collection_permissions: {
                required: ['none'],
              },
            },
            gecko_android: {
              strict_min_version: '121.0',
            },
          },
        }
      : {}),
  }),
});
