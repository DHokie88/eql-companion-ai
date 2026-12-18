// ============================================================================
// personal/router.ts — Question classification and routing
// ============================================================================
//
// Pure, dependency-free classification of natural-language questions into
// evidence intents. No external deps, no network, deterministic.

export type {
  ClassifiedQuestion,
  ExtractedEntities,
  QuestionIntent,
} from './types'

import type {
  ClassifiedQuestion,
  ExtractedEntities,
  QuestionIntent,
} from './types'

// Common stop words to ignore during entity extraction.
const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
  'of', 'with', 'by', 'from', 'as', 'is', 'was', 'are', 'were', 'be',
  'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will',
  'would', 'could', 'should', 'may', 'might', 'must', 'can', 'what',
  'when', 'where', 'who', 'whom', 'whose', 'which', 'why', 'how',
  'my', 'your', 'his', 'her', 'its', 'our', 'their', 'me', 'you',
  'him', 'her', 'us', 'them', 'this', 'that', 'these', 'those',
  'i', 'we', 'he', 'she', 'it', 'they', 'am', 'was', 'were',
])

// Intent keyword maps — ordered by specificity (most specific first).
const INTENT_PATTERNS: { intent: QuestionIntent; patterns: RegExp[] }[] = [
  {
    intent: 'gear',
    patterns: [
      /^(?:do i (?:have|own|carry) [a-z]|where (?:is|are) my (?:gear|equipment|items|bags|bank)|what.s in my (?:bank|bags|inventory))/i,
      /^(what|show|tell).*(gear|equip|worn|slot|bag|bank|inventory).*$/i,
      /^(what).*(am i wearing|equipped).*$/i,
      /^(gear|equipment|inventory).*$/i,
    ],
  },
  {
    intent: 'character-summary',
    patterns: [
      /^(?:who|where) am i\b|\bmy (?:location|zone|server|name)\b/i,
      /^(what|show|tell).*(level|class|combo|loadout|race).*$/i,
      /^(what|show).*(character|toon|profile).*$/i,
      /^(what).*(am i|my character).*$/i,
      /^(level|class|combo).*$/i,
      /^(tell).*(me).*(about).*(character).*$/i,
    ],
  },
  {
    intent: 'loot',
    patterns: [
      /^(what|show|tell).*(loot|drop|pickup|looted).*$/i,
      /^(recent|last).*(loot|drop).*$/i,
      /^(what).*(did i loot|dropped).*$/i,
    ],
  },
  {
    intent: 'kills',
    patterns: [
      /^(how many|show|tell).*(kill|killed|slain).*$/i,
      /^(kill count|kills).*$/i,
      /^(boss|named).*(kill|killed).*$/i,
      /^(what).*(boss).*(kill|killed).*$/i,
    ],
  },
  {
    intent: 'buffs',
    patterns: [
      /^(what|show|tell).*(buff|song|aura|effect).*$/i,
      /^(active|current).*(buff|song).*$/i,
      /^(what).*(buffs|songs).*$/i,
    ],
  },
  {
    intent: 'timers',
    patterns: [
      /^(what|show|tell).*(timer|respawn|countdown).*$/i,
      /^(when).*(spawn|respawn|pop).*$/i,
      /^(timer|respawn).*$/i,
    ],
  },
  {
    intent: 'progression',
    patterns: [
      /^(what|show|tell).*(aa|alternate|advancement|ability point|xp|experience|leveling).*$/i,
      /^(how many).*(aa|ability point).*$/i,
      /^(progression|aa|xp).*$/i,
    ],
  },
  {
    intent: 'deaths',
    patterns: [
      /^(what|show|tell).*(death|died|deaths).*$/i,
      /^(recent|last).*(death).*$/i,
      /^(how).*(did i die).*$/i,
    ],
  },
  {
    intent: 'resist-procs',
    patterns: [
      /^(what|show|tell).*(resist|proc|proc rate|poison|strike).*$/i,
      /^(resist|proc).*$/i,
      /^(how often).*(resist|proc|poison).*$/i,
    ],
  },
  {
    intent: 'pet',
    patterns: [
      /^(what|show|tell).*(pet|warder|familiar|charmed).*$/i,
      /^(pet|warder).*$/i,
      /^(is my).*(pet|warder).*$/i,
    ],
  },
  {
    intent: 'combat-last-fight',
    patterns: [
      /^(?!compare|trend|history).*(?:\bmy (?:dps|damage|healing)\b|\b(?:damage|healing) did i\b)/i,
      /^(what|show|tell).*(last fight|current fight|this fight|recent fight).*$/i,
      /^(last|current).*(fight|dps|damage).*$/i,
      /^(how).*(did i do|was the fight).*$/i,
      /^(dps|damage).*$/i,
    ],
  },
  {
    intent: 'combat-fight-comparison',
    patterns: [
      /^(compare|comparison).*(fight|fights).*$/i,
      /^(recent|last).*(fights|pulls).*$/i,
      /^(trend|history).*(dps|damage|fight).*$/i,
      /^(show).*(trend).*(pull|fight).*$/i,
      /^(how).*(compare).*(fight|previous).*$/i,
    ],
  },
]

// Entity extraction patterns.
const MOB_PATTERN = /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\b/g
const ZONE_PATTERN = /\b(?:in|at|zone)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)/gi
const TIME_RANGE_PATTERN = /\b(last|past|recent)\s+(hour|minute|day|week|month|fight|pull|session)\b/gi
const SPELL_PATTERN = /(?:\b(?:spell|ability|skill)\s+)?['"]([^'"]+)['"]/gi
const ITEM_PATTERN = /(?:\b(?:item|loot|drop)\s+)?['"]([^'"]+)['"]/gi

/** Classify a natural-language question into an intent and extract entities. */
export function classifyQuestion(question: string): ClassifiedQuestion {
  const normalized = question.trim().toLowerCase().replace(/\s+/g, ' ')

  // Match intent patterns in order.
  let intent: QuestionIntent = 'general'
  for (const { intent: i, patterns } of INTENT_PATTERNS) {
    if (patterns.some((p) => p.test(normalized))) {
      intent = i
      break
    }
  }

  // Extract entities.
  const entities = extractEntities(question)

  return {
    original: question,
    normalized,
    intent,
    entities,
  }
}

/** Extract named entities from the question text. */
function extractEntities(text: string): ExtractedEntities {
  const mobs: string[] = []
  const spells: string[] = []
  const zones: string[] = []
  const items: string[] = []
  const timeRanges: string[] = []

  // Extract quoted spell/item names first.
  for (const match of text.matchAll(SPELL_PATTERN)) {
    if (match[1]) spells.push(match[1].trim())
  }
  for (const match of text.matchAll(ITEM_PATTERN)) {
    if (match[1]) items.push(match[1].trim())
  }

  // Extract time ranges.
  for (const match of text.matchAll(TIME_RANGE_PATTERN)) {
    if (match[0]) timeRanges.push(match[0].toLowerCase())
  }

  // Extract zones (after "in", "at", "zone").
  for (const match of text.matchAll(ZONE_PATTERN)) {
    if (match[1]) zones.push(match[1].trim())
  }

  // Extract potential mob names (capitalized words not in stop words).
  for (const match of text.matchAll(MOB_PATTERN)) {
    const candidate = match[1].trim()
    const words = candidate.split(/\s+/)
    // Only keep if at least one word is not a stop word and looks like a proper noun.
    if (words.some((w) => !STOP_WORDS.has(w.toLowerCase()) && /^[A-Z]/.test(w))) {
      // Filter out common false positives.
      if (!['What', 'Show', 'Tell', 'How', 'When', 'Where', 'Why', 'My', 'Your', 'The', 'This', 'That', 'Last', 'Recent', 'Current', 'Active'].includes(words[0])) {
        mobs.push(candidate)
      }
    }
  }

  // Deduplicate.
  return {
    mobs: [...new Set(mobs)],
    spells: [...new Set(spells)],
    zones: [...new Set(zones)],
    items: [...new Set(items)],
    timeRanges: [...new Set(timeRanges)],
  }
}

/** Check if a question matches a specific intent. */
export function matchesIntent(question: string, targetIntent: QuestionIntent): boolean {
  const classified = classifyQuestion(question)
  return classified.intent === targetIntent
}