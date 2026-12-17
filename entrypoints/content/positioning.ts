export interface ViewportRect {
  top: number;
  left: number;
  bottom: number;
  right: number;
  width: number;
  height: number;
}

export interface FloatingSize {
  width: number;
  height: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export interface FloatingPosition {
  top: number;
  left: number;
  placement: 'top' | 'bottom';
}

export const MOBILE_BREAKPOINT_PX = 640;

/**
 * Determines whether the current environment should use mobile/touch-optimized layout
 * (bottom safe-area toolbar & bottom sheet drawer).
 */
export function isCompactTouchViewport(
  viewportWidth: number,
  coarsePointer = false,
): boolean {
  return viewportWidth < MOBILE_BREAKPOINT_PX || coarsePointer;
}

/**
 * Computes a viewport-clamped floating position above or below an anchor rect.
 * Prevents the toolbar or popover from overflowing any screen edge.
 */
export function computeFloatingPosition(
  anchorRect: ViewportRect,
  floatingSize: FloatingSize,
  viewport: ViewportSize,
  options: {
    preferredPlacement?: 'top' | 'bottom';
    gap?: number;
    margin?: number;
  } = {},
): FloatingPosition {
  const preferred = options.preferredPlacement ?? 'top';
  const gap = options.gap ?? 10;
  const margin = options.margin ?? 12;

  const centerX = anchorRect.left + anchorRect.width / 2;
  const maxLeft = Math.max(margin, viewport.width - floatingSize.width - margin);
  const left = Math.min(
    Math.max(margin, centerX - floatingSize.width / 2),
    maxLeft,
  );

  const spaceAbove = anchorRect.top - margin;
  const spaceBelow = viewport.height - anchorRect.bottom - margin;

  let placement: 'top' | 'bottom' = preferred;
  if (preferred === 'top' && spaceAbove < floatingSize.height + gap) {
    placement = spaceBelow >= spaceAbove ? 'bottom' : 'top';
  } else if (preferred === 'bottom' && spaceBelow < floatingSize.height + gap) {
    placement = spaceAbove >= spaceBelow ? 'top' : 'bottom';
  }

  const rawTop =
    placement === 'top'
      ? anchorRect.top - floatingSize.height - gap
      : anchorRect.bottom + gap;

  const maxTop = Math.max(margin, viewport.height - floatingSize.height - margin);
  const top = Math.min(Math.max(margin, rawTop), maxTop);

  return {
    top: Math.round(top),
    left: Math.round(left),
    placement,
  };
}
