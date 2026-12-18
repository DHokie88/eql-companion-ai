/** Checked at entry and at every await boundary; the production entry checks before importing the app module. */
export function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
}