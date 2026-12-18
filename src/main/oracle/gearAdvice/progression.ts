// ============================================================================
// gearAdvice progression — the leveling read, computed by the REAL pure query
// `rangeStats` (src/shared/progressionStats.ts) over the engine's ProgressionSnap.
// The retention floor is zero until a cap bites; it is not a start date.
// ============================================================================

import { TAIL_MS } from '../../../shared/timeslice'
import { rangeStats } from '../../../shared/progressionStats'
import type { ProgressionSnap } from '../../../shared/progressionTypes'
import { recordOutcome } from './equipped'
import { formatHours, joinCapped, makeRecord } from './records'
import type { GearRun } from './types'

const PROG_ATTRIBUTION =
  'EQ Oracle progression: src/shared/progressionStats.ts rangeStats() over the engine progression fold'

export async function progressionStep(run: GearRun): Promise<void> {
  const outcome = await run.facts.snap()
  recordOutcome(run, outcome)
  if (outcome.status !== 'ok') return
  const snap = outcome.value
  if (snap.lastTs <= 0) {
    run.gap('progression fold', 'the progression snapshot carries no events yet (lastTs is 0), so there is no range to query')
    return
  }
  const stats = rangeStats({ snap, range: progressionRange(snap) })
  const lines = [
    `Window: ${formatHours(stats.durationMs)} retained${snap.dropped > 0 ? ' (older samples were dropped)' : ''}`,
    `Active ${formatHours(stats.activeMs)}, idle ${formatHours(stats.idleMs)}, logged out ${formatHours(stats.offlineMs)}`,
    `Credited kills: ${String(stats.kills)} (self ${String(stats.killsSelf)}, pet ${String(stats.killsPet)}); witnessed ${String(stats.killsWitnessed)}`,
    `Level dings: ${String(stats.levelUps.length)}; levels of progress: ${stats.levelEquiv.toFixed(2)}`,
    `AA points gained: ${String(stats.aaGained)} over ${String(stats.aaGainEvents)} gains`
  ]
  if (stats.levelsPerHourWall !== null) {
    lines.push(`Pace: ${stats.levelsPerHourWall.toFixed(2)} levels per online hour`)
  }
  lines.push(...zoneLines(stats.zones.map((z) => ({ zone: z.zone, kills: z.kills, spanMs: z.spanMs }))))
  run.used(PROG_ATTRIBUTION)
  run.add(makeRecord({
    kind: 'character',
    title: 'Progression over the retained log',
    text: joinCapped(lines, 16),
    attribution: PROG_ATTRIBUTION,
    date: null,
    url: null
  }))
}

function zoneLines(zones: readonly { zone: string; kills: number; spanMs: number }[]): string[] {
  const top = [...zones].sort((a, b) => b.kills - a.kills || b.spanMs - a.spanMs).slice(0, 6)
  if (top.length === 0) return []
  return [`Zones by credited kills: ${top.map((z) => `${z.zone} (${String(z.kills)})`).join(', ')}`]
}

/** Columns are ascending. rangeStats uses a half-open interval, so include the last event. */
export function progressionRange(snap: ProgressionSnap): { t0: number; t1: number } {
  const columns = [snap.expTs, snap.killTs, snap.witnessTs, snap.lootTs, snap.doorTs,
    snap.zoneStart, snap.offlineStart, snap.levelTs, snap.aaGainTs, snap.rebirthTs ?? []]
  const first = Math.min(snap.lastTs, ...columns.map(column => column[0] ?? Infinity))
  return { t0: Math.max(snap.windowStart, first), t1: snap.lastTs + TAIL_MS }
}