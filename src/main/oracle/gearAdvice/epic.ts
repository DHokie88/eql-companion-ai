// ============================================================================
// gearAdvice epic — the class epic's next step, order, keep and duplicates, and
// overview, computed by the REAL shared modules: `epicQuestsByClass` finds the
// page, `EPIC_FACTS` names the weapon and links the guide, `epicReward` splits
// the weapon from the rest, `epicKeyPieces` + `keyPiecesHeld` read what the
// character holds, and `questProgress` + `epicStepSummary` state the steps.
//
// WHAT THIS CANNOT SAY, AND SAYS: completion from TURN-INS needs the log's
// turn-in events (NPC plus the items each trade carried) so the giver join can
// run, and the main-process evidence path does not read that lane. So the steps
// below are lit by items the character HOLDS and ticked BY HAND, and the record
// says so rather than implying a completion it cannot witness.
// ============================================================================

import type { ClassName } from '../../../shared/questIndex'
import {
  EPIC_FACTS,
  epicKeyPieces,
  epicQuestsByClass,
  epicReward,
  epicStepSummary,
  keyPiecesHeld,
  myEpicClasses
} from '../../../shared/epics'
import { questProgress } from '../../../shared/questProgress'
import type { QuestEntry } from '../../../shared/questTypes'
import { equippedEvidence, heldKeySet, recordOutcome } from './equipped'
import { joinCapped, makeRecord } from './records'
import type { GearRun } from './types'

const EPIC_ATTRIBUTION =
  'EQ Oracle epic reference: src/shared/epics.ts + src/shared/questProgress.ts over the bundled quest catalog'

export async function epicStep(run: GearRun): Promise<void> {
  const quests = await run.facts.quests()
  recordOutcome(run, quests)
  if (quests.status !== 'ok') return
  const cls = await run.facts.classEvidence()
  if (cls.classes.length === 0) {
    run.gap('epic classes', 'no class is on record, so the epic pages for this character cannot be chosen; the epic step is withheld rather than guessed at')
    return
  }
  const mine = myEpicClasses(cls.classes)
  if (mine.length === 0) {
    run.gap('epic classes', `the classes on record (${cls.classes.join(', ')}) resolve to no canonical epic class, so no epic page can be chosen`)
    return
  }
  const byClass = epicQuestsByClass(quests.value.quests)
  const evidence = await equippedEvidence(run)
  const held = evidence === null ? new Set<string>() : heldKeySet(evidence.heldCounts)
  if (evidence === null) {
    run.gap('epic key pieces', 'no inventory dump, so held key pieces are unknown; the epic reads as holding none of them, which is an absence of evidence and not a statement')
  }
  const ticks = await handTicks(run)
  for (const name of mine) {
    epicForClass(run, { name, quest: byClass.get(name) ?? null, held, ticks })
  }
}

interface EpicArgs {
  name: ClassName
  quest: QuestEntry | null
  held: ReadonlySet<string>
  ticks: ReadonlyMap<string, readonly number[]>
}

function epicForClass(run: GearRun, a: EpicArgs): void {
  const facts = EPIC_FACTS[a.name]
  const reward = epicReward(a.name, a.quest)
  const pieces = epicKeyPieces(a.quest, a.held)
  const lines = [`${a.name} epic: ${facts.weapons.join(', ')}`]
  if (a.quest === null) {
    lines.push('The bundled quest catalog has no epic quest page for this class, so the step order cannot be read.')
    run.add(makeRecord({
      kind: 'character',
      title: `${a.name} epic`,
      text: joinCapped(lines, 12),
      attribution: EPIC_ATTRIBUTION,
      date: null,
      url: facts.guideUrl
    }))
    return
  }
  const pageTicks = a.ticks.get(a.quest.page) ?? []
  const progress = questProgress(a.quest, { held: a.held, turnIns: [] }, pageTicks)
  const summary = epicStepSummary(progress.done, progress.total)
  lines.push(`Overview: ${summary.text} (${String(summary.percent)}%)`)
  lines.push(`Key pieces held: ${String(keyPiecesHeld(pieces))} of ${String(pieces.length)}`)
  for (const piece of pieces.slice(0, 8)) {
    lines.push(`${piece.held ? 'hold' : 'need'}: ${piece.name}`)
  }
  if (pieces.length > 8) lines.push(`...and ${String(pieces.length - 8)} more key pieces`)
  if (reward.alongTheWay.length > 0) {
    lines.push(`Rewards along the way: ${reward.alongTheWay.slice(0, 6).join(', ')}`)
  }
  const next = nextStep(a.quest, progress.auto, pageTicks)
  lines.push(next === null
    ? 'Next step: none left in the catalog walkthrough.'
    : `Next step (${String(next + 1)}): ${a.quest.steps?.[next] ?? 'the catalog states no text for this step'}`)
  lines.push('Steps are lit by items held and ticked by hand; turn-in completion is not readable from this path.')
  run.add(makeRecord({
    kind: 'character',
    title: `${a.name} epic`,
    text: joinCapped(lines, 24),
    attribution: EPIC_ATTRIBUTION,
    date: null,
    url: facts.guideUrl
  }))
  run.used(EPIC_ATTRIBUTION)
}

/**
 * The first catalog step the character has not satisfied: not lit by the log's
 * auto steps and not ticked by hand. `questProgress` states `auto` and the
 * ticks; this only reads them in order, it does not re-derive either.
 */
function nextStep(
  quest: QuestEntry,
  auto: ReadonlySet<number>,
  ticks: readonly number[]
): number | null {
  const steps = quest.steps ?? []
  const done = new Set<number>(auto)
  for (const t of ticks) if (t >= 0 && t < steps.length) done.add(t)
  for (let i = 0; i < steps.length; i++) {
    if (!done.has(i)) return i
  }
  return null
}

/** The player's own hand ticks per quest page, from the persisted quest tracker. */
async function handTicks(run: GearRun): Promise<Map<string, readonly number[]>> {
  const outcome = await run.facts.progress()
  recordOutcome(run, outcome)
  const out = new Map<string, readonly number[]>()
  if (outcome.status !== 'ok') return out
  for (const pin of outcome.value.questPins ?? []) {
    out.set(pin.page, pin.ticks)
  }
  return out
}