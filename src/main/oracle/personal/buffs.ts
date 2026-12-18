// ============================================================================
// personal/buffs.ts — Active buffs evidence producer
// ============================================================================
//
// Uses REAL shared types: BuffsSnap with active: ActiveBuff[]

import type {
  EvidenceRecord,
  EvidenceOptions,
  EvidenceBatch,
  BuffsSnap,
  ActiveBuff,
  CharacterRef,
} from './types'

export interface BuffsSources {
  serveModule: (moduleId: string) => Promise<{ seq: number; state: unknown } | null>
  getActiveCharacter: () => CharacterRef | null
}

function checkAbort(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
}

function getCharacterRef(sources: BuffsSources): CharacterRef | null {
  return sources.getActiveCharacter()
}

async function fetchBuffsSnapshot(
  sources: BuffsSources,
  signal: AbortSignal | undefined
): Promise<BuffsSnap | null> {
  checkAbort(signal)
  const snap = await sources.serveModule('buffs')
  checkAbort(signal)
  return (snap?.state as BuffsSnap) ?? null
}

function buildBuffRecords(
  activeBuffs: ActiveBuff[],
  characterName: string,
  maxRecords: number | undefined,
  capturedAt: string
): EvidenceRecord[] {
  const records: EvidenceRecord[] = []

  if (activeBuffs.length === 0) {
    records.push({
      kind: 'character',
      title: 'Active Buffs',
      text: 'No active buffs',
      attribution: 'buffs module',
      date: capturedAt,
      url: null,
      id: 'buff:empty',
    })
    return records
  }

  const sorted = sortBuffsByRemaining(activeBuffs)
  const limited = maxRecords ? sorted.slice(0, maxRecords) : sorted

  for (let i = 0; i < limited.length; i++) {
    const buff = limited[i]
    const remaining = getBuffRemaining(buff)
    const timeStr = formatRemaining(remaining)
    const target = getTargetLabel(buff, characterName)
    const type = buff.cls === 'buff' ? 'buff' : 'debuff'
    const sourceLabel = getSourceLabel(buff)

    records.push({
      kind: 'character',
      title: `${buff.spell}${target}`,
      text: `${buff.spell}${target} - ${timeStr} remaining (${type}, ${sourceLabel})`,
      attribution: 'buffs module',
      date: capturedAt,
      url: null,
      id: `buff:${buff.spell.toLowerCase().replace(/[^a-z0-9]+/g, '_')}-${i}`,
    })
  }

  return records
}

function sortBuffsByRemaining(buffs: ActiveBuff[]): ActiveBuff[] {
  return [...buffs].sort((a, b) => {
    const aRem = getBuffRemaining(a)
    const bRem = getBuffRemaining(b)
    return aRem - bRem
  })
}

function getBuffRemaining(buff: ActiveBuff): number {
  const now = Date.now()
  if (buff.overlayDurationMs != null && buff.overlayDurationMs > 0) {
    return Math.max(0, buff.startedTs + buff.overlayDurationMs - now)
  }
  return Infinity
}

function formatRemaining(ms: number): string {
  if (ms === Infinity) return 'counting up'
  const mins = Math.floor(ms / 60000)
  const secs = Math.floor((ms % 60000) / 1000)
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`
}

function getTargetLabel(buff: ActiveBuff, _characterName: string): string {
  const isSelf = buff.self
  const target = buff.target && !isSelf ? ` on ${buff.target}` : ''
  return target
}

function getSourceLabel(buff: ActiveBuff): string {
  if (buff.durationSource === 'db') return 'stated'
  if (buff.durationSource === 'observed') return 'est.'
  return buff.durationSource ?? 'custom'
}

export async function produceBuffsEvidence(
  sources: BuffsSources,
  options: EvidenceOptions = {}
): Promise<EvidenceBatch> {
  const { signal, maxRecords } = options
  const records: EvidenceRecord[] = []
  const gaps: string[] = []

  checkAbort(signal)

  const character = getCharacterRef(sources)
  if (!character) {
    gaps.push('No active character')
    return { records, gaps }
  }
  if (!character.name?.trim() || !character.server?.trim()) {
    gaps.push('Active character missing name or server')
    return { records, gaps }
  }

  const state = await fetchBuffsSnapshot(sources, signal)
  if (!state?.active || !Array.isArray(state.active)) {
    gaps.push('Buffs module snapshot unavailable')
    return { records, gaps }
  }

  const capturedAt = new Date().toISOString()
  records.push(...buildBuffRecords(state.active, character.name, maxRecords, capturedAt))

  return { records, gaps }
}