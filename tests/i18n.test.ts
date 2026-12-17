import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOCALE,
  I18N_DICTIONARIES,
  SUPPORTED_LOCALES,
  getStatusLabel,
  t,
  toggleLocaleValue,
} from '@/core/i18n';

describe('core/i18n', () => {
  it('maintains 100% key parity between zh-CN and en dictionaries', () => {
    const zhKeys = Object.keys(I18N_DICTIONARIES['zh-CN']).sort();
    const enKeys = Object.keys(I18N_DICTIONARIES.en).sort();

    expect(SUPPORTED_LOCALES).toEqual(['zh-CN', 'en']);
    expect(DEFAULT_LOCALE).toBe('zh-CN');
    expect(enKeys).toEqual(zhKeys);

    // Every value in both locales must be non-empty
    for (const key of zhKeys) {
      expect(I18N_DICTIONARIES['zh-CN'][key as keyof typeof I18N_DICTIONARIES['zh-CN']].trim().length).toBeGreaterThan(0);
      expect(I18N_DICTIONARIES.en[key as keyof typeof I18N_DICTIONARIES.en].trim().length).toBeGreaterThan(0);
    }
  });

  it('interpolates template variables and resolves localized learning status labels', () => {
    expect(t('zh-CN', 'drawer.batchClear', { count: 3 })).toBe('本页清障 (3)');
    expect(t('en', 'drawer.batchClear', { count: 3 })).toBe('Clear Qs (3)');

    expect(getStatusLabel('zh-CN', 'question')).toBe('疑问');
    expect(getStatusLabel('en', 'question')).toBe('Question');
    expect(getStatusLabel('en', 'deep_dive', true)).toBe('Dive');

    expect(toggleLocaleValue('zh-CN')).toBe('en');
    expect(toggleLocaleValue('en')).toBe('zh-CN');
  });
});
