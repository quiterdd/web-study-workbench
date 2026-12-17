import React from 'react';
import ReactDOM from 'react-dom/client';
import { createShadowRootUi } from 'wxt/utils/content-script-ui/shadow-root';
import { defineContentScript } from 'wxt/utils/define-content-script';
import '@/assets/tailwind.css';
import { ContentApp } from './App';

export default defineContentScript({
  matches: ['https://*/*', 'http://*/*'],
  cssInjectionMode: 'ui',
  async main(ctx) {
    const ui = await createShadowRootUi(ctx, {
      name: 'web-study-workbench-ui',
      position: 'overlay',
      anchor: 'body',
      onMount(container, _shadow, shadowHost) {
        const appRoot = document.createElement('div');
        container.append(appRoot);
        const root = ReactDOM.createRoot(appRoot);
        root.render(
          <React.StrictMode>
            <ContentApp shadowHost={shadowHost} />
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
