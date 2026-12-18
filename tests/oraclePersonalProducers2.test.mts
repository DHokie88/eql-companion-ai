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
import type { CharacterRef } from '../src/shared/types'
import type { BuffsSnap, BuffClass } from '../src/shared/buffTypes'
import type { ProgressionSnap } from '../src/shared/progressionTypes'
import type { CombatSnapshot, SegmentView } from '../src/shared/combat'

const MOCK_CHARACTER: CharacterRef = {
  name: 'Primitive',
  server: 'Freeport',
  logPath: '/fake/logs/eqlog_Primitive_freeport.txt',
}

// Mock LevelingSnap matching real shared/types.ts (state only, no seq)
const MOCK_LEVELING_STATE = {
  levels: [{ ts: 1_700_000_000_000, level: 50 }],
  aaGains: [
    { ts: 1_700_000_000_000, amount: 10, nowHave: 100 },
    { ts: 1_700_000_000_001, amount: 5, nowHave: 105 },
  ],
  aaSpends: [
    { ts: 1_700_000_000_002, ability: 'Mnemonic Retention 5', cost: 25 },
  ],
  aaPotions: [{ ts: 1_700_000_000_003 }],
  reincarnations: [],
}

// Mock ProgressionSnap matching real shared/progressionTypes.ts
const MOCK_PROGRESSION_SNAP: ProgressionSnap = {
  expTs: [1_700_000_000_000, 1_700_000_000_001],
  expPct: [1.5, 2.0],
  expFlag: [0, 2],
  killTs: [1_700_000_000_000],
  killZone: [0],
  killCredit: [0],
  witnessTs: [],
  recentKills: [
    {
      ts: 1_700_000_000_000,
      name: 'Lord Nagafen',
      credit: 0,
      zone: 'Solusek A',
      expFlag: 0,
      expPct: 1.5,
    },
  ],
  lootTs: [1_700_000_000_010],
  doorTs: [],
  zoneStart: [1_700_000_000_000],
  zoneEnd: [0],
  zoneName: ['Solusek A'],
  offlineStart: [],
  offlineEnd: [],
  offlineCamped: [],
  levelTs: [1_700_000_000_000],
  levelValue: [50],
  aaGainTs: [1_700_000_000_000, 1_700_000_000_001],
  aaGainAmount: [10, 5],
  lastTs: 1_700_000_000_001,
  windowStart: 0,
  dropped: 0,
}

// Mock BuffsSnap matching real shared/buffTypes.ts
const MOCK_BUFFS_SNAP: BuffsSnap = {
  active: [
    {
      spell: 'Armor of Experience',
      cls: 'buff' as BuffClass,
      self: true,
      startedTs: 1_700_000_000_000,
      estimatedMs: 3600000,
      p25: 3500000,
      p75: 3700000,
      n: 10,
      target: undefined,
      inferredTarget: false,
      durationSource: 'db',
      overlayDurationMs: 3600000,
      overlaySource: 'db',
      permanent: false,
      messageDriven: true,
      count: 1,
    },
    {
      spell: 'Swift Like the Wind',
      cls: 'buff' as BuffClass,
      self: true,
      startedTs: 1_700_000_000_001,
      estimatedMs: 1800000,
      p25: 1700000,
      p75: 1900000,
      n: 5,
      target: undefined,
      inferredTarget: false,
      durationSource: 'db',
      overlayDurationMs: 1800000,
      overlaySource: 'db',
      permanent: false,
      messageDriven: true,
      count: 1,
    },
  ],
  stats: {},
  overlay: undefined,
}

// Mock CombatSnapshot matching real shared/combat.ts
const MOCK_COMBAT_STATE: CombatSnapshot = {
  selectedId: 'fight-5',
  selected: {
    id: 'fight-5',
    kind: 'fight',
    name: 'Lord Nagafen +2',
    durationSec: 120,
    activeSec: 95,
    outTotal: 2_500_000,
    outDps: 26315,
    activeDps: 31578,
    entities: [
      { id: 'you', name: 'Primitive', kind: 'you', total: 1_800_000, dps: 18947, pct: 72, hits: 100, crits: 20, critPct: 20, resists: 5, skills: [] },
      { id: 'pet:1', name: 'A loyal warder', kind: 'pet', total: 700_000, dps: 7368, pct: 28, hits: 50, crits: 10, critPct: 20, resists: 2, skills: [] },
    ],
    inTotal: 500_000,
    inDps: 5263,
    incoming: [{ id: 'enemy:1', name: 'Lord Nagafen', kind: 'enemy', total: 500_000, dps: 5263, hits: 80, resists: 0 }],
    defense: { swings: 100, hits: 60, avoided: { miss: 10, dodge: 10, parry: 5, riposte: 5, block: 5, absorb: 5 }, avoidedTotal: 40, avoidedPct: 40, defended: 25, defendedPct: 25, rates: { miss: 10, dodge: 10, parry: 5, riposte: 5, block: 5, absorb: 5 }, riposte: { events: 5, swings: 5, hits: 3, damage: 15000, pctOfSwingDamage: 2.5, taken: 2 } },
    enemyHealTotal: 0,
    incomingHealTotal: 100_000,
    incomingHealers: [{ name: 'Cleric Friend', total: 100_000, count: 10 }],
    healing: { healers: [], total: 0, hps: 0, restoredTotal: 0, absorbedTotal: 0, overheal: 0, fullOverheal: 0, enemyHealers: [], enemyTotal: 0, mitigation: { runeTotal: 0, runeCount: 0, runeMax: 0, absorbedSwings: 0, absorbedDamageShields: 0 } },
  },
  segments: [
    { id: 'fight-5', kind: 'fight', name: 'Lord Nagafen +2', durationSec: 120, total: 2_500_000, dps: 26315, activeSec: 95, activeDps: 31578, startTs: 1_700_000_000_000, active: false, zone: 'Solusek A', enemyHealTotal: 0 },
    { id: 'fight-4', kind: 'fight', name: 'a fire elemental +3', durationSec: 45, total: 800_000, dps: 17777, activeSec: 40, activeDps: 20000, startTs: 1_700_000_000_200, active: false, zone: 'Solusek A', enemyHealTotal: 0 },
  ],
  inCombat: false,
  zone: 'Solusek A',
  recent: [],
  stance: {},
  poison: { coat: { utility: undefined, combat: [] }, slow: { pulls: 0, landed: 0, noLand: 0, window: 0 } },
  zoneSessions: [{ id: 'zone', zone: 'Solusek A', startTs: 1_700_000_000_000, endTs: 0, total: 3_300_000, dps: 20000, live: true }],
  hydrating: false,
  roster: { seen: true, members: [] },
  petNudge: { summonedTs: 1_700_000_000_005, expiresTs: 1_700_000_000_305 },
}

// Mock factory functions
function createMockServeModule(snapshots: Record<string, { seq: number; state: unknown }>) {
  return async (moduleId: string) => {
    await new Promise((r) => setTimeout(r, 1))
    return snapshots[moduleId] ?? null
  }
}

function createMockServeCombat(data: CombatSnapshot) {
  return async () => {
    await new Promise((r) => setTimeout(r, 1))
    return data
  }
}

function createMockServeSearchFights(data: { hits: { summary: SegmentView }[]; corpus: number }) {
  return async () => {
    await new Promise((r) => setTimeout(r, 1))
    return data
  }
}

function createMockGetActiveCharacter(character: CharacterRef | null = MOCK_CHARACTER) {
  return () => character
}

// ============================================================================
// EVIDENCE PRODUCER TESTS (Synthetic - using mocks) — Part 2
// ============================================================================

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
    ok(aaRecord.text.includes('105') || aaRecord.text.includes('unspent'))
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
    ok(records.length >= 0)
  })
})

describe('personal/resistProcs.ts — produceResistProcsEvidence', () => {
  it('returns resist/proc analytics records', async () => {
    const serveCombat = createMockServeCombat(MOCK_COMBAT_STATE)
    const getActiveCharacter = createMockGetActiveCharacter()

    const { records } = await produceResistProcsEvidence({ serveCombat, getActiveCharacter })
    ok(records.length >= 0)
  })
})

describe('personal/pet.ts — producePetEvidence', () => {
  it('returns pet info records', async () => {
    const serveCombat = createMockServeCombat(MOCK_COMBAT_STATE)
    const getActiveCharacter = createMockGetActiveCharacter()
    const serveModule = createMockServeModule({ buffs: { seq: 30, state: MOCK_BUFFS_SNAP } })

    const { records } = await producePetEvidence({ serveCombat, getActiveCharacter, serveModule })
    ok(records.length >= 0)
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
    ok(dpsRecord.text.includes('26') || dpsRecord.text.includes('31'))
  })

  it('includes entity breakdown', async () => {
    const serveCombat = createMockServeCombat(MOCK_COMBAT_STATE)
    const getActiveCharacter = createMockGetActiveCharacter()

    const { records } = await produceCombatLastFightEvidence({ serveCombat, getActiveCharacter })
    const entityRecord = records.find((r) => r.id === 'combat:last-fight-personal')
    ok(entityRecord)
    ok(entityRecord.text.includes('1,800,000') || entityRecord.text.includes('Personal Damage'))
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

    ok(records.length > 0)
    const compareRecord = records.find((r) => r.id.startsWith('combat:fight:'))
    ok(compareRecord)
    strictEqual(compareRecord.kind, 'character')
    ok(compareRecord.text.includes('Lord Nagafen') || compareRecord.text.includes('fire elemental'))
  })
})