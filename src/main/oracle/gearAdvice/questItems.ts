// ============================================================================
// gearAdvice quest items — the keep and duplicate read. Two real predicates and
// one real join: `isKept`/`isAcquisition` (src/shared/lootDisposition.ts) decide
// which loot-lane rows still mean "you have this", `heldCountsFromDump` (via the
// equipped fold) says what is in the bags, and `buildQuestsByItem`
// (src/shared/questIndex.ts) says which of those keys a catalog quest actually
// requires. A key held more than once while a quest needs one is a DUPLICATE and
// is named as one; a sold or destroyed row is not counted as held by the loot
// lane, which is exactly the distinction that predicate exists to keep.
// ============================================================================

import { buildQuestsByItem, questItemKey } from '../../../shared/questIndex'
import { isAcquisition, isKept } from '../../../shared/lootDisposition'
import type { QuestData } from '../../../shared/questTypes'
import { equippedEvidence, foldedCounts, recordOutcome } from './equipped'
import { joinCapped, makeRecord } from './records'
import type { DepOutcome, GearRun, LootRowFact } from './types'

const QUEST_ATTRIBUTION =
  'EQ Oracle quest items: src/shared/lootDisposition.ts + src/shared/questIndex.ts over the inventory dump and the bundled quest catalog'

export async function questItemsStep(run: GearRun): Promise<void> {
  const [quests, loot] = await Promise.all([run.facts.quests(), run.facts.lootRows()])
  recordOutcome(run, quests)
  recordOutcome(run, loot)
  const evidence = await equippedEvidence(run)
  if (evidence === null && quests.status !== 'ok' && loot.status !== 'ok') {
    run.gap('quest items', 'no inventory dump, no quest catalog and no loot-lane rows are readable, so the keep and duplicate read has no witness at all')
    return
  }
  const required = quests.status === 'ok' ? requiredKeys(quests.value) : new Map<string, string[]>()
  const lines: string[] = []
  lines.push(...dispositionLines(run, loot))
  lines.push(...duplicateLines(evidence, required))
  if (lines.length === 0) {
    run.gap('quest items', 'nothing to report: no held quest items, no duplicates and no loot-lane dispositions were readable')
    return
  }
  run.add(makeRecord({
    kind: 'character',
    title: 'Quest items: keep and duplicates',
    text: joinCapped(lines, 20),
    attribution: QUEST_ATTRIBUTION,
    date: evidence?.loadedAt ?? null,
    url: null
  }))
}

/** Which keys a catalog quest REQUIRES, mapped to the quest pages that need them. */
function requiredKeys(catalog: QuestData): Map<string, string[]> {
  const byItem = buildQuestsByItem(catalog)
  const out = new Map<string, string[]>()
  for (const [key, refs] of byItem) {
    const pages = refs.filter((r) => r.role === 'required').map((r) => r.quest.page)
    if (pages.length > 0) out.set(key, pages)
  }
  return out
}

/**
 * Which loot-lane rows still mean "held". `isKept` is the ownership answer and
 * `isAcquisition` the drop answer; a row can be one and not the other (a sold
 * item did drop and is not in the bags), so both counts are stated.
 */
function dispositionLines(run: GearRun, loot: DepOutcome<readonly LootRowFact[]>): string[] {
  if (loot.status !== 'ok') return []
  let kept = 0
  let acquired = 0
  for (const row of loot.value) {
    if (isKept(row)) kept += 1
    if (isAcquisition(row)) acquired += 1
  }
  run.used('src/shared/lootDisposition.ts isKept() + isAcquisition()')
  return [
    `Loot-lane rows: ${String(loot.value.length)}; still held (isKept): ${String(kept)}; acquisitions (isAcquisition): ${String(acquired)}`,
    'These are event counts, not current bag totals. Ownership requires the inventory dump.'
  ]
}

/**
 * Duplicates: a bag key held more than once whose folded key a quest requires.
 * The quest asks for one; the second copy is surplus until another quest claims
 * it, and saying so is the whole point of the read.
 */
function duplicateLines(
  evidence: { heldCounts: Record<string, number> } | null,
  required: ReadonlyMap<string, string[]>
): string[] {
  if (evidence === null) return []
  const folded = foldedCounts(evidence.heldCounts)
  const lines: string[] = []
  let distinct = 0
  for (const [raw, count] of Object.entries(evidence.heldCounts)) {
    const key = questItemKey(raw)
    if (!required.has(key)) continue
    distinct += 1
    if (count <= 1) continue
    const total = folded.get(key) ?? count
    lines.push(`${raw} x${String(count)}: duplicate (a quest requires it; ${String(total)} held under this key)`)
  }
  lines.unshift(`Quest-required keys held: ${String(distinct)}`)
  return lines
}