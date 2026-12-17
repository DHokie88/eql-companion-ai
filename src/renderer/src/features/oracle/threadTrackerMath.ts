/**
 * The thread tracker's pure math - positions and state read off a scroller's metrics, with no DOM
 * and no React, so every rule is pinned by tests/threadTracker.test.mts. (Owner feature request,
 * 2026-12-17: a progress / thread tracker bar like the Hermes app's.)
 */

/** How far through the thread the viewport is: 0 at the top, 1 at the bottom, 1 when it all fits. */
export function scrollProgress(scrollTop: number, scrollHeight: number, clientHeight: number): number {
  const max = scrollHeight - clientHeight
  if (max <= 0) return 1
  return Math.min(1, Math.max(0, scrollTop / max))
}

/** The viewport's share of the content - the tracker thumb's proportional height. */
export function visibleRatio(scrollHeight: number, clientHeight: number): number {
  if (scrollHeight <= 0) return 1
  return Math.min(1, clientHeight / scrollHeight)
}

/** True when the viewport sits within `thresholdPx` of the bottom - the "latest" state. */
export function isAtBottom(scrollTop: number, scrollHeight: number, clientHeight: number, thresholdPx = 24): boolean {
  return scrollHeight - clientHeight - scrollTop <= thresholdPx
}

/** Evenly spaced tick centers for `count` messages across `trackHeight` px - the ruler look. */
export function tickTops(count: number, trackHeight: number): number[] {
  if (count <= 0 || trackHeight <= 0) return []
  return Array.from({ length: count }, (_, i) => ((i + 0.5) / count) * trackHeight)
}

/** A jump target kept inside the scrollable range. */
export function clampScrollTop(target: number, maxScrollTop: number): number {
  return Math.min(Math.max(0, target), Math.max(0, maxScrollTop))
}

/** The thumb's pixel geometry: proportional height (floored), positioned by the progress. */
export function thumbGeometry(progress: number, ratio: number, trackHeight: number, minThumb = 10): { top: number; height: number } {
  const height = Math.min(trackHeight, Math.max(minThumb, trackHeight * ratio))
  const top = progress * (trackHeight - height)
  return { top, height }
}
