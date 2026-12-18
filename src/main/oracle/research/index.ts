/** Ask data D: the research entry point EQO calls.
 *
 *  researchEvidence(plan, net, signal) runs the approved sources ONE AT A TIME, in order:
 *  for patch questions the official source goes first. Otherwise visit the wiki, then EQ Legends
 *  Tools zones page, the ordered preferred specialists (eqprogression, everquestguides,
 *  lab1702), the forum, and the official patch notes last. Sequential means the injected
 *  seam's pacing is never raced by D, and the abort signal is honored between every call.
 *
 *  A source that fails, times out, or states nothing about the question contributes
 *  NOTHING: the run degrades to the evidence it already has, and an empty result is the
 *  honest answer when no source had anything useful. Nothing here echoes the question,
 *  invents a fallback, or reaches the network outside the injected seam.
 */

import { MAX_EVIDENCE_RECORDS, type ResearchEvidence, type ResearchNet, type ResearchPlan } from './types'
import { dedupeById, queryTerms } from './evidence'
import type { AdapterDeps } from './runtime'
import { runEqlwiki } from './eqlwiki'
import {
  runEqlegendstoolsZones,
  runEqprogressionLegends,
  runEverquestguidesCombo,
  runLab1702Items
} from './pages'
import { runEqlWikiForum, runOfficialNews } from './community'

/** The sources, in the order a run visits them. */
const SOURCES: readonly ((deps: AdapterDeps) => Promise<void>)[] = [
  runEqlwiki,
  runEqlegendstoolsZones,
  runEqprogressionLegends,
  runEverquestguidesCombo,
  runLab1702Items,
  runEqlWikiForum,
  runOfficialNews
]

/** Gather public research evidence for EQO's sanitized plan. Never throws at the run:
 *  a source's failure is that source's absence. Returns bounded, de-duplicated records;
 *  an empty array when nothing useful was retrieved or the signal fired before any call. */
export async function researchEvidence(
  plan: ResearchPlan,
  net: ResearchNet,
  signal: AbortSignal
): Promise<ResearchEvidence[]> {
  if (signal.aborted) return []
  const entity = (plan.entity ?? '').trim()
  const terms = queryTerms({ query: plan.query, entity: entity.length > 0 ? entity : undefined })
  const out: ResearchEvidence[] = []
  const deps: AdapterDeps = { entity, terms, net, signal, out, calls: { count: 0 } }
  if (entity.length > 0 || terms.length > 0) {
    // A patch question needs the official article before the network or citation budget fills.
    const ordered = /\bpatch notes$/i.test(plan.query)
      ? [runOfficialNews, ...SOURCES.filter(source => source !== runOfficialNews)]
      : SOURCES
    for (const run of ordered) {
      if (signal.aborted) break
      try {
        await run(deps)
      } catch {
        // A source that throws is this source's absence, never the run's failure: the
        // research degrades to the evidence it already has. EQO's seam owns logging.
      }
    }
  }
  return dedupeById(out).slice(0, MAX_EVIDENCE_RECORDS)
}

export type { ResearchEvidence, ResearchPlan, ResearchNet, EvidenceKind } from './types'
export { MAX_EVIDENCE_RECORDS, MAX_EVIDENCE_TEXT, MAX_NET_CALLS } from './types'