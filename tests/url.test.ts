import { describe, expect, it } from 'vitest';
import {
  isSupportedPageUrl,
  isTrackingParam,
  normalizeUrl,
} from '@/core/url';

describe('core/url', () => {
  it('strips hash fragments and common tracking params (utm_*, spm, fbclid, gclid, etc.)', () => {
    const raw =
      'https://docs.example.com/guide/intro?utm_source=twitter&UTM_MEDIUM=social&spm=a1z09.1&fbclid=abc123&gclid=xyz&ref=home#section-2';
    expect(normalizeUrl(raw)).toBe('https://docs.example.com/guide/intro');
  });

  it('preserves meaningful query params and sorts them deterministically', () => {
    const a = 'https://example.com/watch?v=dQw4w9WgXcQ&t=42&utm_campaign=launch#top';
    const b = 'https://example.com/watch?t=42&si=track123&v=dQw4w9WgXcQ';
    expect(normalizeUrl(a)).toBe('https://example.com/watch?t=42&v=dQw4w9WgXcQ');
    expect(normalizeUrl(a)).toBe(normalizeUrl(b));
  });

  it('handles duplicate query keys and Unicode/CJK parameters deterministically', () => {
    const raw =
      'https://example.com/search?tag=vite&tag=react&q=%E5%AD%A6%E4%B9%A0&vd_source=999';
    expect(normalizeUrl(raw)).toBe(
      'https://example.com/search?q=%E5%AD%A6%E4%B9%A0&tag=react&tag=vite',
    );
  });

  it('normalizes scheme/host casing, default ports, and non-root trailing slashes', () => {
    expect(normalizeUrl('HTTPS://Example.COM:443/docs/api///')).toBe(
      'https://example.com/docs/api',
    );
    expect(normalizeUrl('http://LOCALHOST:80/')).toBe('http://localhost/');
    expect(normalizeUrl('http://localhost:8080/notes/')).toBe(
      'http://localhost:8080/notes',
    );
  });

  it('handles empty and malformed URLs gracefully without throwing', () => {
    expect(normalizeUrl('')).toBe('');
    expect(normalizeUrl('   ')).toBe('');
    expect(normalizeUrl('relative/path#anchor')).toBe('relative/path');
  });

  it('identifies tracking parameters case-insensitively and checks supported protocols', () => {
    expect(isTrackingParam('utm_content')).toBe(true);
    expect(isTrackingParam('UTM_ID')).toBe(true);
    expect(isTrackingParam('spm')).toBe(true);
    expect(isTrackingParam('page')).toBe(false);

    expect(isSupportedPageUrl('https://github.com/wxt-dev/wxt')).toBe(true);
    expect(isSupportedPageUrl('http://localhost:3000/docs')).toBe(true);
    expect(isSupportedPageUrl('chrome://extensions')).toBe(false);
    expect(isSupportedPageUrl('about:debugging')).toBe(false);
    expect(isSupportedPageUrl('not-a-url')).toBe(false);
  });
});
