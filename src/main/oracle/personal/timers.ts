// ============================================================================
// personal/timers.ts — Respawn/buff timers evidence producer
// ============================================================================
//
// Uses REAL shared types: RespawnSnap (rows, recent), BuffTimersSnap (holds, ends, lockouts),
// BuffsSnap, ActiveBuff, and buildTimerRows from shared/buffTimers

import type {
  EvidenceRecord,
  EvidenceOptions,
  EvidenceBatch,
  RespawnSnap,
  RespawnRow,
  BuffTimersSnap,
  CharacterRef,
  BuffsSnap,
} from './types'
import { respawnInZone, respawnProvenance, formatRespawnDuration, respawnReading } from '../../../shared/respawn'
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
  return (snap?.state as RespawnSnap) ?? null
}

async function fetchBuffTimersSnapshot(
  sources: TimersSources,
  signal: AbortSignal | undefined
): Promise<BuffTimersSnap | null> {
  checkAbort(signal)
  const snap = await sources.serveModule('buffTimers')
  checkAbort(signal)
  return (snap?.state as BuffTimersSnap) ?? null
}

async function fetchBuffsSnapshot(
  sources: TimersSources,
  signal: AbortSignal | undefined
): Promise<BuffsSnap | null> {
  checkAbort(signal)
  const snap = await sources.serveModule('buffs')
  checkAbort(signal)
  return (snap?.state as BuffsSnap) ?? null
}

function buildRespawnRecords(
  respawnSnap: RespawnSnap,
  capturedAt: string
): EvidenceRecord[] {
  const records: EvidenceRecord[] = []
  const now = Date.now()

  // Currently watched mobs in current zone
  const watchedKeys = new Set(respawnSnap.prefs.watches.map((w) => w.key))
  const watchedInZone = respawnInZone(
    respawnSnap.rows.filter((r) => watchedKeys.has(r.key)),
    respawnSnap.zone
  )
  
  for (const row of watchedInZone) {
    const reading = respawnReading(row, now)
    const dueStr = reading.due ? 'DUE' : reading.remainingMs !== undefined ? formatRespawnDuration(Math.round(reading.remainingMs / 1000)) : 'no estimate'
    const deathTime = new Date(row.baseTs).toLocaleTimeString()
    const sourceLabel = respawnProvenance(row, (ms) => ms ? formatRespawnDuration(Math.round(ms / 1000)) : 'no estimate')
    
    records.push({
      kind: 'character',
      title: row.display,
      text: `${row.display} - Respawn ${dueStr} (died ${deathTime} in ${row.zone}) [${sourceLabel}]`,
      attribution: 'respawn module',
      date: capturedAt,
      url: null,
      id: `timer:respawn-${row.key}`,
    })
  }

  // Recent candidates (recently killed, not watched)
  for (const candidate of respawnSnap.recent.slice(0, 10)) {
    const isWatched = 'watched' in candidate && candidate.watched
    if (isWatched) continue
    const row: RespawnRow = {
      id: candidate.key,
      key: candidate.key,
      display: candidate.display,
      zone: candidate.zone,
      baseTs: candidate.lastTs,
      basis: 'death',
      estimateMs: candidate.wikiMs,
      source: candidate.wikiMs ? 'wiki' : 'none',
      samples: 0,
      kills: candidate.kills,
      wikiText: candidate.wikiText,
      wikiMs: candidate.wikiMs,
    }
    const reading = respawnReading(row, now)
    if (reading.due) {
      records.push({
        kind: 'character',
        title: candidate.display,
        text: `${candidate.display} - DUE (killed ${new Date(candidate.lastTs).toLocaleTimeString()} in ${candidate.zone})`,
        attribution: 'respawn module (recent)',
        date: capturedAt,
        url: null,
        id: `timer:recent-${candidate.key}`,
      })
    }
  }

  return records
}

function buildBuffTimerRecords(
  buffsSnap: BuffsSnap,
  timersSnap: BuffTimersSnap,
  capturedAt: string
): EvidenceRecord[] {
  const records: EvidenceRecord[] = []
  const now = Date.now()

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
  respawnState: RespawnSnap | null,
  buffTimerState: BuffTimersSnap | null,
  buffsState: BuffsSnap | null,
  capturedAt: string
): EvidenceRecord[] {
  const records: EvidenceRecord[] = []
  
  if (respawnState?.rows && Array.isArray(respawnState.rows)) {
    records.push(...buildRespawnRecords(respawnState, capturedAt))
  }

  if (buffTimerState?.holds && Array.isArray(buffTimerState.holds) && buffsState?.active) {
    records.push(...buildBuffTimerRecords(buffsState, buffTimerState, capturedAt))
  }

  return records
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
  const records: EvidenceRecord[] = []
  const gaps: string[] = []

  checkAbort(signal)

  const character = getCharacterRef(sources)
  if (!validateCharacterRef(character, gaps)) {
    return { records, gaps }
  }

  const capturedAt = new Date().toISOString()

  const { respawnState, buffTimerState, buffsState } = await fetchAllTimerData(sources, signal)
  records.push(...buildTimerRecords(respawnState, buffTimerState, buffsState, capturedAt))

  if (records.length === 0) {
    records.push(getEmptyTimerRecord(capturedAt))
  }

  if (maxRecords && records.length > maxRecords) {
    return { records: records.slice(0, maxRecords), gaps }
  }

  return { records, gaps }
}