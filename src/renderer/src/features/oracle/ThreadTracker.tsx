import { useEffect, useRef, useState, type JSX, type RefObject } from 'react'
import { Box, ButtonBase } from '@mui/material'
import { alpha } from '@mui/material/styles'
import type { OracleChatMessage } from '@shared/oracleChat'
import { clampScrollTop, scrollProgress, tickTops } from './threadTrackerMath'

// Pinned near the pane's right edge, OUTSIDE the content column: the Hermes-ified ticker (owner,
// 2026-12-17 - "the tick system still isn't the same as yours"): a fixed-spacing ruler of faint
// ticks with longer major marks and ONE brightest mark riding the viewport position. No track line
// ("the tick bar isn't ticks"), no thumb capsule, no base accent, no down-arrow pill ("that odd
// down arrow? why? you don't have one"). The tab's right padding is 0 so the flush scrollbar sits
// at the window edge.
const RAIL_WIDTH = 14
const RAIL_RIGHT = 20
const RAIL_PAD = 6
// Hermes' density (owner, 2026-12-17: "they are massively spaced. See how yours are nice and
// tight... collapse the tick bard more like yours"): ticks sit ~12px apart like a ruler, and each
// tick's row IS the rail at that height - the whole strip is hover/click target, no dead air.
const TICK_SPACING = 12

interface ThreadMetrics {
  progress: number
  overflowing: boolean
}

/**
 * Reads the list's scroll state - rAF-coalesced, passive, and ONLY about this list: a scroll
 * listener plus a ResizeObserver (content grows, the window resizes). No ancestor is read or
 * written; the tracker is a passenger on the thread, never a driver of the shell (the owner's
 * whole-screen-scroll report, 2026-12-17, is why that line matters).
 */
function useThreadMetrics(listRef: RefObject<HTMLDivElement | null>, count: number): ThreadMetrics {
  const [metrics, setMetrics] = useState<ThreadMetrics>({ progress: 1, overflowing: false })
  useEffect(() => {
    const el = listRef.current
    if (!el) return
    let frame = 0
    const read = (): void => {
      frame = 0
      setMetrics({
        progress: scrollProgress(el.scrollTop, el.scrollHeight, el.clientHeight),
        overflowing: el.scrollHeight - el.clientHeight > 8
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
 * The thread ticker (owner request, 2026-12-17 - "a progress / thread tracker bar like you
 * have", then the Hermes-ification: "the tick system still isn't the same as yours... that odd
 * down arrow? why? you don't have one"). The Hermes system, exactly: a fixed-spacing RULER
 * (~12px apart) of faint ticks - not one sparse mark per message - with longer major marks every
 * fifth tick and a single brightest mark riding the viewport position. No track line ("the tick
 * bar isn't ticks"), no thumb capsule, no base accent, no jump-to-latest pill. Ticks seek through
 * the list's OWN scrollTo; the ticker only exists once the thread actually overflows, so short
 * threads stay clean. Each tick's hit area is a full ROW of the rail - the 6x2 dash itself is air
 * for a mouse (owner: "you have to click right on a tick") - and the dash brightens on hover like
 * the reference app's.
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
  // The ruler: tickCount marks at ~TICK_SPACING apart tile the whole rail, so every point of the
  // strip is a hover/click row (owner: "you have to click right on a tick" - the per-message
  // spacing left dead air between 6x2 marks). A tick seeks to its position of the conversation;
  // the nearest message carries the jump. Every fifth tick is a longer major mark; the tick at the
  // viewport's progress is the brightest.
  const trackH = Math.max(0, railH - RAIL_PAD * 2)
  const tickCount = Math.max(1, Math.floor(trackH / TICK_SPACING) + 1)
  const tops = tickTops(tickCount, trackH)
  const activeIndex = Math.round(metrics.progress * (tickCount - 1))
  const jumpTo = (index: number): void => {
    const list = listRef.current
    const el = list?.querySelector<HTMLElement>(`[data-msg-index="${index}"]`)
    if (!list || !el) return
    list.scrollTo({ top: clampScrollTop(el.offsetTop - 12, list.scrollHeight - list.clientHeight), behavior: 'smooth' })
  }
  const seekTo = (i: number): void => {
    const progress = tickCount > 1 ? i / (tickCount - 1) : 0
    jumpTo(Math.round(progress * Math.max(0, count - 1)))
  }
  return <Box ref={railRef} sx={{ position: 'absolute', top: 0, bottom: 0, right: RAIL_RIGHT, width: RAIL_WIDTH, pointerEvents: 'none' }} data-testid="oracle-thread-tracker">
    {showTracker && railH > 0 && [...Array(tickCount).keys()].map((i) => {
      const pct = Math.round((tickCount > 1 ? i / (tickCount - 1) : 0) * 100)
      const major = i % 5 === 0
      const active = i === activeIndex
      return <ButtonBase key={i} onClick={() => seekTo(i)} data-testid="oracle-tracker-tick"
        aria-label={`Scroll to ${pct}% of the conversation`}
        title={`Scroll to ${pct}% of the conversation`}
        sx={{
          pointerEvents: 'auto',
          position: 'absolute', left: '50%', top: RAIL_PAD + (tops[i] ?? 0), transform: 'translate(-50%, -50%)',
          width: RAIL_WIDTH, height: TICK_SPACING, borderRadius: 1,
          bgcolor: 'transparent',
          transition: 'background-color 120ms ease',
          '&:hover': { bgcolor: (theme) => alpha(theme.palette.primary.main, 0.1) },
          '& .eqo-tick-dash': {
            width: active ? 12 : (major ? 10 : 6), height: 2, borderRadius: 1,
            bgcolor: (theme) => alpha(theme.palette.primary.main, active ? 0.5 : (major ? 0.28 : 0.15)),
            transition: 'width 120ms ease, background-color 120ms ease'
          },
          '&:hover .eqo-tick-dash': {
            width: 12,
            bgcolor: (theme) => alpha(theme.palette.primary.main, 0.7)
          }
        }}>
        <Box component="span" className="eqo-tick-dash" sx={{ display: 'block' }} />
      </ButtonBase>
    })}
  </Box>
}
