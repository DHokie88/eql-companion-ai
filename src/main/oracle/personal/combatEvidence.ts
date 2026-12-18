// Personal combat evidence is a read-only report over served identities.
// Never derive ownership, percentages or time from display names.
import type { EvidenceRecord, SegmentView, CombatSnapshot, CharacterRef, SegmentSummary } from './types'
export const number = (n: number): string => n.toLocaleString('en-US')
export const identity = (s: string): string => encodeURIComponent(s)
export function record(title: string, text: string, id: string, startTs?: number): EvidenceRecord {
  const start = startTs && startTs > 0 ? new Date(startTs) : null
  const date = start && Number.isFinite(start.getTime()) ? start.toISOString() : null
  return { kind: 'character', title, text, attribution: 'combat module', date, url: null, id }
}
export function hasCharacter(sources: { getActiveCharacter(): CharacterRef | null }, signal?: AbortSignal): boolean {
  const c = sources.getActiveCharacter()
  return !!c?.name?.trim() && !!c.server?.trim() && !signal?.aborted
}
export function selected(snap: CombatSnapshot): SegmentView | null {
  return snap.hydrating ? null : snap.selected
}
export function unavailable(snap: CombatSnapshot): string | null {
  if (snap.hydrating) return 'Combat fold is still hydrating; no settled evidence.'
  if (snap.engineFault || snap.unavailable) return 'Combat evidence is unavailable from the engine.'
  return null
}
export function summaryFor(snap: CombatSnapshot, fight: SegmentView): SegmentSummary | null {
  return snap.segments.find(s => s.id === fight.id && s.active === fight.active) ?? null
}
export function sourceRecords(selected: SegmentView, title: string, kinds: readonly string[], max?: number): EvidenceRecord[] {
  return selected.entities.filter(e => kinds.includes(e.kind)).slice(0, max).map(e => record(title,
    `${e.name}: ${number(e.total)} total; ${number(Math.round(e.dps))} DPS; ${e.hits} hits, ${e.crits} critical hits, ${e.ambiguousHits} ambiguous hits.`,
    `combat:${title.toLowerCase().replace(/ /g, '-')}:${identity(e.id)}`))
}
export function healingRecords(selected: SegmentView): EvidenceRecord[] {
  const h = selected.healing
  const self = h.healers.find(x => x.kind === 'you')
  const pet = h.healers.find(x => x.kind === 'pet')
  const received = selected.incomingHealTotal
  const unstated = h.healers.reduce((n, x) => n + x.unstatedCount, 0)
  return [
    record('Healing Received', `Healing Received: ${number(received)} total.`, 'combat:healing:received'),
    record('Healing Sources', `Healing Sources: self ${number(self?.total ?? 0)}; pet ${number(pet?.total ?? 0)}; ${h.healers.length} valued healer lanes; ${unstated} amount-less heals; ${number(h.enemyTotal)} enemy healing.`, 'combat:healing:sources'),
  ]
}
export function procRecords(selected: SegmentView): EvidenceRecord[] {
  return (selected.procs?.lanes ?? []).map(l => record(l.name,
    `${l.name}: ${l.count} recorded landings${l.rate.ppmWall === undefined ? '; no engine rate available' : `; ${number(l.rate.ppmWall)} procs/minute`}; ${l.directDamage ? `${number(l.directDamage)} directly attributed damage, already included in personal damage` : 'damage attribution unavailable'}${l.ambiguous ? '; ambiguous proc label' : ''}`,
    `combat:proc:${identity(l.name)}`))
}
