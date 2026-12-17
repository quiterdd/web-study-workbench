import { describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  NOTE_STATUS_VALUES,
  STORAGE_KEYS,
  type StudyNote,
} from '@/types';

describe('M0 test harness & core schema guardrail', () => {
  it('runs in happy-dom environment with Shadow DOM support', () => {
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<span data-wsw="ok">isolated</span>';

    expect(shadow.querySelector('[data-wsw="ok"]')?.textContent).toBe('isolated');
  });

  it('defines all four study note lifecycle statuses and core StudyNote shape', () => {
    expect(NOTE_STATUS_VALUES).toEqual([
      'highlight',
      'question',
      'deep_dive',
      'resolved',
    ]);

    const sample: StudyNote = {
      id: '00000000-0000-4000-8000-000000000001',
      url: 'https://example.com/article',
      pageTitle: 'Example Article',
      anchor: {
        quote: 'local-first workbench',
        prefix: 'Build a ',
        suffix: ' for web study.',
        startOffset: 8,
      },
      status: 'highlight',
      comment: 'Key architectural principle',
      tags: ['architecture'],
      ankiCard: {
        front: 'What is Local-First?',
        back: 'Data is stored locally first with optional sync.',
      },
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
      deleted: false,
    };

    expect(sample.deleted).toBe(false);
    expect(STORAGE_KEYS.pageNotesPrefix).toBe('wsw:page:');
  });

  it('provides mocked browser.storage.local via wxt/testing/fake-browser', async () => {
    fakeBrowser.reset();
    await fakeBrowser.storage.local.set({ 'wsw:smoke': true });
    const result = await fakeBrowser.storage.local.get('wsw:smoke');

    expect(result['wsw:smoke']).toBe(true);
  });
});
