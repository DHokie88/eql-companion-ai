import type { SpellAnalysisSort, SpellRankingCategory, SpellRankingRow } from '../../../shared/spellAnalysis'
import type { ClientSpellRecord, SpellCalculation, SpellComparisonResult, SpellDataset, SpellDetailResult, SpellSummary } from '../../../shared/spellLibrary'
import { SPELL_ATTRIBUTION, type ClientEvidenceIntent, type ClientEvidenceRecord } from './types'

/** The source date is the dataset's own firstObserved. Absent means null, never a fabricated clock reading. */
export function datasetDate(dataset: SpellDataset | null | undefined): string | null {
  return dataset?.firstObserved ?? null
}

/** Ids key on the catalog row id, never the name: same-name rows are distinct spells. */
export function spellRecordId(route: string, id: number): string {
  return `client:${route}:${id}`
}
export function compareRecordId(ids: number[]): string {
  return `client:compare:${[...ids].sort((a, b) => a - b).join('-')}`
}
export function spellTitle(name: string, rank?: string | null): string {
  return rank && !name.toLowerCase().endsWith(` ${rank.toLowerCase()}`) ? `${name} ${rank}` : name
}
export function noteRecord(id: string, title: string, text: string, date: string | null): ClientEvidenceRecord {
  return { kind: 'notes', title, text, attribution: SPELL_ATTRIBUTION, date, url: null, id: `notes:${id}` }
}

function pushIf(parts: string[], condition: boolean, value: string): void {
  if (condition) parts.push(value)
}

function classLine(classes: ClientSpellRecord['classes']): string {
  const lines = classes.map((entry) => `${entry.code} ${entry.level}`)
  return lines.length > 6 ? `Classes: ${lines.slice(0, 6).join(', ')} (+${lines.length - 6} more)` : `Classes: ${lines.join(', ')}`
}

function metricWord(calc: SpellCalculation): string {
  return calc.metric === 'healing' ? 'healing' : 'damage'
}

function totalOf(calc: SpellCalculation): string {
  return calc.total === null ? 'unavailable' : String(calc.total)
}

interface RankingOptions {
  zeroMana: boolean
  categoryTab: SpellRankingCategory
  sortBy: SpellAnalysisSort
  level: number
  dataset: SpellDataset | null
}

function filterLine(intent: ClientEvidenceIntent, options: RankingOptions): string {
  const classes = intent.classes.length > 0 ? `classes ${intent.classes.join('/')}` : 'all classes'
  return `Filters: level ${options.level}, ${classes}, ${options.categoryTab}, sorted by ${options.sortBy}`
}

function valueLine(calc: SpellCalculation, zeroMana: boolean): string {
  const parts = [`Total ${metricWord(calc)}: ${totalOf(calc)}`]
  if (zeroMana) parts.push('Free spell (zero mana)')
  else if (calc.mana > 0) {
    parts.push(`Mana: ${calc.mana}`)
    pushIf(parts, calc.perMana !== null, `Per mana: ${(calc.perMana ?? 0).toFixed(2)}`)
  } else parts.push('Mana: 0')
  return parts.join(' | ')
}

function timingLine(calc: SpellCalculation): string {
  const timing = calc.analysis?.timing
  if (!timing) return ''
  const parts: string[] = []
  pushIf(parts, timing.castMs > 0, `Cast: ${(timing.castMs / 1000).toFixed(1)}s`)
  pushIf(parts, timing.recoveryMs > 0, `Recovery: ${(timing.recoveryMs / 1000).toFixed(1)}s`)
  pushIf(parts, timing.recastMs > 0, `Recast: ${(timing.recastMs / 1000).toFixed(1)}s`)
  pushIf(parts, timing.deliveryMs !== null && timing.deliveryMs > 0, `Duration: ${((timing.deliveryMs ?? 0) / 1000).toFixed(1)}s`)
  // The service names this field 'rate' and states no unit; the label claims none either.
  pushIf(parts, timing.rate !== null, `Rate: ${(timing.rate ?? 0).toFixed(2)}`)
  return parts.join(' | ')
}

function analysisFacts(calc: SpellCalculation): string[] {
  const parts: string[] = []
  const analysis = calc.analysis
  pushIf(parts, analysis?.waves !== null && analysis?.waves !== undefined, `Waves: ${analysis?.waves}`)
  pushIf(parts, (analysis?.effectiveTargets ?? 0) > 0, `Targets: ${analysis?.effectiveTargets}`)
  pushIf(parts, (analysis?.hits ?? 0) > 0, `Hits: ${analysis?.hits}`)
  return parts
}

function numericFacts(calc: SpellCalculation): string[] {
  const parts: string[] = []
  pushIf(parts, calc.ticks !== null && calc.ticks > 0, `Ticks: ${calc.ticks}`)
  pushIf(parts, calc.durationTicks !== null && calc.durationTicks !== undefined && calc.durationTicks > 0,
    `Duration ticks: ${calc.durationTicks} (6s each)`)
  parts.push(...analysisFacts(calc))
  return parts
}

function factLine(row: SpellRankingRow, calc: SpellCalculation): string {
  const parts = numericFacts(calc)
  pushIf(parts, Boolean(calc.effectSummary), `Effects: ${calc.effectSummary ?? ''}`)
  parts.push(classLine(row.classes))
  return parts.join(' | ')
}

export function rankingRecord(row: SpellRankingRow, intent: ClientEvidenceIntent, options: RankingOptions): ClientEvidenceRecord {
  const text = [filterLine(intent, options), valueLine(row.calculation, options.zeroMana),
    timingLine(row.calculation), factLine(row, row.calculation)].filter((part) => part.length > 0).join(' | ')
  return { kind: 'client', title: spellTitle(row.name, row.rank), text, attribution: SPELL_ATTRIBUTION,
    date: datasetDate(options.dataset), url: null, id: spellRecordId('rankings', row.id) }
}

function summaryFacts(row: SpellSummary): string[] {
  const parts: string[] = [`Learned at level: ${row.learnedLevel ?? 'unknown'}`]
  pushIf(parts, row.mana > 0, `Mana: ${row.mana}`)
  pushIf(parts, row.mana === 0, 'Mana: 0 (free)')
  pushIf(parts, Boolean(row.category), `Category: ${row.category ?? ''}`)
  pushIf(parts, Boolean(row.subcategory), `Subcategory: ${row.subcategory ?? ''}`)
  pushIf(parts, Boolean(row.spellType ?? row.typeLabel), `Type: ${row.typeLabel ?? row.spellType ?? ''}`)
  pushIf(parts, Boolean(row.description), `Description: ${row.description ?? ''}`)
  return parts
}

export function byLevelRecord(row: SpellSummary, dataset: SpellDataset | null): ClientEvidenceRecord {
  return { kind: 'client', title: spellTitle(row.name, row.rank), text: summaryFacts(row).join(' | '),
    attribution: SPELL_ATTRIBUTION, date: datasetDate(dataset), url: null, id: spellRecordId('byLevel', row.id) }
}

export function searchRecord(row: SpellSummary, dataset: SpellDataset | null): ClientEvidenceRecord {
  return { kind: 'client', title: spellTitle(row.name, row.rank), text: summaryFacts(row).join(' | '),
    attribution: SPELL_ATTRIBUTION, date: datasetDate(dataset), url: null, id: spellRecordId('search', row.id) }
}

function detailFacts(record: ClientSpellRecord): string[] {
  const parts: string[] = []
  pushIf(parts, Boolean(record.description), `Description: ${record.description}`)
  parts.push(record.beneficial ? 'Type: beneficial' : 'Type: detrimental')
  pushIf(parts, record.mana > 0, `Mana: ${record.mana}`)
  pushIf(parts, record.mana === 0, 'Mana: 0 (free)')
  pushIf(parts, Boolean(record.category), `Category: ${record.category}`)
  pushIf(parts, Boolean(record.subcategory), `Subcategory: ${record.subcategory}`)
  pushIf(parts, record.castMs > 0, `Cast: ${(record.castMs / 1000).toFixed(1)}s`)
  pushIf(parts, record.recoveryMs > 0, `Recovery: ${(record.recoveryMs / 1000).toFixed(1)}s`)
  pushIf(parts, record.recastMs > 0, `Recast: ${(record.recastMs / 1000).toFixed(1)}s`)
  parts.push(classLine(record.classes))
  const effects = record.effects.slice(0, 6).map((effect) => `slot ${effect.slot}: spa ${effect.spa}, base ${effect.base}`)
  pushIf(parts, effects.length > 0, effects.length < record.effects.length
    ? `Effects: ${effects.join('; ')} (+${record.effects.length - effects.length} more)`
    : `Effects: ${effects.join('; ')}`)
  return parts
}

export function detailRecord(result: SpellDetailResult): ClientEvidenceRecord | null {
  const record = result.record
  if (!record) return null
  const parts = detailFacts(record)
  const calc = result.calculations?.[0]
  if (calc) {
    parts.push(`Total ${metricWord(calc)}: ${totalOf(calc)}`)
    pushIf(parts, calc.mana > 0 && calc.perMana !== null, `Per mana: ${(calc.perMana ?? 0).toFixed(2)}`)
  }
  return { kind: 'client', title: spellTitle(record.name, record.rank), text: parts.join(' | '),
    attribution: SPELL_ATTRIBUTION, date: datasetDate(result.dataset), url: null, id: spellRecordId('detail', record.id) }
}

export function compareRecord(result: SpellComparisonResult): ClientEvidenceRecord {
  const lines = result.results.map((calc) => {
    const mana = calc.mana > 0 ? `mana ${calc.mana}` : 'free'
    const perMana = calc.mana > 0 && calc.perMana !== null ? `, per mana ${(calc.perMana ?? 0).toFixed(2)}` : ''
    return `${calc.name}: Total ${metricWord(calc)}: ${totalOf(calc)} (${mana}${perMana})`
  })
  const parts = [`Compared ${result.results.length} spells`]
  pushIf(parts, Boolean(result.metric), `Metric: ${result.metric ?? ''}`)
  pushIf(parts, Boolean(result.scope), `Scope: ${result.scope}`)
  parts.push(...lines)
  return { kind: 'client', title: `Compare: ${result.results.map((calc) => calc.name).join(' vs ')}`,
    text: parts.join(' | '), attribution: SPELL_ATTRIBUTION, date: datasetDate(result.dataset), url: null,
    id: compareRecordId(result.results.map((calc) => calc.id)) }
}