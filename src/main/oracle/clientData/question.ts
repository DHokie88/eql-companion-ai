import type { SpellClass } from '../../../shared/spellLibrary'
import type { SpellAnalysisSort, SpellRankingCategory } from '../../../shared/spellAnalysis'
import type { ClientEvidenceIntent, SpellNameQuery } from './types'

/**
 * Class aliases match WHOLE WORDS only. A substring match put 'enc' inside
 * 'efficiency', 'sk' inside 'ask' and 'war' inside 'reward' (PM-verified defect).
 */
const CLASS_ALIASES: readonly { pattern: RegExp; code: SpellClass }[] = [
  { pattern: /\b(?:warriors?|war)\b/i, code: 'WAR' },
  { pattern: /\b(?:clerics?|clr)\b/i, code: 'CLR' },
  { pattern: /\b(?:paladins?|pally|pal)\b/i, code: 'PAL' },
  { pattern: /\b(?:rangers?|rng)\b/i, code: 'RNG' },
  { pattern: /\b(?:shadowknights?|shadow knights?|sk|shd)\b/i, code: 'SHD' },
  { pattern: /\b(?:druids?|dru)\b/i, code: 'DRU' },
  { pattern: /\b(?:monks?|mnk)\b/i, code: 'MNK' },
  { pattern: /\b(?:bards?|brd)\b/i, code: 'BRD' },
  { pattern: /\b(?:rogues?|rog)\b/i, code: 'ROG' },
  { pattern: /\b(?:shamans?|shm)\b/i, code: 'SHM' },
  { pattern: /\b(?:necromancers?|necros?|nec)\b/i, code: 'NEC' },
  { pattern: /\b(?:wizards?|wiz)\b/i, code: 'WIZ' },
  { pattern: /\b(?:magicians?|mages?|mag)\b/i, code: 'MAG' },
  { pattern: /\b(?:enchanters?|enc)\b/i, code: 'ENC' },
  { pattern: /\b(?:beastlords?|bst)\b/i, code: 'BST' },
  { pattern: /\b(?:berserkers?|zerkers?|bers?|ber)\b/i, code: 'BER' }
]

const SPELL_SIGNALS: readonly RegExp[] = [
  /\bspells?\b/, /\bmana\b/, /\bdamage\b/, /\bheal(?:s|ing)?\b/, /\bhps\b/, /\bnuk(?:e|es|ed|ing)?\b/,
  /\befficien(?:t|cy|cies)\b/, /per mana/, /zero mana/, /free mana/, /\bdots?\b/, /\bhots?\b/,
  /\baoe\b/, /\bduration\b/, /\bticks?\b/, /cast time/, /\brecovery\b/, /\brecast\b/
]
const RANKING_WORDS = /\b(?:best|top|strongest|highest|most|worst|least|rank|ranking|ranked)\b/i
const DETAIL_PATTERNS: readonly RegExp[] = [
  /\bwhat does\b([^?]{1,80}?)\b do\b/i,
  /\bhow much (?:damage|healing) does\b([^?]{1,80}?)(?:\s+do\b|\s+heal\b|\s+hit\b|\s+land\b|$)/i,
  /\b(?:effects?|details?) of\b([^?]{1,80})/i
]
const COMPARE_PATTERN = /\bcompare\b([^?]{1,120}?)\s+(?:and|vs\.?|versus|against)\s+([^?.]{1,120})/i
const VS_PATTERN = /^(.{1,80}?)\s+(?:vs\.?|versus)\s+(.{1,80})\??$/i
const LEARN_PATTERN = /\b(?:learn|unlock|acquire|available)\w*\b[^?]{0,40}?\blevel\s*(\d{1,3})\b/i
const LEVEL_PATTERN = /\b(?:level|clvl)\s*(\d{1,3})\b/i
const RANK_TAIL = /\s+(?:Rk\.?\s*)?([IVXLC]+|\d{1,2})$/i
const NAME_STOPWORDS = new Set(['show', 'list', 'find', 'get', 'tell', 'what', 'which', 'who', 'how', 'why', 'when',
  'best', 'top', 'all', 'any', 'some', 'the', 'a', 'an', 'and', 'or', 'for', 'with', 'spells', 'spell'])

const ROMAN_VALUES: Readonly<Record<string, number>> = { I: 1, V: 5, X: 10, L: 50, C: 100 }
const ROMAN_DIGITS: readonly [number, string][] = [[100, 'C'], [50, 'L'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]

export function extractClasses(text: string): SpellClass[] {
  return CLASS_ALIASES.filter((entry) => entry.pattern.test(text)).map((entry) => entry.code)
}

function boundedLevel(raw: string | undefined): number | undefined {
  if (!raw) return undefined
  const level = Number(raw)
  return Number.isInteger(level) && level >= 1 && level <= 255 ? level : undefined
}

function extractLevel(text: string): number | undefined {
  return boundedLevel(LEVEL_PATTERN.exec(text)?.[1])
}

function learnLevel(text: string): number | undefined {
  return boundedLevel(LEARN_PATTERN.exec(text)?.[1])
}

function detectMetric(lower: string): 'damage' | 'healing' {
  return /\b(?:heal|heals|healing|hot|hots)\b/.test(lower) ? 'healing' : 'damage'
}

function detectCategory(text: string, metric: 'damage' | 'healing'): SpellRankingCategory | undefined {
  if (metric === 'healing') return /\bhot(?:s)?\b|over time/i.test(text) ? 'hot' : 'heal'
  if (/\bdots?\b|damage over time|\bburn(?:ing)?\b/i.test(text)) return 'dot'
  if (/\b(?:aoe|area|group)\b/i.test(text)) return 'aoe'
  if (/\bdamage\b/i.test(text)) return 'dd'
  return undefined
}

function detectSort(text: string): SpellAnalysisSort {
  if (/per mana|efficien/i.test(text)) return 'efficiency'
  if (/\brate\b|fastest/i.test(text)) return 'rate'
  if (/\bduration|longest/i.test(text)) return 'duration'
  if (/\bticks?\b/i.test(text)) return 'ticks'
  return 'amount'
}

/** The same rank-tail grammar the catalog parser itself uses to derive a rank from a name. */
export function stripRank(name: string): string {
  return name.replace(/\s+(?:Rk\.?\s*)?(?:[IVXLC]+|\d{1,2})$/i, '').trim()
}

function romanDigits(roman: string): number | null {
  if (!/^[IVXLC]+$/.test(roman)) return null
  let total = 0
  let prev = 0
  for (let index = roman.length - 1; index >= 0; index--) {
    const value: number | undefined = ROMAN_VALUES[roman.charAt(index)]
    if (value === undefined) return null
    total += value < prev ? -value : value
    prev = Math.max(prev, value)
  }
  return total
}

export function rankEquals(rowRank: string | null | undefined, wanted: string | undefined): boolean {
  if (!wanted) return true
  if (!rowRank) return false
  const left = rowRank.toUpperCase()
  const right = wanted.toUpperCase()
  if (left === right) return true
  const leftNum = /^\d+$/.test(left) ? Number(left) : romanDigits(left)
  const rightNum = /^\d+$/.test(right) ? Number(right) : romanDigits(right)
  return leftNum !== null && leftNum === rightNum
}

function normalizeRank(rank: string): string {
  return /^\d+$/.test(rank) ? romanFromDigits(Number(rank)) : rank.toUpperCase()
}

function romanFromDigits(value: number): string {
  let rest = value
  let out = ''
  for (const [amount, symbol] of ROMAN_DIGITS) {
    while (rest >= amount) { out += symbol; rest -= amount }
  }
  return out || String(value)
}

export function parseSpellName(raw: string): SpellNameQuery {
  const trimmed = raw.replace(/^the\s+/i, '').replace(/^['"]+|['"]+$/g, '').replace(/[?.!]+$/, '').trim()
  const match = RANK_TAIL.exec(trimmed)
  if (!match) return { name: trimmed }
  const name = trimmed.slice(0, match.index).trim()
  return name ? { name, rank: normalizeRank(match[1]) } : { name: trimmed }
}

function parseDetail(question: string): SpellNameQuery[] | undefined {
  for (const pattern of DETAIL_PATTERNS) {
    const captured = pattern.exec(question)?.[1]
    if (captured?.trim()) return [parseSpellName(captured)]
  }
  return undefined
}

function parseCompare(question: string): SpellNameQuery[] | undefined {
  const match = COMPARE_PATTERN.exec(question) ?? VS_PATTERN.exec(question)
  if (!match) return undefined
  const first = parseSpellName(match[1])
  const second = parseSpellName(match[2])
  return first.name && second.name ? [first, second] : undefined
}

function searchPhrase(question: string): string {
  const body = question.charAt(0).toLowerCase() + question.slice(1)
  const match = /\b([A-Z][A-Za-z'-]*(?:\s+[A-Z][A-Za-z'-]*){0,3})\b/.exec(body)
  if (!match) return ''
  const first = match[1].split(/\s+/)[0].toLowerCase()
  return NAME_STOPWORDS.has(first) ? '' : parseSpellName(match[1]).name
}

export function isRelevantQuestion(text: string): boolean {
  if (SPELL_SIGNALS.some((pattern) => pattern.test(text))) return true
  if (DETAIL_PATTERNS.some((pattern) => pattern.test(text))) return true
  if (COMPARE_PATTERN.test(text) || VS_PATTERN.test(text)) return true
  return extractClasses(text).length > 0 && RANKING_WORDS.test(text)
}

export function parseQuestion(question: string): ClientEvidenceIntent {
  if (!isRelevantQuestion(question)) {
    return { relevant: false, route: 'search', metric: 'damage', sortBy: 'amount', classes: [], zeroMana: false, names: [], text: '' }
  }
  const lower = question.toLowerCase()
  const metric = detectMetric(lower)
  const base = { relevant: true, metric, sortBy: detectSort(lower), classes: extractClasses(question),
    level: extractLevel(question), zeroMana: /zero mana|free mana/.test(lower), category: detectCategory(question, metric) }
  const compare = parseCompare(question)
  if (compare) return { ...base, route: 'compare', names: compare, text: '' }
  const detail = parseDetail(question)
  if (detail) return { ...base, route: 'detail', names: detail, text: '' }
  const learn = learnLevel(question)
  if (learn !== undefined) return { ...base, route: 'byLevel', level: learn, names: [], text: '' }
  if (RANKING_WORDS.test(lower) || base.sortBy !== 'amount' || base.zeroMana) {
    return { ...base, route: 'rankings', names: [], text: '' }
  }
  return { ...base, route: 'search', names: [], text: searchPhrase(question) }
}