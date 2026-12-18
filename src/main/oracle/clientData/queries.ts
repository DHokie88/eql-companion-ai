import { DEFAULT_SPELL_ANALYSIS } from '../../../shared/spellAnalysis'
import type { SpellAnalysisSort, SpellByLevelQuery, SpellRankingsQuery } from '../../../shared/spellAnalysis'
import type { SpellBrowseType, SpellComparisonQuery, SpellDetailQuery, SpellSearchQuery } from '../../../shared/spellLibrary'
import { DEFAULT_EVALUATION_LEVEL, PAGE_SIZE, type ClientEvidenceIntent } from './types'

/** The level a question is evaluated at: the stated one, or the documented browse fallback. */
export function evaluationLevel(intent: ClientEvidenceIntent): number {
  return intent.level ?? DEFAULT_EVALUATION_LEVEL
}

interface PageOptions {
  page: number
  snapshotId?: string
  sortBy?: SpellAnalysisSort
  group?: 'ranked' | 'zero-mana'
}

/**
 * Every builder sends only fields the service's own validators accept, and carries
 * the question's parsed filters so no group query can silently drop them.
 */
export function rankingsQuery(intent: ClientEvidenceIntent, options: PageOptions): SpellRankingsQuery {
  const query: SpellRankingsQuery = {
    level: evaluationLevel(intent), categoryTab: intent.category ?? 'dd', sortBy: options.sortBy ?? intent.sortBy,
    direction: 'desc', group: options.group ?? 'ranked', analysis: DEFAULT_SPELL_ANALYSIS,
    page: options.page, pageSize: PAGE_SIZE
  }
  if (intent.classes.length > 0) query.classes = intent.classes
  if (options.snapshotId) query.snapshotId = options.snapshotId
  return query
}

export function byLevelQuery(intent: ClientEvidenceIntent, options: { page: number; snapshotId?: string }): SpellByLevelQuery {
  const query: SpellByLevelQuery = { level: evaluationLevel(intent), view: 'at', page: options.page, pageSize: PAGE_SIZE }
  if (intent.classes.length > 0) query.classes = intent.classes
  if (options.snapshotId) query.snapshotId = options.snapshotId
  return query
}

export function searchQuery(intent: ClientEvidenceIntent, options: {
  page: number; snapshotId?: string; text?: string; type?: SpellBrowseType
}): SpellSearchQuery {
  const query: SpellSearchQuery = { page: options.page, pageSize: PAGE_SIZE }
  const text = options.text ?? (intent.text || undefined)
  if (text) query.text = text
  if (intent.classes.length > 0) query.classes = intent.classes
  if (options.type) query.type = options.type
  if (intent.zeroMana) query.mana = 'free'
  if (intent.level) query.level = intent.level
  if (options.snapshotId) query.snapshotId = options.snapshotId
  return query
}

export function detailQuery(id: number, intent: ClientEvidenceIntent, snapshotId?: string): SpellDetailQuery {
  const query: SpellDetailQuery = { id, level: evaluationLevel(intent), analysis: DEFAULT_SPELL_ANALYSIS, includeEffects: true }
  if (snapshotId) query.snapshotId = snapshotId
  return query
}

export function compareQuery(ids: number[], intent: ClientEvidenceIntent, snapshotId?: string): SpellComparisonQuery {
  const query: SpellComparisonQuery = { ids, level: evaluationLevel(intent), metric: 'auto' }
  if (snapshotId) query.snapshotId = snapshotId
  return query
}