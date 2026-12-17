import React from 'react';
import ReactDOM from 'react-dom/client';
import { createShadowRootUi } from 'wxt/utils/content-script-ui/shadow-root';
import { defineContentScript } from 'wxt/utils/define-content-script';
import '@/assets/tailwind.css';

/**
 * M0 minimal Shadow DOM shell.
 * Verifies WXT `cssInjectionMode: 'ui'` + `createShadowRootUi` style isolation pipeline.
 * Feature UI (selection toolbar & workbench drawer) will be built in M2.
 */
function ShadowRootShell() {
  return (
    <div
      data-wsw-root="true"
      data-wsw-theme="light"
      className="pointer-events-none fixed inset-0 z-[2147483647] font-sans text-slate-900 antialiased"
    />
  );
}

export default defineContentScript({
  matches: ['https://*/*', 'http://*/*'],
  cssInjectionMode: 'ui',
  async main(ctx) {
    const ui = await createShadowRootUi(ctx, {
      name: 'web-study-workbench-ui',
      position: 'overlay',
      anchor: 'body',
      onMount(container) {
        const appRoot = document.createElement('div');
        container.append(appRoot);
        const root = ReactDOM.createRoot(appRoot);
        root.render(
          <React.StrictMode>
            <ShadowRootShell />
          </React.StrictMode>,
        );
        return root;
      },
      onRemove(root) {
        root?.unmount();
      },
    });

    ui.mount();
  },
});
