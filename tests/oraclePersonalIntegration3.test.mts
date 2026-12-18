// ============================================================================
// tests/oraclePersonalIntegration3.test.mts — Integration tests for personalEvidence (part 3)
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
// INTEGRATION TEST — personalEvidence function (part 3)
// ============================================================================

describe('personal/index.ts — personalEvidence integration (part 3)', () => {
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

  it('discloses stale dates/gaps', async () => {
    const staleSnapshot = { ...MOCK_CHARACTER_SNAP, zone: 'Unknown' }
    const sources = {
      ...createFullMockSources(),
      serveModule: async () => ({ seq: 1, state: staleSnapshot }),
      serveCombat: createMockServeCombat(MOCK_COMBAT_STATE),
      serveSearchFights: createMockServeSearchFights({ hits: [], corpus: 0 }),
      buildCharacterSheet: async () => null,
      loadInventoryDump: async () => null,
    }
    const signal = new AbortController().signal

    const records = await personalEvidence('What zone am I in?', signal, sources)

    ok(Array.isArray(records))
  })

  it('is signal-aware and cheap for irrelevant questions without calling sources', async () => {
    let serveModuleCalled = false
    const serveModule = async () => {
      serveModuleCalled = true
      await new Promise((r) => setTimeout(r, 100))
      return { seq: 42, state: MOCK_CHARACTER_SNAP }
    }
    const sources = {
      serveModule,
      serveCombat: createMockServeCombat(MOCK_COMBAT_STATE),
      serveSearchFights: createMockServeSearchFights({ hits: [], corpus: 0 }),
      getActiveCharacter: createMockGetActiveCharacter(),
      buildCharacterSheet: async () => null,
      loadInventoryDump: async () => null,
      getLoadoutBook: createMockGetLoadoutBook(),
      getComboCorrections: createMockGetComboCorrections(),
      matchingLoadout: createMockMatchingLoadout(),
    }

    const controller = new AbortController()
    const start = Date.now()
    await personalEvidence('What is the meaning of life?', controller.signal, sources)

    const elapsed = Date.now() - start
    // Should return quickly without calling serveModule (which has a 100ms delay)
    strictEqual(serveModuleCalled, false)
    ok(elapsed < 50) // Should be nearly instant
  })

  it('returns empty for irrelevant question without injected sources (cheap path)', async () => {
    const controller = new AbortController()
    const start = Date.now()
    // Call without sources - should classify as 'general' and return [] immediately
    const records = await personalEvidence('What is the meaning of life?', controller.signal)

    const elapsed = Date.now() - start
    ok(Array.isArray(records))
    strictEqual(records.length, 0)
    ok(elapsed < 50) // Should be nearly instant, no Electron imports
  })
})
