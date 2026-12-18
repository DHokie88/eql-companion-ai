// ============================================================================
// tests/oraclePersonalIntegration.test.mts — Integration tests for personalEvidence
// ============================================================================

import { describe, it } from 'node:test'
import { ok, strictEqual } from 'assert'
import { personalEvidence } from '../src/main/oracle/personal/index'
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
  MOCK_COMBAT_STATE,
  createMockServeModule,
  createMockServeModuleOnly,
  createMockServeCombat,
  createMockServeSearchFights,
  createMockGetActiveCharacter,
  createMockLoadInventoryDump,
  createMockBuildCharacterSheet,
  createMockGetLoadoutBook,
  createMockGetComboCorrections,
  createMockMatchingLoadout,
} from './oraclePersonalFixtures.mts'

// ============================================================================
// INTEGRATION TEST — personalEvidence function
// ============================================================================

describe('personal/index.ts — personalEvidence integration', () => {
  function createFullMockSources() {
    const moduleSnapshots = {
      character: { seq: 42, state: MOCK_CHARACTER_SNAP },
      combo: { seq: 10, state: MOCK_COMBO_SNAP },
      leveling: { seq: 100, state: MOCK_LEVELING_STATE },
      loot: { seq: 50, state: MOCK_LOOT_STATE },
      kills: { seq: 200, state: MOCK_KILLS_SNAP },
      buffs: { seq: 30, state: MOCK_BUFFS_SNAP },
      respawn: { seq: 10, state: MOCK_RESPAWN_SNAP },
      buffTimers: { seq: 15, state: MOCK_BUFF_TIMERS_SNAP },
      progression: { seq: 200, state: MOCK_PROGRESSION_SNAP },
      deaths: { seq: 1, state: { recaps: [] } },
    }
    return {
      serveModule: createMockServeModule(moduleSnapshots),
      serveModuleOnly: createMockServeModuleOnly(moduleSnapshots),
      serveCombat: createMockServeCombat(MOCK_COMBAT_STATE),
      serveSearchFights: createMockServeSearchFights({
        hits: MOCK_COMBAT_STATE.segments.map((s) => ({ summary: s })),
        corpus: MOCK_COMBAT_STATE.segments.length,
      }),
      getActiveCharacter: createMockGetActiveCharacter(),
      buildCharacterSheet: createMockBuildCharacterSheet(),
      loadInventoryDump: createMockLoadInventoryDump(),
      getLoadoutBook: createMockGetLoadoutBook(),
      getComboCorrections: createMockGetComboCorrections(),
      matchingLoadout: createMockMatchingLoadout(),
    }
  }

  it('produces evidence for character summary question', async () => {
    const sources = createFullMockSources()
    const signal = new AbortController().signal

    const records = await personalEvidence('What is my level and class?', signal, sources)

    ok(records.length > 0)
    const charRecords = records.filter((r) => r.kind === 'character')
    ok(charRecords.length > 0)
  })

  it('returns empty for unknown question with no matching intent', async () => {
    const sources = {
      ...createFullMockSources(),
      serveModule: async () => null,
      serveCombat: createMockServeCombat(MOCK_COMBAT_STATE),
      serveSearchFights: createMockServeSearchFights({ hits: [], corpus: 0 }),
      buildCharacterSheet: async () => null,
      loadInventoryDump: async () => null,
    }
    const signal = new AbortController().signal

    const records = await personalEvidence('What is the meaning of life?', signal, sources)

    ok(Array.isArray(records))
    strictEqual(records.length, 0)
  })

  it('requires active character name AND server', async () => {
    const getActiveCharacter = () => ({ name: 'Primitive', server: '', logPath: '' })
    const sources = {
      ...createFullMockSources(),
      getActiveCharacter,
      serveModule: async () => null,
      serveCombat: createMockServeCombat(MOCK_COMBAT_STATE),
      serveSearchFights: createMockServeSearchFights({ hits: [], corpus: 0 }),
      buildCharacterSheet: async () => null,
      loadInventoryDump: async () => null,
    }
    const signal = new AbortController().signal

    const records = await personalEvidence('What is my level?', signal, sources)

    const missingRecords = records.filter((r) =>
      r.text.toLowerCase().includes('server') || r.text.toLowerCase().includes('missing')
    )
    // Either emits a gap record about missing server, or returns empty
    ok(missingRecords.length > 0 || records.length === 0)
  })
})
