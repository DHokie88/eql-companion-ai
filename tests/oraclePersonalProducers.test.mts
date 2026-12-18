// ============================================================================
// tests/oraclePersonalProducers.test.mts — Evidence producer tests (part 1)
// ============================================================================

import { describe, it } from 'node:test'
import { strictEqual, ok, fail } from 'assert'
import { produceCharacterEvidence } from '../src/main/oracle/personal/character'
import { produceGearEvidence } from '../src/main/oracle/personal/gear'
import { produceLootEvidence } from '../src/main/oracle/personal/loot'
import { produceKillsEvidence } from '../src/main/oracle/personal/kills'
import { produceBuffsEvidence } from '../src/main/oracle/personal/buffs'
import { produceTimersEvidence } from '../src/main/oracle/personal/timers'
import {
  MOCK_CHARACTER_SNAP,
  MOCK_COMBO_SNAP,
  MOCK_LEVELING_STATE,
  MOCK_LOOT_STATE,
  MOCK_KILLS_SNAP,
  MOCK_BUFFS_SNAP,
  MOCK_RESPAWN_SNAP,
  MOCK_BUFF_TIMERS_SNAP,
  MOCK_PROGRESSION_SNAP,
  createMockServeModule,
  createMockServeModuleOnly,
  createMockGetActiveCharacter,
  createMockBuildCharacterSheet,
  createMockGetLoadoutBook,
  createMockGetComboCorrections,
  createMockMatchingLoadout,
} from './oraclePersonalFixtures.mts'

// ============================================================================
// EVIDENCE PRODUCER TESTS (Synthetic - using mocks)
// ============================================================================

describe('personal/character.ts — produceCharacterEvidence', () => {
  it('returns character summary records', async () => {
    const snapshots = {
      character: { seq: 42, state: MOCK_CHARACTER_SNAP },
      combo: { seq: 10, state: MOCK_COMBO_SNAP },
      progression: { seq: 20, state: MOCK_PROGRESSION_SNAP },
      leveling: { seq: 100, state: MOCK_LEVELING_STATE },
    }
    const serveModule = createMockServeModule(snapshots)
    const getActiveCharacter = createMockGetActiveCharacter()
    const getLoadoutBook = createMockGetLoadoutBook()
    const getComboCorrections = createMockGetComboCorrections()
    const matchingLoadout = createMockMatchingLoadout()

    const { records } = await produceCharacterEvidence({ serveModule, getActiveCharacter, getLoadoutBook, getComboCorrections, matchingLoadout })

    ok(records.length > 0)
    const levelRecord = records.find((r) => r.id === 'character:level')
    ok(levelRecord, 'Should have level record')
    strictEqual(levelRecord.kind, 'character')
    ok(levelRecord.text.includes('50'))
    ok(levelRecord.attribution.includes('character module') || levelRecord.attribution.includes('leveling module'))
  })

  it('includes combo/class info', async () => {
    const snapshots = {
      character: { seq: 42, state: MOCK_CHARACTER_SNAP },
      combo: { seq: 10, state: MOCK_COMBO_SNAP },
      progression: { seq: 20, state: MOCK_PROGRESSION_SNAP },
      leveling: { seq: 100, state: MOCK_LEVELING_STATE },
    }
    const serveModule = createMockServeModule(snapshots)
    const getActiveCharacter = createMockGetActiveCharacter()
    const getLoadoutBook = createMockGetLoadoutBook()
    const getComboCorrections = createMockGetComboCorrections()
    const matchingLoadout = createMockMatchingLoadout()

    const { records } = await produceCharacterEvidence({ serveModule, getActiveCharacter, getLoadoutBook, getComboCorrections, matchingLoadout })
    const comboRecord = records.find((r) => r.id === 'character:combo')
    ok(comboRecord, 'Should have combo record')
    ok(comboRecord.text.includes('WAR') || comboRecord.text.includes('SHD') || comboRecord.text.includes('PAL'))
  })

  it('includes zone info', async () => {
    const snapshots = {
      character: { seq: 42, state: MOCK_CHARACTER_SNAP },
      combo: { seq: 10, state: MOCK_COMBO_SNAP },
      progression: { seq: 20, state: MOCK_PROGRESSION_SNAP },
      leveling: { seq: 100, state: MOCK_LEVELING_STATE },
    }
    const serveModule = createMockServeModule(snapshots)
    const getActiveCharacter = createMockGetActiveCharacter()
    const getLoadoutBook = createMockGetLoadoutBook()
    const getComboCorrections = createMockGetComboCorrections()
    const matchingLoadout = createMockMatchingLoadout()

    const { records } = await produceCharacterEvidence({ serveModule, getActiveCharacter, getLoadoutBook, getComboCorrections, matchingLoadout })
    const zoneRecord = records.find((r) => r.id === 'character:zone')
    ok(zoneRecord, 'Should have zone record')
    ok(zoneRecord.text.includes('Ruins of Old Paineel'))
  })

  it('returns empty when no active character', async () => {
    const snapshots = {
      character: { seq: 42, state: MOCK_CHARACTER_SNAP },
      combo: { seq: 10, state: MOCK_COMBO_SNAP },
      progression: { seq: 20, state: MOCK_PROGRESSION_SNAP },
      leveling: { seq: 100, state: MOCK_LEVELING_STATE },
    }
    const serveModule = createMockServeModule(snapshots)
    const getActiveCharacter = () => null
    const getLoadoutBook = createMockGetLoadoutBook()
    const getComboCorrections = createMockGetComboCorrections()
    const matchingLoadout = createMockMatchingLoadout()

    const { records } = await produceCharacterEvidence({ serveModule, getActiveCharacter, getLoadoutBook, getComboCorrections, matchingLoadout })
    strictEqual(records.length, 0)
  })

  it('respects abort signal', async () => {
    const controller = new AbortController()
    controller.abort()
    const snapshots = {
      character: { seq: 42, state: MOCK_CHARACTER_SNAP },
      combo: { seq: 10, state: MOCK_COMBO_SNAP },
      progression: { seq: 20, state: MOCK_PROGRESSION_SNAP },
      leveling: { seq: 100, state: MOCK_LEVELING_STATE },
    }
    const serveModule = createMockServeModule(snapshots)
    const getActiveCharacter = createMockGetActiveCharacter()
    const getLoadoutBook = createMockGetLoadoutBook()
    const getComboCorrections = createMockGetComboCorrections()
    const matchingLoadout = createMockMatchingLoadout()

    try {
      await produceCharacterEvidence({ serveModule, getActiveCharacter, getLoadoutBook, getComboCorrections, matchingLoadout }, { signal: controller.signal })
      fail('Should have thrown')
    } catch (e) {
      ok(e instanceof Error)
      ok(e.name === 'AbortError' || e.message.includes('abort'))
    }
  })
})

describe('personal/gear.ts — produceGearEvidence', () => {
  it('returns gear records from character sheet', async () => {
    const serveModule = createMockServeModule({ character: { seq: 42, state: MOCK_CHARACTER_SNAP } })
    const getActiveCharacter = createMockGetActiveCharacter()
    const buildCharacterSheet = createMockBuildCharacterSheet()

    const { records } = await produceGearEvidence({ buildCharacterSheet, serveModule, getActiveCharacter })

    ok(records.length > 0)
    const summary = records.find((r) => r.id === 'gear:summary')
    ok(summary)
    strictEqual(summary.kind, 'character')
  })

  it('returns empty when no character sheet', async () => {
    const serveModule = createMockServeModule({ character: { seq: 42, state: MOCK_CHARACTER_SNAP } })
    const getActiveCharacter = createMockGetActiveCharacter()
    const buildCharacterSheet = async () => null

    const { records } = await produceGearEvidence({ buildCharacterSheet, serveModule, getActiveCharacter })
    strictEqual(records.length, 0)
  })
})

describe('personal/loot.ts — produceLootEvidence', () => {
  it('returns recent loot records', async () => {
    const serveModule = createMockServeModule({ loot: { seq: 50, state: MOCK_LOOT_STATE } })
    const getActiveCharacter = createMockGetActiveCharacter()

    const { records } = await produceLootEvidence({ serveModule, getActiveCharacter })

    ok(records.length > 0)
    const lootRecord = records.find((r) => r.id.startsWith('loot:'))
    ok(lootRecord)
    strictEqual(lootRecord.kind, 'history')
    ok(lootRecord.text.includes('Rubinous Blitz') || lootRecord.text.includes('Mote'))
  })

  it('respects maxRecords option', async () => {
    const serveModule = createMockServeModule({ loot: { seq: 50, state: MOCK_LOOT_STATE } })
    const getActiveCharacter = createMockGetActiveCharacter()

    const { records } = await produceLootEvidence({ serveModule, getActiveCharacter }, { maxRecords: 1 })
    ok(records.length <= 1)
  })
})

describe('personal/kills.ts — produceKillsEvidence', () => {
  it('returns kill count records', async () => {
    const serveModule = createMockServeModule({ kills: { seq: 200, state: MOCK_KILLS_SNAP } })
    const getActiveCharacter = createMockGetActiveCharacter()

    const { records } = await produceKillsEvidence({ serveModule, getActiveCharacter })

    ok(records.length > 0)
    const killRecord = records.find((r) => r.id === 'kills:summary')
    ok(killRecord)
    strictEqual(killRecord.kind, 'history')
    ok(killRecord.text.includes('28'))
  })

  it('includes boss kill details', async () => {
    const serveModule = createMockServeModule({ kills: { seq: 200, state: MOCK_KILLS_SNAP } })
    const getActiveCharacter = createMockGetActiveCharacter()

    const { records } = await produceKillsEvidence({ serveModule, getActiveCharacter })
    const bossRecord = records.find((r) => r.id === 'kills:lord_nagafen')
    ok(bossRecord)
    ok(bossRecord.text.includes('5'))
  })
})

describe('personal/buffs.ts — produceBuffsEvidence', () => {
  it('returns active buff records', async () => {
    const serveModule = createMockServeModule({ buffs: { seq: 30, state: MOCK_BUFFS_SNAP } })
    const getActiveCharacter = createMockGetActiveCharacter()

    const { records } = await produceBuffsEvidence({ serveModule, getActiveCharacter })

    ok(records.length > 0)
    const buffRecord = records.find((r) => r.id.startsWith('buff:'))
    ok(buffRecord)
    strictEqual(buffRecord.kind, 'character')
    ok(buffRecord.text.includes('Armor of Experience') || buffRecord.text.includes('Swift Like the Wind'))
  })

  it('includes remaining time', async () => {
    const serveModule = createMockServeModule({ buffs: { seq: 30, state: MOCK_BUFFS_SNAP } })
    const getActiveCharacter = createMockGetActiveCharacter()

    const { records } = await produceBuffsEvidence({ serveModule, getActiveCharacter })
    for (const r of records) {
      if (r.id.startsWith('buff:')) {
        ok(r.text.includes('remaining') || r.text.includes('min') || r.text.includes('sec'))
      }
    }
  })
})

describe('personal/timers.ts — produceTimersEvidence', () => {
  it('returns respawn timer records', async () => {
    const snapshots = {
      respawn: { seq: 10, state: MOCK_RESPAWN_SNAP },
      buffTimers: { seq: 15, state: MOCK_BUFF_TIMERS_SNAP },
      buffs: { seq: 30, state: MOCK_BUFFS_SNAP },
    }
    const serveModule = createMockServeModule(snapshots)
    const serveModuleOnly = createMockServeModuleOnly(snapshots)
    const getActiveCharacter = createMockGetActiveCharacter()

    const { records } = await produceTimersEvidence({ serveModule, serveModuleOnly, getActiveCharacter })

    ok(records.length > 0)
    const timerRecord = records.find((r) => r.id.startsWith('timer:'))
    ok(timerRecord)
    strictEqual(timerRecord.kind, 'character')
    ok(timerRecord.text.includes('Lord Nagafen'))
  })
})
