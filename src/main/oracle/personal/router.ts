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
      /\b(?:what|which|list|show)\b.*\bitems?\b.*\b(?:i own|i have|i carry)\b/i,
      /^(?:i own|i have) [a-z]/i,
      /^what.*(?:(?:am|was) i wearing|equipped)\b/i,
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
    // Plural history and comparisons take precedence over "my DPS" and "last fight".
    intent: 'combat-fight-comparison',
    patterns: [
      /^(?:compare|comparison|trend|history)\b.*\b(?:fights?|pulls?|dps|damage|healing)\b/i,
      /\b(?:recent|last|latest|previous|past|my)\b.*\b(?:fights|pulls)\b/i,
      /^(?:show|list|tell)\b.*\b(?:fights|pulls)\b/i,
      /^(?:find|search)\b.*\b(?:fights?|pulls?)\b/i,
      /^(?:fights|pulls)\b/i,
      /\b(?:fight|pull|dps|damage|healing)\b.*\b(?:compare|trend|history)\b/i,
      /^how\b.*\bcompare\b.*\b(?:fight|pull|previous)\b/i,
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
]

// Entity extraction patterns.
const MOB_PATTERN = /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\b/g
const ZONE_PATTERN = /\b(?:in|at|zone)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)/gi
const TIME_RANGE_PATTERN = /\b(last|past|recent)\s+(hour|minute|day|week|month|fight|pull|session)\b/gi
const SPELL_PATTERN = /(?:\b(?:spell|ability|skill)\s+)?['"]([^'"]+)['"]/gi
const ITEM_PATTERN = /(?:\b(?:item|loot|drop)\s+)?['"]([^'"]+)['"]/gi

// Shared fight-target detection: every combat route (the last-fight override
// and comparison search) must agree on what names a target, or routing drifts.
// Each token must match the engine's name/zone index. Discard question words
// only at the start of a phrase like "my last two Lord Nagafen fights".
const WINDOW = /^(?:most|last|latest|recent|past|previous|this|current|all|few|one|two|three|four|five|six|seven|eight|nine|ten|\d+)$/i
const PREFIX = /^(?:my|me|the|dps|damage|healing|trend|of|across|over|between|in|for|from|to|on)$/i

function beforeFight(text: string): string {
  const match = /^(?:compare|show|list|find|search|recent|last|latest|past|my) (.+) (?:fights?|pulls?)$/i.exec(text)
  if (!match || /\b(?:fights?|pulls?)\b/i.test(match[1])) return ''
  const words = match[1].split(' ')
  const first = words.findIndex(word => !PREFIX.test(word) && !WINDOW.test(word))
  const name = first < 0 ? '' : words.slice(first).join(' ')
  return /^(?:boss|raid|group|solo)$/i.test(name) ? '' : name
}

// Prefer an opponent to an earlier time window ("in recent fights against X");
// a bare "DPS/fight on|in|at <name>" names a target without a fights word.
function namedTarget(text: string): string {
  const opponent = /\b(?:against|vs\.?|versus|with|involving|matching) (.+)$/i.exec(text)
  const suffix = /\b(?:fights?|pulls?)(?: history)?(?:\s*:| in| at| for) (.+)$/i.exec(text)
  const search = /^(?:search|find) (?:my )?(?:fights?|pulls?) (.+)$/i.exec(text)
  const zone = /\b(?:dps|damage|healing|fight|pull)\w*\b.*\b(?:on|in|at)\s+(.+)$/i.exec(text)
  return opponent?.[1] ?? suffix?.[1] ?? search?.[1] ?? zone?.[1] ?? ''
}

/** Pure target detection for combat questions: the literal opponent/zone named, or ''. */
export function detectFightTarget(question: string): string {
  const text = question.trim().replace(/\s+/g, ' ').replace(/[?!.]+$/, '')
  const quoted = /["“]([^"”]+)["”]|(?:^| )'(.+)'(?: |$)/.exec(text)
  if (quoted) return (quoted[1] ?? quoted[2]).trim()
  const target = namedTarget(text)
  if (!target) return beforeFight(text)
  const first = target.replace(/^(?:my|the) /i, '').split(' ')[0]
  if (WINDOW.test(first) || /^(?:each|these|those|both|dps|damage|healing)$/i.test(first)) return ''
  const name = beforeFight(text.replace(/ (?:in|at) .+$/i, ''))
  return [name, target.replace(/ (?:in|at) /i, ' ')].filter(Boolean).join(' ')
}

function isUnscopedBestDps(text: string): boolean {
  return /\b(?:my|i|me)\b/.test(text) && /\b(?:highest|best|maximum|top)\b/.test(text)
    && /\bdps\b/.test(text)
    && !/\b(?:today|yesterday|last|past|recent|during|in|for)\b/.test(text)
    && !/\b(?:on|against|versus|vs)\s+(?!any\b|a mob\b|a fight\b|mobs?\b|enemies\b|fights?\b)/.test(text)
}

function isUnrecognizedPersonalQuestion(text: string): boolean {
  return /\b(?:my|i own|do i have)\b/.test(text)
    && /\b(?:gear|inventory|equipment|loot|kills?|fights?|combat|dps|buffs?|timers?|quests?|progression|level|aas?)\b/.test(text)
}

/** Classify a natural-language question into an intent and extract entities. */
export function classifyQuestion(question: string): ClassifiedQuestion {
  const normalized = question.trim().toLowerCase().replace(/\s+/g, ' ')

  if (/^(?:what(?:'s| is) )?(?:my )?next step[?!.]*$/.test(normalized)) {
    return { original: question, normalized, intent: 'clarification', entities: extractEntities(question) }
  }

  // A best personal DPS question is a history query, not a selected fight or public search.
  // Restrict this route to unqualified / generic targets; a named opponent needs separate handling.
  if (isUnscopedBestDps(normalized)) {
    return { original: question, normalized, intent: 'combat-best-dps', entities: extractEntities(question) }
  }

  // Match intent patterns in order.
  let intent: QuestionIntent = 'general'
  for (const { intent: i, patterns } of INTENT_PATTERNS) {
    if (patterns.some((p) => p.test(normalized))) {
      intent = i
      break
    }
  }

  // A named opponent or zone turns "my DPS / last fight" into a target search:
  // selected-encounter summaries cannot answer a target-scoped question.
  if (intent === 'combat-last-fight' && detectFightTarget(question)) {
    intent = 'combat-fight-comparison'
  }

  if (intent === 'general' && isUnrecognizedPersonalQuestion(normalized)) {
    intent = 'personal-unknown'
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