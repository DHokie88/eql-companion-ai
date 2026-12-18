import type { SpellClass, SpellMetric } from '../../../shared/spellLibrary'
import type { SpellAnalysisSort, SpellRankingCategory } from '../../../shared/spellAnalysis'

/** A plain evidence record. Ids are stable and unique by kind; dates are ISO or null, never fabricated. */
export type ClientEvidenceKind = 'character' | 'client' | 'history' | 'web' | 'notes'
export interface ClientEvidenceRecord {
  kind: ClientEvidenceKind
  title: string
  text: string
  attribution: string
  date: string | null
  url: string | null
  id: string
}

/** Typed seam mirroring SpellLibraryService.query. Tests inject the real in-process engine; production injects the live service. */
export type ClientEvidenceQuery = <T>(method: string, query: object) => Promise<T>

export type ClientEvidenceRoute = 'rankings' | 'byLevel' | 'detail' | 'compare' | 'search'

export interface SpellNameQuery { name: string; rank?: string }

export interface ClientEvidenceIntent {
  relevant: boolean
  route: ClientEvidenceRoute
  metric: SpellMetric
  /** Undefined when the question stated no category; the rankings route defaults it to 'dd'. */
  category?: SpellRankingCategory
  sortBy: SpellAnalysisSort
  classes: SpellClass[]
  level?: number
  zeroMana: boolean
  names: SpellNameQuery[]
  text: string
}

export const SPELL_ATTRIBUTION = 'EQ Legends client spell catalog (Spell Library)'
/** The service page-size ceiling (queryValidation.pageArgs). Full rankings page through at this width. */
export const PAGE_SIZE = 200
/** Guard against a lying total; the real catalog is ~2k spells, so 50 pages is 10k rows. */
export const MAX_PAGES = 50
/** Listing cap for search-route answers. Truncation is always disclosed with a note record. */
export const SEARCH_CAP = 50
/** Same-name candidate cap per detail question. Overflow is disclosed, never silently dropped. */
export const DETAIL_CANDIDATE_CAP = 8

/**
 * Evaluation level when the question states none: the app's browse fallback ceiling
 * (renderer LEVEL_MAX 65, the Leveling tab cap). Main cannot import renderer modules,
 * so the value is mirrored here; if the renderer ceiling moves, this must follow.
 */
export const DEFAULT_EVALUATION_LEVEL = 65