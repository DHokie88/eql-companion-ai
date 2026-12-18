// ============================================================================
// tests/oraclePersonalProducers2.test.mts — Evidence producer tests (part 2)
// ============================================================================

import { describe, it } from 'node:test'
import { strictEqual, ok } from 'assert'
import { produceProgressionEvidence } from '../src/main/oracle/personal/progression'
import { produceDeathsEvidence } from '../src/main/oracle/personal/deaths'
import { produceResistProcsEvidence } from '../src/main/oracle/personal/resistProcs'
import { producePetEvidence } from '../src/main/oracle/personal/pet'
import { produceCombatLastFightEvidence } from '../src/main/oracle/personal/combatLastFight'
import { produceCombatComparisonEvidence } from '../src/main/oracle/personal/combatComparison'
import {
  MOCK_COMBAT_STATE, MOCK_PROGRESSION_SNAP, MOCK_LEVELING_STATE,
  createMockGetActiveCharacter, createMockServeCombat, createMockServeModule, createMockServeSearchFights,
} from './oraclePersonalFixtures.mts'

describe('personal/progression.ts — produceProgressionEvidence', () => {
  it('returns AA and leveling records', async () => {
    const snapshots = {
      leveling: { seq: 100, state: MOCK_LEVELING_STATE },
      progression: { seq: 200, state: MOCK_PROGRESSION_SNAP },
    }
    const serveModule = createMockServeModule(snapshots)
    const getActiveCharacter = createMockGetActiveCharacter()

    const { records } = await produceProgressionEvidence({ serveModule, getActiveCharacter })

    ok(records.length > 0)
    const aaRecord = records.find((r) => r.id === 'progression:aa')
    ok(aaRecord)
    strictEqual(aaRecord.kind, 'character')
    ok(/^80 unspent\b/.test(aaRecord.text))
  })

  it('includes recent level ups', async () => {
    const snapshots = {
      leveling: { seq: 100, state: MOCK_LEVELING_STATE },
      progression: { seq: 200, state: MOCK_PROGRESSION_SNAP },
    }
    const serveModule = createMockServeModule(snapshots)
    const getActiveCharacter = createMockGetActiveCharacter()

    const { records } = await produceProgressionEvidence({ serveModule, getActiveCharacter })
    const levelRecord = records.find((r) => r.id === 'progression:levels')
    ok(levelRecord)
    ok(levelRecord.text.includes('50'))
  })
})

describe('personal/deaths.ts — produceDeathsEvidence', () => {
  it('returns death recap records', async () => {
    const serveModule = createMockServeModule({ deaths: { seq: 1, state: { recaps: [] } } })
    const getActiveCharacter = createMockGetActiveCharacter()

    const { records } = await produceDeathsEvidence({ serveModule, getActiveCharacter })
    strictEqual(records[0]?.id, 'deaths:none')
  })
})

describe('personal/resistProcs.ts — produceResistProcsEvidence', () => {
  it('returns resist/proc analytics records', async () => {
    const serveCombat = createMockServeCombat(MOCK_COMBAT_STATE)
    const getActiveCharacter = createMockGetActiveCharacter()

    const { records } = await produceResistProcsEvidence({ serveCombat, getActiveCharacter })
    ok(records.some(r => r.id === 'resist:you:you' && r.text.includes('5 resisted') && r.text.includes('25%')))
  })
})

describe('personal/pet.ts — producePetEvidence', () => {
  it('returns pet info records', async () => {
    const serveCombat = createMockServeCombat(MOCK_COMBAT_STATE)
    const getActiveCharacter = createMockGetActiveCharacter()

    const { records } = await producePetEvidence({ serveCombat, getActiveCharacter })
    ok(records.some(r => r.text.includes('A loyal warder: 700,000 total; 5,833 DPS')))
  })
})

describe('personal/combatLastFight.ts — produceCombatLastFightEvidence', () => {
  it('returns last fight DPS records', async () => {
    const serveCombat = createMockServeCombat(MOCK_COMBAT_STATE)
    const getActiveCharacter = createMockGetActiveCharacter()

    const { records } = await produceCombatLastFightEvidence({ serveCombat, getActiveCharacter })

    ok(records.length > 0)
    const dpsRecord = records.find((r) => r.id.startsWith('combat:last-fight-dps'))
    ok(dpsRecord)
    strictEqual(dpsRecord.kind, 'character')
    ok(dpsRecord.text.includes('2,500,000; 20,833 DPS over 120s'))
    strictEqual(dpsRecord.date, new Date(MOCK_COMBAT_STATE.segments[0].startTs).toISOString())
  })

  it('includes entity breakdown', async () => {
    const serveCombat = createMockServeCombat(MOCK_COMBAT_STATE)
    const getActiveCharacter = createMockGetActiveCharacter()

    const { records } = await produceCombatLastFightEvidence({ serveCombat, getActiveCharacter })
    const entityRecord = records.find((r) => r.id === 'combat:last-fight-personal')
    ok(entityRecord)
    ok(entityRecord.text.includes('1,800,000 total; 15,000 DPS'))
    ok(records.some(r => r.text.includes('A loyal warder: 700,000 total; 5,833 DPS')))
  })
})

describe('personal/combatComparison.ts — produceCombatComparisonEvidence', () => {
  it('returns fight comparison records', async () => {
    const serveCombat = createMockServeCombat(MOCK_COMBAT_STATE)
    const serveSearchFights = createMockServeSearchFights({
      hits: MOCK_COMBAT_STATE.segments.map((s) => ({ summary: s })),
      corpus: MOCK_COMBAT_STATE.segments.length,
    })
    const getActiveCharacter = createMockGetActiveCharacter()

    const { records } = await produceCombatComparisonEvidence({
      serveCombat,
      serveSearchFights,
      getActiveCharacter,
    })

    strictEqual(records.length, 2)
    ok(records[0].text.includes('Lord Nagafen +2: 2,500,000 total; 20,833 DPS'))
    ok(records[1].text.includes('a fire elemental +3: 800,000 total; 17,777 DPS'))
    for (const [i, row] of records.entries()) {
      strictEqual(row.kind, 'character')
      strictEqual(row.date, new Date(MOCK_COMBAT_STATE.segments[i].startTs).toISOString())
    }
  })
})
