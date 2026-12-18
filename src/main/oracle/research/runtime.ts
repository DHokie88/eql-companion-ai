/** The shared run context and THE pinned transport seam.
 *
 *  budgetGet is the one door to the network: every URL D hands to EQO passes here, where
 *  the call budget and the abort signal are enforced and the URL is re-checked against the
 *  approved-origin table before net.get is ever called. Adapters never touch net directly,
 *  so no source can exceed the budget, outrun the signal, or name an unapproved origin.
 */

import {
  MAX_EVIDENCE_RECORDS,
  MAX_NET_CALLS,
  type ResearchEvidence,
  type ResearchNet
} from './types'
import { isApprovedUrl, isBlockedUrl } from './sources'

export interface AdapterDeps {
  /** The plan's named entity, trimmed; '' when the plan carried none. */
  entity: string
  /** Relevance terms derived from the sanitized plan (entity words first). */
  terms: string[]
  net: ResearchNet
  signal: AbortSignal
  /** Records gathered so far; adapters append through emit(). */
  out: ResearchEvidence[]
  /** The run's call ledger, shared by every source. */
  calls: { count: number }
}

/** One polite, budgeted, approved GET. Null when the run is over, the budget is spent,
 *  the signal fired, or the URL is not on the approved table. A failing fetch is this
 *  source's absence, not the run's: the adapter degrades to no evidence from it. */
export async function budgetGet(
  deps: AdapterDeps,
  url: string
): Promise<{ url: string; text: string } | null> {
  if (deps.signal.aborted || deps.calls.count >= MAX_NET_CALLS) return null
  if (!isApprovedUrl(url) || isBlockedUrl(url)) return null
  deps.calls.count += 1
  try {
    const res = await deps.net.get(url, deps.signal)
    // A call that resolves LATE must not hand content to an adapter after the run is
    // over: the abort decision is re-checked at the moment the answer lands, not only
    // before the call goes out.
    if (deps.signal.aborted) return null
    return res
  } catch {
    return null
  }
}

/** The metadata seam (EQO's eqlmetadata POST), same budget discipline. Null when EQO did
 *  not wire it, the run is over, or it failed: enrichment is optional, never load-bearing. */
export async function budgetMetadata(deps: AdapterDeps, title: string): Promise<string | null> {
  if (!deps.net.metadata || deps.signal.aborted || deps.calls.count >= MAX_NET_CALLS) return null
  deps.calls.count += 1
  try {
    const meta = await deps.net.metadata(title, deps.signal)
    // Same late-answer law as budgetGet: enrichment from a resolved-after-abort call
    // never reaches a record.
    if (deps.signal.aborted) return null
    return meta
  } catch {
    return null
  }
}

/** Append records, de-duplicated by id and capped by the run's record budget. */
export function emit(deps: AdapterDeps, records: readonly ResearchEvidence[]): void {
  for (const record of records) {
    if (deps.out.length >= MAX_EVIDENCE_RECORDS) return
    if (deps.out.some((existing) => existing.id === record.id)) continue
    deps.out.push(record)
  }
}