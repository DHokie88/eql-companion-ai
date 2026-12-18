import type { EvidenceRecord, EvidenceOptions, EvidenceBatch, CombatSnapshot, CharacterRef, ModuleSnapshot } from './types'
import { hasCharacter, selected, unavailable, number, identity, record } from './combatEvidence'

export interface PetSources {
  serveCombat: () => Promise<CombatSnapshot>
  getActiveCharacter: () => CharacterRef | null
  /** Accepted for caller compatibility; charm inference is not derivable from it. */
  serveModule?: (moduleId: string) => Promise<ModuleSnapshot | null>
}

export async function producePetEvidence(sources: PetSources, options: EvidenceOptions = {}): Promise<EvidenceBatch> {
  const { signal } = options
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  if (!hasCharacter(sources, signal)) return { records: [], gaps: ['No active character'] }
  const snap = await sources.serveCombat()
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  const unavailableReason = unavailable(snap)
  if (unavailableReason) return { records: [], gaps: [unavailableReason] }
  const fight = selected(snap)
  if (!fight) return { records: [], gaps: ['No selected combat segment'] }
  const pets = fight.entities.filter(e => e.kind === 'pet')
  const records = pets.map(petRecord)
  if (!pets.length) records.push(record('Pet Attribution', 'No attributed pet row in the selected segment. An unbound pet may still be invisible to the meter.', 'pet:none'))
  if (snap.petNudge) records.push(record('Unbound Pets', 'Pet summoned: order it once or type /pet who leader so the meter can see it.', 'pet:nudge'))
  return { records, gaps: ['Combat ownership does not establish charm status; a charmed roster is unavailable in this contract.'] }
}

function petRecord(e: { id: string; name: string; total: number; dps: number; hits: number; crits: number }): EvidenceRecord {
  return record('Pet Attribution', `${e.name}: ${number(e.total)} total; ${number(Math.round(e.dps))} DPS; ${e.hits} hits, ${e.crits} critical hits.`, `pet:active:${identity(e.id)}`)
}
