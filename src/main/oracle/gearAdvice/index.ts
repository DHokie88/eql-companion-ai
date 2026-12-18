// ============================================================================
// gearAdvice entrypoint — `gearEvidence(question, signal, deps?)`.
//
// THE CONTRACT, IN ONE PLACE:
//   * an IRRELEVANT question gets a cheap empty [] — no note, no blocklist, no
//     echo of the question. The relevance gate (focus.ts) is a substring scan
//     that loads nothing.
//   * a RELEVANT question runs the steps it admits, in order, checking the
//     signal before every one. An abort up front returns [] without touching a
//     single dep; an abort between steps stops the run and says so.
//   * every record is a plain { kind, title, text, attribution, date, url, id }
//     with a content-hashed id (no counters, no clocks). Primary character
//     gear/progression records are kind 'character'; the sources-and-gaps
//     disclosure is kind 'notes'.
//   * a missing runtime source is DISCLOSED, never fabricated: the run carries a
//     gaps ledger and the last record names every source it used and every source
//     it could not reach, with the reason.
// ============================================================================

import { aaStep } from './aa'
import { defaultGearEvidenceDeps } from './deps'
import { epicStep } from './epic'
import { makeFacts } from './facts'
import { expandSteps, questionFocus, type StepId } from './focus'
import { characterStep, equippedStep, upgradesStep } from './gearSteps'
import { joinCapped, dedupeById, limitRecords, makeRecord, type GearEvidenceRecord } from './records'
import { plansStep } from './plans'
import { progressionStep } from './progression'
import { questItemsStep } from './questItems'
import { skyStep } from './sky'
import type { GearEvidenceDeps, GearRun } from './types'

export type { GearEvidenceRecord } from './records'
export type { GearEvidenceDeps } from './types'
export { defaultGearEvidenceDeps } from './deps'

/** The step table: one entry per StepId, so the dispatcher cannot drift from the gate. */
const STEPS: Readonly<Record<StepId, (run: GearRun) => Promise<void>>> = {
  character: characterStep,
  equipped: equippedStep,
  plans: plansStep,
  upgrades: upgradesStep,
  epic: epicStep,
  questItems: questItemsStep,
  sky: skyStep,
  progression: progressionStep,
  aa: aaStep
}

export async function gearEvidence(
  question: string,
  signal: AbortSignal,
  deps: GearEvidenceDeps = defaultGearEvidenceDeps()
): Promise<GearEvidenceRecord[]> {
  if (signal.aborted) return []
  const focus = questionFocus(question)
  if (focus.length === 0) return []
  const run = makeRun(deps, signal)
  let aborted = false
  for (const step of expandSteps(focus)) {
    if (signal.aborted) {
      aborted = true
      break
    }
    await STEPS[step](run)
  }
  if (aborted) {
    run.gap('run aborted', 'the caller aborted the signal between steps, so the steps after the last completed one did not run and their evidence is absent rather than empty')
  }
  addDisclosure(run)
  return limitRecords(dedupeById(run.records))
}

function makeRun(deps: GearEvidenceDeps, signal: AbortSignal): GearRun {
  const records: GearEvidenceRecord[] = []
  const sources: string[] = []
  const gaps: string[] = []
  return {
    facts: makeFacts(deps),
    signal,
    records,
    sources,
    gaps,
    equipped: null,
    add(record, position) {
      if (position === 'front') records.unshift(record)
      else records.push(record)
    },
    used(source) {
      if (!sources.includes(source)) sources.push(source)
    },
    gap(source, reason) {
      const line = `${source}: ${reason}`
      if (!gaps.includes(line)) gaps.push(line)
    }
  }
}

/**
 * The disclosure: what this run actually read, and what it could not reach and
 * why. Emitted last so a reader of the records sees the evidence before its own
 * provenance, and bounded like every other record.
 */
function addDisclosure(run: GearRun): void {
  const lines: string[] = []
  if (run.sources.length === 0) {
    lines.push('Sources used: none; every step this question admitted found no readable source.')
  } else {
    lines.push(`Sources used: ${String(run.sources.length)}`)
    lines.push(...run.sources.map((s) => `  - ${s}`))
  }
  if (run.gaps.length === 0) lines.push('Gaps: none disclosed for this question.')
  else {
    lines.push(`Gaps and unavailable functions: ${String(run.gaps.length)}`)
    lines.push(...run.gaps.map((g) => `  - ${g}`))
  }
  run.add(makeRecord({
    kind: 'notes',
    title: 'Evidence sources and gaps',
    text: joinCapped(lines, 40),
    attribution: 'EQ Oracle gear evidence pipeline (src/main/oracle/gearAdvice)',
    date: null,
    url: null
  }))
}