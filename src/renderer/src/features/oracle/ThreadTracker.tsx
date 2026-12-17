import { useEffect, useRef, useState, type JSX, type RefObject } from 'react'
import { Box, ButtonBase } from '@mui/material'
import { alpha } from '@mui/material/styles'
import type { OracleChatMessage } from '@shared/oracleChat'
import { clampScrollTop, scrollProgress, tickTops } from './threadTrackerMath'

// Pinned near the pane's right edge, OUTSIDE the content column: the Hermes-ified ticker (owner,
// 2026-12-17 - "the tick system still isn't the same as yours"): uniform faint ticks with ONE
// longer, brighter mark riding the viewport position. No track line ("the tick bar isn't ticks"),
// no thumb capsule, no base accent, no down-arrow pill ("that odd down arrow? why? you don't have
// one"). The tab's right padding is 0 so the flush scrollbar sits at the window edge.
const RAIL_WIDTH = 14
const RAIL_RIGHT = 20
const RAIL_PAD = 6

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
 * The thread ticker (owner request, 2026-12-17 - "a progress / thread tracker bar like you have",
 * then the Hermes-ification: "the tick system still isn't the same as yours... that odd down
 * arrow? why? you don't have one"). The Hermes system, exactly: UNIFORM faint ticks - one per
 * message - with a single longer, brighter mark riding the viewport position. No track line
 * ("the tick bar isn't ticks"), no thumb capsule, no base accent, no jump-to-latest pill. Ticks
 * jump through the list's OWN scrollTo; the ticker only exists once the thread actually
 * overflows, so short threads stay clean. Each tick's hit area is a full ROW of the rail - the
 * 6x2 dash itself is air for a mouse (owner, 2026-12-17: the ticks "don't brighten on hover...
 * nor do they work - you can't click them") - and the dash brightens on hover like the reference
 * app's.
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
  const tops = tickTops(count, Math.max(0, railH - RAIL_PAD * 2))
  // The hover/click row height: tiles the rail without overlap when the thread is dense, caps at
  // 14px when it is sparse - the dash alone is a 6x2 target, which is air for a mouse.
  const rowH = Math.max(4, Math.min(14, Math.floor((railH - RAIL_PAD * 2) / Math.max(1, count))))
  // The position mark: the tick nearest the viewport's progress through the thread. Hermes marks
  // position with a longer, brighter tick among the uniform ones - no separate capsule.
  const activeIndex = Math.round(metrics.progress * (count - 1))
  const jumpTo = (index: number): void => {
    const list = listRef.current
    const el = list?.querySelector<HTMLElement>(`[data-msg-index="${index}"]`)
    if (!list || !el) return
    list.scrollTo({ top: clampScrollTop(el.offsetTop - 12, list.scrollHeight - list.clientHeight), behavior: 'smooth' })
  }
  return <Box ref={railRef} sx={{ position: 'absolute', top: 0, bottom: 0, right: RAIL_RIGHT, width: RAIL_WIDTH, pointerEvents: 'none' }} data-testid="oracle-thread-tracker">
    {showTracker && railH > 0 && messages.map((m, i) => <ButtonBase key={m.id} onClick={() => jumpTo(i)} data-testid="oracle-tracker-tick"
      aria-label={`Jump to message ${i + 1} of ${count}: ${m.role === 'user' ? 'your question' : 'assistant answer'}`}
      title={`${m.role === 'user' ? 'You' : 'Oracle'} - message ${i + 1} of ${count}`}
      sx={{
        pointerEvents: 'auto',
        position: 'absolute', left: '50%', top: RAIL_PAD + (tops[i] ?? 0), transform: 'translate(-50%, -50%)',
        width: RAIL_WIDTH, height: rowH, borderRadius: 2,
        bgcolor: 'transparent',
        transition: 'background-color 120ms ease',
        '&:hover': { bgcolor: (theme) => alpha(theme.palette.primary.main, 0.1) },
        '& .eqo-tick-dash': {
          width: i === activeIndex ? 12 : 6, height: 2, borderRadius: 1,
          bgcolor: (theme) => alpha(theme.palette.primary.main, i === activeIndex ? 0.45 : 0.15),
          transition: 'width 120ms ease, background-color 120ms ease'
        },
        '&:hover .eqo-tick-dash': {
          width: 10,
          bgcolor: (theme) => alpha(theme.palette.primary.main, 0.7)
        }
      }}>
      <Box component="span" className="eqo-tick-dash" sx={{ display: 'block' }} />
    </ButtonBase>)}
  </Box>
}
