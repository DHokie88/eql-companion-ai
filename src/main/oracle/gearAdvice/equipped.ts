// ============================================================================
// gearAdvice equipped — the ONE read of the inventory dump, folded through
// the real in-app modules (equippedHosts, ownershipPayload,
// heldCountsFromDump) and shared by every step that needs the worn set,
// held counts or key pieces. Memoized on the run: two steps never observe
// two different reads of the same dump.
// ============================================================================

import type { HeldCounts } from '../../../shared/progressState'
import { equippedHosts } from '../../../shared/planner/inventorySlots'
import { ownershipPayload } from '../../../shared/planner/ownership'
import { heldCountsFromDump } from '../../../shared/outputs/inventory'
import { questItemKey } from '../../../shared/questIndex'
import type { LoadedInventoryDump } from '../../outputs/index'
import type { DepOutcome, EquippedEvidence, GearRun } from './types'

/** Record a dep answer: its source when it read, its exact gap when it could not. */
export function recordOutcome<T>(run: GearRun, outcome: DepOutcome<T>): void {
  if (outcome.status === 'ok') run.used(outcome.source)
  else run.gap(outcome.source, outcome.reason)
}

export async function equippedEvidence(run: GearRun): Promise<EquippedEvidence | null> {
  if (run.equipped !== null) return run.equipped
  const outcome = await run.facts.dump()
  recordOutcome(run, outcome)
  if (outcome.status !== 'ok' || outcome.value === null) return null
  const loaded: LoadedInventoryDump = outcome.value
  const ownership = ownershipPayload(loaded)
  const evidence: EquippedEvidence = {
    hosts: equippedHosts(loaded.dump),
    heldCounts: heldCountsFromDump(loaded.dump),
    loadedAt: loaded.loadedAt,
    path: loaded.path,
    ownedKeys: ownership.entries.length,
    uncountedRings: ownership.uncounted.map((ring) => ring.category)
  }
  run.used(
    'src/shared/planner/inventorySlots.ts equippedHosts() + src/shared/planner/ownership.ts ownershipPayload() + src/shared/outputs/inventory.ts heldCountsFromDump()'
  )
  run.equipped = evidence
  return evidence
}

/**
 * The held counts folded onto quest-item keys: the same questItemKey fold
 * (rename overlay, base name, lowercase) the quest tab joins on, so a dump
 * row and a quest requirement meet on one key.
 */
export function heldKeySet(counts: HeldCounts): Set<string> {
  const out = new Set<string>()
  for (const key of Object.keys(counts)) out.add(questItemKey(key))
  return out
}

/** Held counts summed per folded key: the duplicates read (a key over 1). */
export function foldedCounts(counts: HeldCounts): Map<string, number> {
  const out = new Map<string, number>()
  for (const [key, count] of Object.entries(counts)) {
    const folded = questItemKey(key)
    out.set(folded, (out.get(folded) ?? 0) + count)
  }
  return out
}