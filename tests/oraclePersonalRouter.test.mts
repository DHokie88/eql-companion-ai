// ============================================================================
// tests/oraclePersonal/router.test.mts — Router classification tests
// ============================================================================

import { describe, it } from 'node:test'
import { strictEqual, ok } from 'assert'
import {
  classifyQuestion,
  matchesIntent,
} from '../src/main/oracle/personal/router.ts'
import type { ExtractedEntities } from '../src/main/oracle/personal/types.ts'

// ============================================================================
// TEST FIXTURES — Pure synthetic inputs and expected outputs
// ============================================================================

interface QuestionFixture {
  question: string
  expectedIntent: string
  expectedEntities?: Partial<ExtractedEntities>
}

const QUESTION_FIXTURES: QuestionFixture[] = [
  { question: 'What is my level?', expectedIntent: 'character-summary' },
  { question: 'Show my class and combo', expectedIntent: 'character-summary' },
  { question: 'What loadout am I using?', expectedIntent: 'character-summary' },
  { question: 'Tell me about my character', expectedIntent: 'character-summary' },
  { question: 'What gear am I wearing?', expectedIntent: 'gear' },
  { question: 'Show my equipped items', expectedIntent: 'gear' },
  { question: 'What is in my bags?', expectedIntent: 'gear' },
  { question: 'Show my bank', expectedIntent: 'gear' },
  { question: 'What did I loot recently?', expectedIntent: 'loot' },
  { question: 'Show recent drops', expectedIntent: 'loot' },
  { question: 'Tell me about my last loot', expectedIntent: 'loot' },
  { question: 'How many kills do I have?', expectedIntent: 'kills' },
  { question: 'Show my kill count', expectedIntent: 'kills' },
  { question: 'What bosses have I killed?', expectedIntent: 'kills' },
  { question: 'What buffs are active?', expectedIntent: 'buffs' },
  { question: 'Show my current songs', expectedIntent: 'buffs' },
  { question: 'Tell me about my auras', expectedIntent: 'buffs' },
  { question: 'What timers are running?', expectedIntent: 'timers' },
  { question: 'When will the mob respawn?', expectedIntent: 'timers' },
  { question: 'Show my respawn timers', expectedIntent: 'timers' },
  { question: 'How many AA points do I have?', expectedIntent: 'progression' },
  { question: 'Show my XP progress', expectedIntent: 'progression' },
  { question: 'What is my alternate advancement?', expectedIntent: 'progression' },
  { question: 'How did I die last?', expectedIntent: 'deaths' },
  { question: 'Show recent deaths', expectedIntent: 'deaths' },
  { question: 'Tell me about my last death', expectedIntent: 'deaths' },
  { question: 'What is my resist rate?', expectedIntent: 'resist-procs' },
  { question: 'Show my proc analytics', expectedIntent: 'resist-procs' },
  { question: 'How often do my poisons land?', expectedIntent: 'resist-procs' },
  { question: 'What pet do I have?', expectedIntent: 'pet' },
  { question: 'Is my warder active?', expectedIntent: 'pet' },
  { question: 'Show my charmed pet', expectedIntent: 'pet' },
  { question: 'How did I do in the last fight?', expectedIntent: 'combat-last-fight' },
  { question: 'Show current fight DPS', expectedIntent: 'combat-last-fight' },
  { question: 'What was my damage in the recent fight?', expectedIntent: 'combat-last-fight' },
  { question: 'Compare my recent fights', expectedIntent: 'combat-fight-comparison' },
  { question: 'Show trend of last few pulls', expectedIntent: 'combat-fight-comparison' },
  { question: 'How does this fight compare to previous?', expectedIntent: 'combat-fight-comparison' },
]

const ENTITY_FIXTURES: {
  question: string
  expected: Partial<ExtractedEntities>
}[] = [
  { question: 'What did I loot from Fippy Darkpaw?', expected: { mobs: ['Fippy Darkpaw'] } },
  { question: 'Show my buffs in Greater Faydark', expected: { zones: ['Greater Faydark'] } },
  { question: 'When will Lord Nagafen respawn?', expected: { mobs: ['Lord Nagafen'] } },
  { question: 'How does "Swift Like the Wind" perform?', expected: { spells: ['Swift Like the Wind'] } },
  { question: 'Did "Rubinous Blitz" drop?', expected: { items: ['Rubinous Blitz'] } },
  { question: 'What happened in the last hour?', expected: { timeRanges: ['last hour'] } },
  { question: 'Show recent pulls from the past day', expected: { timeRanges: ['past day'] } },
]

// ============================================================================
// CLASSIFICATION TESTS (Synthetic - no external deps)
// ============================================================================

describe('personal/router.ts — classifyQuestion', () => {
  for (const fixture of QUESTION_FIXTURES) {
    it(`classifies "${fixture.question}" as ${fixture.expectedIntent}`, () => {
      const result = classifyQuestion(fixture.question)
      strictEqual(result.intent, fixture.expectedIntent)
      strictEqual(result.original, fixture.question)
      ok(result.normalized === fixture.question.toLowerCase().trim())
    })
  }

  it('returns "general" for unrecognized questions', () => {
    const result = classifyQuestion('What is the meaning of life?')
    strictEqual(result.intent, 'general')
  })

  it('normalizes whitespace and case', () => {
    const result = classifyQuestion('  WHAT  IS  MY  LEVEL  ?  ')
    strictEqual(result.intent, 'character-summary')
    strictEqual(result.normalized, 'what is my level ?')
  })
})

describe('personal/router.ts — entity extraction', () => {
  for (const fixture of ENTITY_FIXTURES) {
    it(`extracts entities from "${fixture.question}"`, () => {
      const result = classifyQuestion(fixture.question)
      for (const [key, expectedValues] of Object.entries(fixture.expected)) {
        const actualValues = result.entities[key as keyof ExtractedEntities] as string[]
        for (const expected of expectedValues) {
          ok(
            actualValues.some((v) => v.toLowerCase() === expected.toLowerCase()),
            `Expected ${key} to include "${expected}", got ${JSON.stringify(actualValues)}`
          )
        }
      }
    })
  }

  it('deduplicates extracted entities', () => {
    const result = classifyQuestion('Fippy Fippy Darkpaw Darkpaw')
    const fippyCount = result.entities.mobs.filter((m) =>
      m.toLowerCase().includes('fippy')
    ).length
    ok(fippyCount <= 1, 'Should deduplicate mob names')
  })

  it('ignores stop words as entities', () => {
    const result = classifyQuestion('What is my level and class')
    const stopWordMobs = result.entities.mobs.filter((m) =>
      ['what', 'is', 'my', 'and'].includes(m.toLowerCase())
    )
    strictEqual(stopWordMobs.length, 0)
  })
})

describe('personal/router.ts — matchesIntent', () => {
  it('returns true when intent matches', () => {
    ok(matchesIntent('What is my level?', 'character-summary'))
    ok(matchesIntent('Show my gear', 'gear'))
  })

  it('returns false when intent differs', () => {
    ok(!matchesIntent('What is my level?', 'gear'))
    ok(!matchesIntent('Show my gear', 'character-summary'))
  })
})