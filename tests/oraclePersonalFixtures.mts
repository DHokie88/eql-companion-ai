// ============================================================================
// tests/oraclePersonalFixtures.test.mts — Shared test fixtures for personal oracle tests
// ============================================================================

import { source } from './combatMeterFixture.mts'
import type { CharacterRef } from '../src/shared/types'
import type { LevelStatement } from '../src/shared/currentLevel'
import type { ComboSnap, ClassAbbr } from '../src/shared/classCombo'
import type { CharacterSheet, SheetCellView, GearTotals, GearStat, GearUnsummed } from '../src/shared/characterSheet'
import type { CarryAll, CarryLane, CarryRow } from '../src/shared/carryAll'
import type { KillsSnap } from '../src/shared/kills'
import type { BuffsSnap, BuffClass } from '../src/shared/buffTypes'
import type { ProgressionSnap } from '../src/shared/progressionTypes'
import type { RespawnSnap } from '../src/shared/respawn'
import type { BuffTimersSnap } from '../src/shared/buffTimers'
import type { CombatSnapshot, SegmentSummary } from '../src/shared/combat'

export const MOCK_CHARACTER: CharacterRef = {
  name: 'Primitive',
  server: 'Freeport',
  logPath: '/fake/logs/eqlog_Primitive_freeport.txt',
}

export const MOCK_LEVEL_STATEMENT: LevelStatement = {
  ts: 1_700_000_000_000,
  level: 50,
  source: 'ding',
}

// Mock CharacterSnap matching real shared/characterTypes.ts
export const MOCK_CHARACTER_SNAP = {
  character: MOCK_CHARACTER,
  zone: 'The Ruins of Old Paineel',
  level: MOCK_LEVEL_STATEMENT,
  lastWho: undefined,
  loc: undefined,
}

// Mock ComboSnap matching real shared/classCombo.ts
export const MOCK_COMBO_SNAP: ComboSnap = {
  current: {
    id: 'ci1', startTs: 1_700_000_000_000, startLo: 1_700_000_000_000, startHi: 1_700_000_000_000,
    endTs: null, endLo: null, endHi: null, startReason: 'who', expectedSlots: 3,
    levelLo: 50, levelHi: 50, evidenceCount: 1, userLocked: false,
    slots: [
      { candidates: ['WAR'], confidence: 1, provenance: 'who', because: ['/who'] },
      { candidates: ['SHD'], confidence: 1, provenance: 'who', because: ['/who'] },
      { candidates: ['PAL'], confidence: 1, provenance: 'who', because: ['/who'] },
    ],
  },
  ready: true,
  intervals: [],
}

// Mock LevelingSnap matching real shared/types.ts (state only, no seq)
export const MOCK_LEVELING_STATE = {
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

// Mock Loot state
export const MOCK_LOOT_STATE = [
  { ts: 1_700_000_000_010, item: 'Rubinous Blitz', source: 'Lord Nagafen', zone: 'Solusek A', disposition: 'kept' },
  { ts: 1_700_000_000_011, item: 'Mote of Minor Potential', source: 'a fire elemental', zone: 'Solusek A', disposition: 'kept' },
]

// Mock KillsSnap matching real shared/kills.ts: { v: number; mobs: KillMap }
export const MOCK_KILLS_SNAP: KillsSnap = {
  v: 5,
  mobs: {
    'lord_nagafen': {
      count: 5,
      bestTier: 2,
      firstTs: 1_700_000_000_000,
      lastTs: 1_700_000_000_100,
      credited: 5,
      display: 'Lord Nagafen',
      tiers: {
        2: { count: 5, firstTs: 1_700_000_000_000, lastTs: 1_700_000_000_100, credited: 5, lastCreditedTs: 1_700_000_000_100 },
      },
    },
    'a_fire_elemental': {
      count: 23,
      bestTier: -1,
      firstTs: 1_700_000_000_000,
      lastTs: 1_700_000_000_200,
      credited: 0,
      display: 'a fire elemental',
      tiers: {
        '-1': { count: 23, firstTs: 1_700_000_000_000, lastTs: 1_700_000_000_200, credited: 0, lastCreditedTs: 0 },
      },
    },
  },
}

// Mock BuffsSnap matching real shared/buffTypes.ts
export const MOCK_BUFFS_SNAP: BuffsSnap = {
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

// Mock RespawnSnap matching real shared/respawn.ts
export const MOCK_RESPAWN_SNAP: RespawnSnap = {
  v: 4,
  zone: 'Solusek A',
  rows: [
    {
      id: 'solusek_a::lord_nagafen',
      key: 'lord_nagafen',
      display: 'Lord Nagafen',
      zone: 'Solusek A',
      baseTs: 1_700_000_000_000,
      basis: 'death',
      estimateMs: 1800000,
      source: 'observed',
      autoAdjust: false,
      observedMs: 1800000,
      samples: 3,
      gapsMs: [1800000, 1850000, 1900000],
      customMs: undefined,
      wikiText: '30 minutes',
      wikiMs: 1800000,
      wikiPage: 'https://eqlwiki.com/wiki/Lord_Nagafen',
      kills: 5,
    },
  ],
  recent: [
    {
      key: 'lord_nagafen',
      display: 'Lord Nagafen',
      zone: 'Solusek A',
      lastTs: 1_700_000_000_000,
      kills: 5,
      watched: true,
      wikiText: '30 minutes',
      wikiMs: 1800000,
    },
  ],
  prefs: {
    watches: [
      { key: 'lord_nagafen', display: 'Lord Nagafen', customSec: undefined, autoAdjust: false },
    ],
  },
}

// Mock BuffTimersSnap matching real shared/buffTimers.ts
export const MOCK_BUFF_TIMERS_SNAP: BuffTimersSnap = {
  holds: [
    {
      key: 'lord_nagafen',
      target: 'Lord Nagafen',
      startedTs: 1_700_000_000_000,
      spell: 'Mesmerization VII',
      candidates: ['Mesmerization VII'],
      durationMs: 24000,
      source: 'db',
      count: 1,
      caster: 'Primitive',
    },
  ],
  ends: [],
  lockouts: undefined,
}

// Mock ProgressionSnap matching real shared/progressionTypes.ts
export const MOCK_PROGRESSION_SNAP: ProgressionSnap = {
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

// Mock CombatSnapshot matching real shared/combat.ts
export const MOCK_COMBAT_STATE: CombatSnapshot = {
  selectedId: 'fight-5',
  selected: {
    id: 'fight-5',
    kind: 'fight',
    name: 'Lord Nagafen +2',
    active: false,
    durationSec: 120,
    activeSec: 95,
    outTotal: 2_500_000,
    outDps: 20833,
    activeDps: 26316,
    entities: [
      { ...source('you', 'Primitive', 'you', []), total: 1_800_000, dps: 15000, pct: 72, hits: 100, crits: 20, critPct: 20, resists: 5, resistPct: 25, skills: [] },
      { ...source('pet:1', 'A loyal warder', 'pet', []), total: 700_000, dps: 5833, pct: 28, hits: 50, crits: 10, critPct: 20, resists: 2, resistPct: 20, skills: [] },
    ],
    inTotal: 500_000,
    inDps: 4167,
    incoming: [{ ...source('enemy:1', 'Lord Nagafen', 'enemy', []), total: 500_000, dps: 4167, hits: 80, resists: 0 }],
    defense: { swings: 100, hits: 60, avoided: { miss: 10, dodge: 10, parry: 5, riposte: 5, block: 5, absorb: 5 }, avoidedTotal: 40, avoidedPct: 40, defended: 25, defendedPct: 25, rates: { miss: 10, dodge: 10, parry: 5, riposte: 5, block: 5, absorb: 5 }, riposte: { events: 5, swings: 5, hits: 3, damage: 15000, pctOfSwingDamage: 2.5, taken: 2 } },
    procs: {
      combatAtEngage: [], slowExpected: false, coats: [], strikes: [], strikeCount: 0, slowLands: 0,
      poisonDamage: [], poisonDamageTotal: 0, dispels: [], dispelCount: 0, stanceSwitches: 0,
      invocationSwitches: 0, lanes: [], overall: { count: 0, swings: 0 }, procSkills: [], states: [],
    },
    enemyHealTotal: 0,
    incomingHealTotal: 100_000,
    incomingHealers: [{ name: 'Cleric Friend', total: 100_000, count: 10 }],
    healing: { healers: [], total: 0, hps: 0, restoredTotal: 0, absorbedTotal: 0, overheal: 0, enemyHealers: [], enemyTotal: 0, mitigation: { runeTotal: 0, runeCount: 0, runeMax: 0, absorbedSwings: 0, absorbedDamageShields: 0 } },
  },
  segments: [
    { id: 'fight-5', kind: 'fight', name: 'Lord Nagafen +2', durationSec: 120, total: 2_500_000, dps: 20833, activeSec: 95, activeDps: 26316, startTs: 1_700_000_000_000, active: false, zone: 'Solusek A', enemyHealTotal: 0 },
    { id: 'fight-4', kind: 'fight', name: 'a fire elemental +3', durationSec: 45, total: 800_000, dps: 17777, activeSec: 40, activeDps: 20000, startTs: 1_699_999_900_000, active: false, zone: 'Solusek A', enemyHealTotal: 0 },
  ],
  inCombat: false,
  zone: 'Solusek A',
  recent: [],
  stance: {},
  poison: { coat: { utility: undefined, combat: [] }, slow: { pulls: 0, landed: 0, noLand: 0, window: 0 } },
  zoneSessions: [{ id: 'zone', zone: 'Solusek A', startTs: 1_700_000_000_000, endTs: 0, total: 3_300_000, dps: 20000, live: true }],
  hydrating: false,
  roster: { seen: true, members: [], lastSignalTs: 0 },
  petNudge: { summonedTs: 1_700_000_000_005, expiresTs: 1_700_000_000_305 },
}

// Mock CharacterSheet matching real shared/characterSheet.ts
export const MOCK_CHARACTER_SHEET: CharacterSheet = {
  path: '/fake/Primitive_freeport-Inventory.txt',
  loadedAt: new Date().toISOString(),
  cells: [] as SheetCellView[],
  unplaced: [] as SheetCellView[],
  totals: {
    ac: 1500,
    stats: [
      { label: 'Strength', total: 300, from: 5 },
      { label: 'Stamina', total: 400, from: 5 },
    ] as GearStat[],
    saves: [
      { label: 'SV Fire', total: 150, from: 3 },
    ] as GearStat[],
    unsummed: [
      { label: 'Haste', values: ['36%', '21%'] },
    ] as GearUnsummed[],
    counted: 22,
    unknown: 1,
  } as GearTotals,
  carry: {
    lanes: [
      { id: 'equipped', label: 'Equipped', count: 22 },
      { id: 'bags', label: 'Bags', count: 40 },
      { id: 'bank', label: 'Bank', count: 120 },
      { id: 'depot', label: 'Depot', count: 5 },
    ] as CarryLane[],
    rows: [
      { lane: 'bags', name: 'Rubinous Blitz', count: 1, location: 'Main Bag' },
      { lane: 'bank', name: 'Mote of Minor Potential', count: 1, location: 'Bank Slot 1' },
    ] as CarryRow[],
  } as CarryAll,
}

// Mock LoadoutBook
export const MOCK_LOADOUT_BOOK = {
  version: 1,
  loadouts: [
    { name: 'Tank', classes: ['WAR', 'SHD', 'PAL'] as ClassAbbr[], items: [] },
  ],
  strategies: [],
}

// Mock ComboCorrections
export const MOCK_COMBO_CORRECTIONS = []

// Mock CharacterLoadout
export const MOCK_CHARACTER_LOADOUT = {
  name: 'Tank',
  classes: ['WAR', 'SHD', 'PAL'] as ClassAbbr[],
  items: [],
}

// Mock factory functions
export function createMockServeModule(snapshots: Record<string, { seq: number; state: unknown }>) {
  return async (moduleId: string) => {
    await new Promise((r) => setTimeout(r, 1))
    return snapshots[moduleId] ?? null
  }
}

export function createMockServeModuleOnly(snapshots: Record<string, { seq: number; state: unknown }>) {
  return async (moduleId: string, _only: readonly string[]) => {
    await new Promise((r) => setTimeout(r, 1))
    return snapshots[moduleId] ?? null
  }
}

export function createMockServeCombat(data: CombatSnapshot) {
  return async () => {
    await new Promise((r) => setTimeout(r, 1))
    return data
  }
}

export function createMockServeSearchFights(data: { hits: { summary: SegmentSummary }[]; corpus: number }) {
  return async () => {
    await new Promise((r) => setTimeout(r, 1))
    return { corpus: data.corpus, hits: data.hits.map(hit => ({ ...hit, score: 1 })) }
  }
}

export function createMockGetActiveCharacter(character: CharacterRef | null = MOCK_CHARACTER) {
  return () => character
}

export function createMockLoadInventoryDump() {
  return async () => {
    await new Promise((r) => setTimeout(r, 1))
    return {
      path: '/fake/Primitive_freeport-Inventory.txt',
      loadedAt: new Date().toISOString(),
      dump: { items: [], tables: [] },
    }
  }
}

export function createMockBuildCharacterSheet(sheet: CharacterSheet | null = MOCK_CHARACTER_SHEET) {
  return async () => {
    await new Promise((r) => setTimeout(r, 1))
    return sheet
  }
}

export function createMockGetLoadoutBook(book = MOCK_LOADOUT_BOOK) {
  return () => book
}

export function createMockGetComboCorrections(corrections = MOCK_COMBO_CORRECTIONS) {
  return () => corrections
}

export function createMockMatchingLoadout(loadout = MOCK_CHARACTER_LOADOUT) {
  return () => loadout
}