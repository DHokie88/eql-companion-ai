import { useEffect, useRef, useState, type JSX, type RefObject } from 'react'
import { Box, ButtonBase, IconButton } from '@mui/material'
import { alpha } from '@mui/material/styles'
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward'
import type { OracleChatMessage } from '@shared/oracleChat'
import { clampScrollTop, isAtBottom, scrollProgress, tickTops, thumbGeometry, visibleRatio } from './threadTrackerMath'

const TRACK_TOP = 4
const TRACK_BOTTOM = 30
const AT_BOTTOM_PX = 24

/** The rail is 18px wide and the row between the message list and the rail uses a 4px gap, so any
 *  content that must line up with the MESSAGE TEXT reserves 22px on the right (owner alignment
 *  report, 2026-12-17: the composer was lining up with the bars instead of the conversation).
 *  OracleChat gives the composer and the error banner the same margin, and the rail always renders
 *  - empty when the thread fits - so the gutter never jumps as threads grow. */
export const TRACKER_RAIL_WIDTH = 18
export const TRACKER_ROW_GAP = 4
export const TRACKER_GUTTER = TRACKER_RAIL_WIDTH + TRACKER_ROW_GAP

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
 * have"): a slim ruler pinned to the right of the message column - one tick per message (yours
 * wider than the answers'), a thumb on the left edge showing where the viewport sits, a faint
 * accent at the base that brightens at the latest turn, and a jump-to-latest pill whenever the
 * thread has moved away from it. Ticks jump through the list's OWN scrollTo; the rail only exists
 * once the thread actually overflows, so short threads stay clean. Restyled the same day to the
 * Hermes look the owner pointed at: a faint ruler of low-opacity gold-tinted marks, a translucent
 * thumb, a softened base accent and pill - out of the way, in the owner's color scheme. The rail
 * plus the row gap form TRACKER_GUTTER, the fixed reservation OracleChat gives the composer and
 * banners so content aligns with the CONVERSATION text, never with the bars (owner, 2026-12-17).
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
  // The rail ALWAYS renders - empty when the thread fits - so the gutter the composer and banners
  // reserve (TRACKER_GUTTER) never jumps when a short thread grows into a long one.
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
  return <Box ref={railRef} sx={{ width: TRACKER_RAIL_WIDTH, flexShrink: 0, position: 'relative' }} data-testid="oracle-thread-tracker">
    {showTracker && <>
      <Box sx={{ position: 'absolute', top: TRACK_TOP, bottom: TRACK_BOTTOM, left: '50%', width: '1px', transform: 'translateX(-50%)', bgcolor: 'divider', opacity: 0.5 }} />
      {railH > 0 && messages.map((m, i) => <ButtonBase key={m.id} onClick={() => jumpTo(i)} data-testid="oracle-tracker-tick"
        aria-label={`Jump to message ${i + 1} of ${count}: ${m.role === 'user' ? 'your question' : 'assistant answer'}`}
        title={`${m.role === 'user' ? 'You' : 'Oracle'} - message ${i + 1} of ${count}`}
        sx={{
          position: 'absolute', left: '50%', top: TRACK_TOP + (tops[i] ?? 0), transform: 'translate(-50%, -50%)',
          width: m.role === 'user' ? 8 : 5, height: 2, borderRadius: 1,
          bgcolor: (theme) => alpha(theme.palette.primary.main, m.role === 'user' ? 0.4 : 0.18),
          transition: 'width 120ms ease, background-color 120ms ease',
          '&:hover': { bgcolor: (theme) => alpha(theme.palette.primary.main, 0.85), width: 12 }
        }} />)}
      {railH > 0 && <Box sx={{ position: 'absolute', left: 1, top: TRACK_TOP + thumb.top, width: 3, height: thumb.height, borderRadius: 2, bgcolor: (theme) => alpha(theme.palette.primary.main, 0.4) }} data-testid="oracle-tracker-position" />}
      <Box sx={{ position: 'absolute', left: 4, right: 4, bottom: 2, height: 2, borderRadius: 1, bgcolor: (theme) => alpha(theme.palette.primary.main, metrics.atBottom ? 0.35 : 0.12) }} data-testid="oracle-tracker-base" />
      {!metrics.atBottom && <IconButton size="small" onClick={() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })}
        aria-label="Jump to latest" title="Jump to latest" data-testid="oracle-scroll-bottom"
        sx={{ position: 'absolute', bottom: 0, left: '50%', transform: 'translateX(-50%)', p: 0.5, bgcolor: (theme) => alpha(theme.palette.primary.main, 0.15), color: (theme) => alpha(theme.palette.primary.main, 0.9), '&:hover': { bgcolor: (theme) => alpha(theme.palette.primary.main, 0.3) } }}>
        <ArrowDownwardIcon fontSize="small" />
      </IconButton>}
    </>}
  </Box>
}
