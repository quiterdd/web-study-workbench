import { describe, expect, it } from 'vitest';
import {
  computeFloatingPosition,
  isCompactTouchViewport,
} from '@/entrypoints/content/positioning';

describe('entrypoints/content/positioning', () => {
  it('places floating toolbar above selection when space allows and clamps horizontal edges', () => {
    const pos = computeFloatingPosition(
      { top: 200, left: 400, bottom: 224, right: 520, width: 120, height: 24 },
      { width: 312, height: 48 },
      { width: 1280, height: 800 },
      { preferredPlacement: 'top', gap: 10, margin: 12 },
    );

    expect(pos.placement).toBe('top');
    expect(pos.top).toBe(200 - 48 - 10);
    expect(pos.left).toBe(460 - 156);
  });

  it('flips below selection when selection is too close to the top viewport edge', () => {
    const pos = computeFloatingPosition(
      { top: 20, left: 10, bottom: 42, right: 90, width: 80, height: 22 },
      { width: 312, height: 48 },
      { width: 1280, height: 800 },
      { preferredPlacement: 'top', gap: 10, margin: 12 },
    );

    expect(pos.placement).toBe('bottom');
    expect(pos.top).toBe(42 + 10);
    // Clamped to left margin so it never overflows left edge
    expect(pos.left).toBe(12);
  });

  it('clamps right edge and bottom edge on tight viewports', () => {
    const pos = computeFloatingPosition(
      { top: 740, left: 1200, bottom: 764, right: 1270, width: 70, height: 24 },
      { width: 320, height: 260 },
      { width: 1280, height: 800 },
      { preferredPlacement: 'bottom', gap: 10, margin: 12 },
    );

    expect(pos.placement).toBe('top');
    expect(pos.left).toBe(1280 - 320 - 12);
    expect(pos.top).toBeLessThanOrEqual(800 - 260 - 12);
  });

  it('detects mobile/touch viewports via width breakpoint or coarse pointer', () => {
    expect(isCompactTouchViewport(390, false)).toBe(true);
    expect(isCompactTouchViewport(1024, true)).toBe(true);
    expect(isCompactTouchViewport(1280, false)).toBe(false);
  });
});
