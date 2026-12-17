import { useEffect, useRef, useState, type JSX, type RefObject } from 'react'
import { Box, ButtonBase, IconButton } from '@mui/material'
import { alpha } from '@mui/material/styles'
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward'
import type { OracleChatMessage } from '@shared/oracleChat'
import { clampScrollTop, isAtBottom, scrollProgress, tickTops, thumbGeometry, visibleRatio } from './threadTrackerMath'

const TRACK_TOP = 4
const TRACK_BOTTOM = 30
const AT_BOTTOM_PX = 24
// Pinned to the pane's right edge, OUTSIDE the content column, just inside the flush scrollbar:
// 12px of clearance to the edge, a 14px rail, hairline ticks (owner, 2026-12-17 - the Hermes
// placement: "See how the ticker is out there as well? And little ticks not monster ticks").
const RAIL_WIDTH = 14
const RAIL_RIGHT = 12

interface ThreadMetrics {
  progress: number
  atBottom: boolean
  overflowing: boolean
  ratio: number
}

/**
 * Reads the list's scroll state - rAF-coalesced, passive, and ONLY about this list: a scroll
 * listener plus a ResizeObserver (content grows, the window resizes). No ancestor is read or
 * written; the tracker is a passenger on the thread, never a driver of the shell (the owner's
 * whole-screen-scroll report, 2026-12-17, is why that line matters).
 */
function useThreadMetrics(listRef: RefObject<HTMLDivElement | null>, count: number): ThreadMetrics {
  const [metrics, setMetrics] = useState<ThreadMetrics>({ progress: 1, atBottom: true, overflowing: false, ratio: 1 })
  useEffect(() => {
    const el = listRef.current
    if (!el) return
    let frame = 0
    const read = (): void => {
      frame = 0
      setMetrics({
        progress: scrollProgress(el.scrollTop, el.scrollHeight, el.clientHeight),
        atBottom: isAtBottom(el.scrollTop, el.scrollHeight, el.clientHeight, AT_BOTTOM_PX),
        overflowing: el.scrollHeight - el.clientHeight > 8,
        ratio: visibleRatio(el.scrollHeight, el.clientHeight)
      })
    }
    const schedule = (): void => { if (!frame) frame = requestAnimationFrame(read) }
    el.addEventListener('scroll', schedule, { passive: true })
    const observer = new ResizeObserver(schedule)
    observer.observe(el)
    schedule()
    return () => {
      el.removeEventListener('scroll', schedule)
      observer.disconnect()
      if (frame) cancelAnimationFrame(frame)
    }
  }, [listRef, count])
  return metrics
}

/**
 * The thread tracker bar (owner request, 2026-12-17 - "a progress / thread tracker bar like you
 * have"): a slim ruler pinned to the pane's RIGHT EDGE - outside the content column, just inside
 * the flush scrollbar - one tick per message (yours wider than the answers'), a thumb showing
 * where the viewport sits, a faint accent at the base, and a jump-to-latest pill whenever the
 * thread has moved away from it. Ticks jump through the list's OWN scrollTo; the ticks only exist
 * once the thread actually overflows, so short threads stay clean. The whole rail is hairline
 * marks now - "little ticks not monster ticks" (owner, 2026-12-17, pointing at the Hermes app).
 */
export function ThreadTracker({ listRef, messages }: { listRef: RefObject<HTMLDivElement | null>; messages: OracleChatMessage[] }): JSX.Element | null {
  const metrics = useThreadMetrics(listRef, messages.length)
  const railRef = useRef<HTMLDivElement>(null)
  const [railH, setRailH] = useState(0)
  useEffect(() => {
    const el = railRef.current
    if (!el) return
    const observer = new ResizeObserver(entries => setRailH(entries[0].contentRect.height))
    observer.observe(el)
    return () => observer.disconnect()
  }, [metrics.overflowing])
  // The rail ALWAYS renders - empty when the thread fits. It is absolutely positioned at the pane
  // edge and pointer-transparent, so an empty rail costs nothing and the wheel passes through it.
  const showTracker = metrics.overflowing && messages.length > 0
  const count = messages.length
  const trackH = Math.max(0, railH - TRACK_TOP - TRACK_BOTTOM)
  const tops = tickTops(count, trackH)
  const thumb = thumbGeometry(metrics.progress, metrics.ratio, trackH)
  const jumpTo = (index: number): void => {
    const list = listRef.current
    const el = list?.querySelector<HTMLElement>(`[data-msg-index="${index}"]`)
    if (!list || !el) return
    list.scrollTo({ top: clampScrollTop(el.offsetTop - 12, list.scrollHeight - list.clientHeight), behavior: 'smooth' })
  }
  return <Box ref={railRef} sx={{ position: 'absolute', top: 0, bottom: 0, right: RAIL_RIGHT, width: RAIL_WIDTH, pointerEvents: 'none' }} data-testid="oracle-thread-tracker">
    {showTracker && <>
      <Box sx={{ position: 'absolute', top: TRACK_TOP, bottom: TRACK_BOTTOM, left: '50%', width: '1px', transform: 'translateX(-50%)', bgcolor: 'divider', opacity: 0.35 }} />
      {railH > 0 && messages.map((m, i) => <ButtonBase key={m.id} onClick={() => jumpTo(i)} data-testid="oracle-tracker-tick"
        aria-label={`Jump to message ${i + 1} of ${count}: ${m.role === 'user' ? 'your question' : 'assistant answer'}`}
        title={`${m.role === 'user' ? 'You' : 'Oracle'} - message ${i + 1} of ${count}`}
        sx={{
          pointerEvents: 'auto',
          position: 'absolute', left: '50%', top: TRACK_TOP + (tops[i] ?? 0), transform: 'translate(-50%, -50%)',
          width: m.role === 'user' ? 6 : 4, height: 2, borderRadius: 1,
          bgcolor: (theme) => alpha(theme.palette.primary.main, m.role === 'user' ? 0.3 : 0.12),
          transition: 'width 120ms ease, background-color 120ms ease',
          '&:hover': { bgcolor: (theme) => alpha(theme.palette.primary.main, 0.7), width: 8 }
        }} />)}
      {railH > 0 && <Box sx={{ position: 'absolute', left: 0, top: TRACK_TOP + thumb.top, width: 2, height: thumb.height, borderRadius: 2, bgcolor: (theme) => alpha(theme.palette.primary.main, 0.35) }} data-testid="oracle-tracker-position" />}
      <Box sx={{ position: 'absolute', left: 4, right: 4, bottom: 2, height: 2, borderRadius: 1, bgcolor: (theme) => alpha(theme.palette.primary.main, metrics.atBottom ? 0.35 : 0.12) }} data-testid="oracle-tracker-base" />
      {!metrics.atBottom && <IconButton size="small" onClick={() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })}
        aria-label="Jump to latest" title="Jump to latest" data-testid="oracle-scroll-bottom"
        sx={{ pointerEvents: 'auto', position: 'absolute', bottom: 0, left: '50%', transform: 'translateX(-50%)', p: 0.5, bgcolor: (theme) => alpha(theme.palette.primary.main, 0.15), color: (theme) => alpha(theme.palette.primary.main, 0.9), '&:hover': { bgcolor: (theme) => alpha(theme.palette.primary.main, 0.3) } }}>
        <ArrowDownwardIcon fontSize="small" />
      </IconButton>}
    </>}
  </Box>
}
