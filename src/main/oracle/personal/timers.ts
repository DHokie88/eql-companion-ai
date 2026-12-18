// ============================================================================
// personal/timers.ts — Respawn/buff timers evidence producer
// ============================================================================
//
// Read the same watched clocks and projected buff rows as the timer surfaces.

import type {
  EvidenceRecord,
  EvidenceOptions,
  EvidenceBatch,
  RespawnSnap,
  BuffTimersSnap,
  CharacterRef,
  BuffsSnap,
} from './types'
import {
  respawnInZone, respawnProvenance, formatRespawnDuration, respawnClockLabel, respawnSeenLabel,
} from '../../../shared/respawn'
import { buildTimerRows, timerReading } from '../../../shared/buffTimers'

export interface TimersSources {
  serveModule: (moduleId: string) => Promise<{ seq: number; state: unknown } | null>
  serveModuleOnly: (moduleId: string, only: readonly string[]) => Promise<{ seq: number; state: unknown } | null>
  getActiveCharacter: () => CharacterRef | null
}

function checkAbort(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
}

function getCharacterRef(sources: TimersSources): CharacterRef | null {
  return sources.getActiveCharacter()
}

function validateCharacterRef(
  character: CharacterRef | null,
  gaps: string[]
): character is CharacterRef {
  if (!character) {
    gaps.push('No active character - cannot produce timer evidence')
    return false
  }
  if (!character.name?.trim() || !character.server?.trim()) {
    gaps.push('Active character missing name or server')
    return false
  }
  return true
}

async function fetchRespawnSnapshot(
  sources: TimersSources,
  signal: AbortSignal | undefined
): Promise<RespawnSnap | null> {
  checkAbort(signal)
  const snap = await sources.serveModule('respawn')
  checkAbort(signal)
  const state = snap?.state as RespawnSnap | undefined
  return state && Array.isArray(state.rows) && typeof state.zone === 'string' ? state : null
}

async function fetchBuffTimersSnapshot(
  sources: TimersSources,
  signal: AbortSignal | undefined
): Promise<BuffTimersSnap | null> {
  checkAbort(signal)
  const snap = await sources.serveModule('buffTimers')
  checkAbort(signal)
  const state = snap?.state as BuffTimersSnap | undefined
  return state && Array.isArray(state.holds) && Array.isArray(state.ends) ? state : null
}

async function fetchBuffsSnapshot(
  sources: TimersSources,
  signal: AbortSignal | undefined
): Promise<BuffsSnap | null> {
  checkAbort(signal)
  const snap = await sources.serveModule('buffs')
  checkAbort(signal)
  const state = snap?.state as BuffsSnap | undefined
  return state && Array.isArray(state.active) ? state : null
}

function duration(ms: number | null | undefined): string {
  return ms == null ? 'no estimate' : formatRespawnDuration(ms / 1000)
}

function buildRespawnRecords(
  respawnSnap: RespawnSnap,
  capturedAt: string
): EvidenceRecord[] {
  const records: EvidenceRecord[] = []
  const now = Date.parse(capturedAt)
  // Only watched names have clock rows. Recent kills are watch suggestions, not timers.
  for (const row of respawnInZone(respawnSnap.rows, respawnSnap.zone)) {
    const clock = respawnClockLabel(row, now, duration)
    const seen = respawnSeenLabel(row, now, duration)
    const base = row.basis === 'sighting' ? 'confirmed sighting' : 'death'
    const baseTime = new Date(row.baseTs).toLocaleString()
    const sourceLabel = respawnProvenance(row, duration)

    records.push({
      kind: 'character',
      title: row.display,
      text: `${row.display} - Respawn ${clock}${seen ? `, ${seen}` : ''} (${base} at ${baseTime} in ${row.zone || 'unknown zone'}) [${sourceLabel}]`,
      attribution: 'respawn module',
      date: capturedAt,
      url: null,
      id: `timer:respawn-${row.key}`,
    })
  }

  return records
}

function buildBuffTimerRecords(
  buffsSnap: BuffsSnap,
  timersSnap: BuffTimersSnap,
  capturedAt: string
): EvidenceRecord[] {
  const records: EvidenceRecord[] = []
  const now = Date.parse(capturedAt)

  // Build timer rows using the shared projection (same as overlay)
  const timerRows = buildTimerRows(buffsSnap, timersSnap)

  for (const row of timerRows.slice(0, 30)) {
    const reading = timerReading(row, now)
    const timeStr = reading.remainingMs !== undefined
      ? (reading.remainingMs <= 0 ? 'DUE' : formatRespawnDuration(Math.round(reading.remainingMs / 1000)))
      : `+${formatRespawnDuration(Math.round(reading.elapsedMs / 1000))}`

    const sourceLabel = row.durationMs !== undefined ? 'stated' : 'elapsed'
    const targetLabel = row.target && row.group === 'target' ? ` on ${row.target}` : ''

    records.push({
      kind: 'character',
      title: `${row.name}${targetLabel}`,
      text: `${row.name}${targetLabel} - ${timeStr} (${sourceLabel})`,
      attribution: 'buffTimers module',
      date: capturedAt,
      url: null,
      id: `timer:buff-${row.id}`,
    })
  }

  return records
}

async function fetchAllTimerData(
  sources: TimersSources,
  signal: AbortSignal | undefined
): Promise<{ respawnState: RespawnSnap | null; buffTimerState: BuffTimersSnap | null; buffsState: BuffsSnap | null }> {
  checkAbort(signal)
  const [respawnState, buffTimerState, buffsState] = await Promise.all([
    fetchRespawnSnapshot(sources, signal),
    fetchBuffTimersSnapshot(sources, signal),
    fetchBuffsSnapshot(sources, signal),
  ])
  return { respawnState, buffTimerState, buffsState }
}

function buildTimerRecords(
  { respawnState, buffTimerState, buffsState }: Awaited<ReturnType<typeof fetchAllTimerData>>,
  capturedAt: string
): EvidenceBatch {
  const records: EvidenceRecord[] = []
  const gaps: string[] = []
  if (respawnState) {
    records.push(...buildRespawnRecords(respawnState, capturedAt))
  } else {
    gaps.push('Respawn module snapshot unavailable')
  }

  if (!buffTimerState) gaps.push('BuffTimers module snapshot unavailable')
  if (!buffsState) gaps.push('Buffs module snapshot unavailable')
  if (buffTimerState && buffsState) {
    records.push(...buildBuffTimerRecords(buffsState, buffTimerState, capturedAt))
  }
  if (!records.length && !gaps.length) records.push(getEmptyTimerRecord(capturedAt))
  return { records, gaps }
}

function getEmptyTimerRecord(capturedAt: string): EvidenceRecord {
  return {
    kind: 'character',
    title: 'Timers',
    text: 'No active respawn or buff timers',
    attribution: 'respawn + buffTimers modules',
    date: capturedAt,
    url: null,
    id: 'timer:empty',
  }
}

export async function produceTimersEvidence(
  sources: TimersSources,
  options: EvidenceOptions = {}
): Promise<EvidenceBatch> {
  const { signal, maxRecords } = options
  checkAbort(signal)
  const warnings: string[] = []
  if (!validateCharacterRef(getCharacterRef(sources), warnings)) {
    return { records: [], gaps: warnings }
  }
  const data = await fetchAllTimerData(sources, signal)
  const { records, gaps } = buildTimerRecords(data, new Date().toISOString())

  if (maxRecords && records.length > maxRecords) {
    return { records: records.slice(0, maxRecords), gaps }
  }

  return { records, gaps }
}
