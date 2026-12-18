import type { EvidenceRecord, EvidenceOptions, EvidenceBatch, CombatSnapshot, SegmentView, CharacterRef } from './types'
import { hasCharacter, summaryFor, unavailable, number, identity, record, sourceRecords, healingRecords, procRecords } from './combatEvidence'

export interface CombatLastFightSources {
  serveCombat: (opts?: { maxSegments?: number }) => Promise<CombatSnapshot>
  getActiveCharacter: () => CharacterRef | null
}

export async function produceCombatLastFightEvidence(sources: CombatLastFightSources, options: EvidenceOptions = {}): Promise<EvidenceBatch> {
  const { signal, maxRecords } = options
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  if (!hasCharacter(sources, signal)) return { records: [], gaps: ['No active character'] }
  const snap = await sources.serveCombat({ maxSegments: 1 })
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  const unavailableReason = unavailable(snap)
  if (unavailableReason) return { records: [], gaps: [unavailableReason] }
  const fight = snap.selected
  if (!fight) return { records: [], gaps: ['No active fight selected'] }
  const records = [headline(snap, fight), ...damageRecords(fight, maxRecords), ...healingRecords(fight), ...procRecords(fight)]
  return { records, gaps: [records[0].date ? 'Only the segment start is recorded.' : 'No matching segment timestamp is available.'] }
}

function headline(snap: CombatSnapshot, fight: SegmentView): EvidenceRecord {
  return record(`Last Fight ${fight.active ? '(LIVE)' : '(ENDED)'}`,
    `${fight.name} - selected scope total ${number(fight.outTotal)}; ${number(Math.round(fight.outDps))} DPS over ${number(fight.durationSec)}s (${number(fight.activeSec)}s active).`,
    `combat:last-fight-dps:${identity(fight.id)}`, summaryFor(snap, fight)?.startTs)
}

function damageRecords(fight: SegmentView, max?: number): EvidenceRecord[] {
  const own = fight.entities.find(e => e.kind === 'you')
  const ownRecord = record('Personal Damage', own ? `Personal Damage: ${number(own.total)} total; ${number(Math.round(own.dps))} DPS over ${number(fight.durationSec)}s (${number(fight.activeSec)}s active).` : 'No personal damage row in this segment', 'combat:last-fight-personal')
  const groups = fight.entities.filter(e => e.kind === 'member')
  const groupRecord = record('Group Damage', groups.length ? groups.map(e => `${e.name}: ${number(e.total)}`).join('; ') : 'No confirmed group contributors in this snapshot.', 'combat:last-fight-group')
  return [ownRecord, ...sourceRecords(fight, 'Pet Damage', ['pet'], max), groupRecord, ...sourceRecords(fight, 'Ally Pets', ['allyPet'], max), ...sourceRecords(fight, 'Other Combatants', ['other'], max)]
}
