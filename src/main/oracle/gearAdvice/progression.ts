// ============================================================================
// gearAdvice progression — the leveling read, computed by the REAL pure query
// `rangeStats` (src/shared/progressionStats.ts) over the engine's ProgressionSnap.
// The snapshot is served by the engine fold to renderer modules, so the default
// dep answers a gap and this step discloses it; a caller that can reach the fold
// injects a dep that does, and the arithmetic below is then the app's own.
//
// The range is the WHOLE retained window, stated as such: t0 is the retention
// floor when the caps have dropped anything (0 otherwise) and t1 is the fold's
// last event. No wall clock is read, so the same snapshot always reads the same.
// ============================================================================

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
  const t0 = snap.windowStart > 0 ? snap.windowStart : 0
  const stats = rangeStats({ snap, range: { t0, t1: snap.lastTs } })
  const lines = [
    `Window: ${formatHours(stats.durationMs)} retained${stats.clipped ? ' (the caps have dropped older samples; rates below this floor under-count)' : ''}`,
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

/** Exported for the test seam: the range this step would query for a snapshot. */
export function progressionRange(snap: ProgressionSnap): { t0: number; t1: number } {
  return { t0: snap.windowStart > 0 ? snap.windowStart : 0, t1: snap.lastTs }
}