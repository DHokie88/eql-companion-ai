import type { SpellDataset } from '../../../shared/spellLibrary'
import { throwIfAborted } from './abort'
import { MAX_PAGES, type ClientEvidenceQuery } from './types'

interface Paged { records: unknown[]; total: number; dataset: SpellDataset | null }

export interface Collected<R, X extends Paged> {
  rows: R[]
  total: number
  dataset: SpellDataset | null
  truncated: boolean
  first: X
}

interface PageState<R, X extends { records: R[]; total: number; dataset: SpellDataset | null }> {
  rows: R[]
  total: number
  dataset: SpellDataset | null
  snapshotId: string | undefined
  first: X | null
}

function absorb<R, X extends { records: R[]; total: number; dataset: SpellDataset | null }>(state: PageState<R, X>, result: X): void {
  state.first ??= result
  state.dataset = result.dataset ?? state.dataset
  state.snapshotId ??= result.dataset?.snapshotId
  state.total = result.total
  state.rows.push(...result.records)
}

function stopAfterPage<R, X extends { records: R[]; total: number; dataset: SpellDataset | null }>(state: PageState<R, X>, cap: number | undefined): boolean {
  if (state.rows.length >= state.total) return true
  return cap !== undefined && state.rows.length >= cap
}

/**
 * Pages through the service's FULL result set; a ranking never ships a top excerpt.
 * The first response pins the snapshot (or a seed carries one in), so later pages and
 * sibling group queries read one consistent catalog even if a new one publishes mid-run.
 * `cap` bounds listings only; `truncated` then discloses what was left out.
 */
export async function collectPaged<R, X extends { records: R[]; total: number; dataset: SpellDataset | null }>(
  signal: AbortSignal, query: ClientEvidenceQuery, method: string,
  options: { build: (page: number, snapshotId: string | undefined) => object; cap?: number; seedSnapshotId?: string }
): Promise<Collected<R, X>> {
  throwIfAborted(signal)
  const state: PageState<R, X> = { rows: [], total: 0, dataset: null, snapshotId: options.seedSnapshotId, first: null }
  for (let page = 1; page <= MAX_PAGES; page++) {
    throwIfAborted(signal)
    const result = await query<X>(method, options.build(page, state.snapshotId))
    throwIfAborted(signal)
    absorb(state, result)
    if (result.records.length === 0 || stopAfterPage(state, options.cap)) break
  }
  if (state.first === null) throw new Error('collectPaged received no page')
  const capped = options.cap !== undefined && state.rows.length > options.cap ? state.rows.slice(0, options.cap) : state.rows
  return { rows: capped, total: state.total, dataset: state.dataset, truncated: capped.length < state.total, first: state.first }
}