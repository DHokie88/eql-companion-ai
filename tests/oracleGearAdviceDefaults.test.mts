// oracleGearAdviceDefaults.test.mts — the DEFAULT dependency seam, verified against
// the real in-app modules. This file proves the contract's two halves at once:
//
//   * a dep that CAN read a committed corpus in this context DOES, through the real
//     loader the app uses (src/main/data/bundledJson.ts for items and quests, the
//     committed AA catalog snapshot for AA) — no network, no user files, no fixture
//     standing in for the real thing;
//   * a dep that CANNOT reach its authority (the Electron module graph, the engine
//     fold, renderer localStorage) answers `unavailable` with a non-empty reason,
//     which the pipeline discloses as a gap. It never fabricates a snapshot and
//     never throws at the caller.
//
// Everything here runs outside the app, so the Electron-reaching deps are exercised
// on exactly the path a non-app context takes: lazy import fails, the gap is stated.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gearEvidence } from '../src/main/oracle/gearAdvice/index'
import { defaultGearEvidenceDeps } from '../src/main/oracle/gearAdvice/deps'
import type { GearEvidenceRecord } from '../src/main/oracle/gearAdvice/index'

const DEPS = [
  'getActiveCharacter',
  'activeCharId',
  'outputStatus',
  'loadInventoryDump',
  'getPlans',
  'getProgress',
  'currentWornFocus',
  'readActiveCombo',
  'readGearIndex',
  'loadQuestCatalog',
  'loadAaCatalog',
  'readAaState',
  'readProgressionSnap',
  'readSkyRows',
  'readLootRows'
] as const

test('the default deps expose every method the contract names', () => {
  const deps = defaultGearEvidenceDeps()
  for (const name of DEPS) {
    assert.equal(typeof deps[name], 'function', `${name} must be a real function, not a stub`)
  }
})

test('readGearIndex builds the real index over the committed item corpus', async () => {
  const outcome = await defaultGearEvidenceDeps().readGearIndex()
  assert.equal(outcome.status, 'ok', `the committed corpus must be readable in a source tree: ${outcome.status === 'unavailable' ? outcome.reason : ''}`)
  if (outcome.status !== 'ok') return
  assert.ok(outcome.value.rows.length > 1000, 'the real corpus carries thousands of gear rows')
  assert.match(outcome.source, /gearIndex\.ts buildGearIndex/)
  assert.match(outcome.source, /items\.json/)
})

test('loadQuestCatalog reads the real bundled quest catalog', async () => {
  const outcome = await defaultGearEvidenceDeps().loadQuestCatalog()
  assert.equal(outcome.status, 'ok')
  if (outcome.status !== 'ok') return
  assert.ok(outcome.value.quests.length > 100, 'the real catalog carries hundreds of quests')
  assert.match(outcome.source, /quests\.json/)
})

test('loadAaCatalog reads the committed AA catalog snapshot', async () => {
  const outcome = await defaultGearEvidenceDeps().loadAaCatalog()
  assert.equal(outcome.status, 'ok')
  if (outcome.status !== 'ok') return
  assert.ok(outcome.value.entries.length > 100, 'the real AA catalog carries hundreds of abilities')
  assert.match(outcome.source, /aaCatalog\.json/)
})

test('the engine and renderer owned sources answer unavailable with a stated reason', async () => {
  const deps = defaultGearEvidenceDeps()
  for (const name of ['readActiveCombo', 'readAaState', 'readProgressionSnap', 'readSkyRows', 'readLootRows'] as const) {
    const outcome = await deps[name]()
    assert.equal(outcome.status, 'unavailable', `${name} must disclose its unavailable source outside the app`)
    if (outcome.status === 'unavailable') {
      assert.ok(outcome.reason.length > 20, `${name} must state WHY, not just that it is missing`)
      assert.ok(outcome.source.length > 0, `${name} must name the authority that owns the snapshot`)
    }
  }
})

test('missing and incompatible module snapshots are gaps rather than empty facts', async () => {
  for (const snapshot of [null, { state: {} }, { state: { current: {}, aaSpends: [{}], aaGains: [] } }]) {
    const deps = defaultGearEvidenceDeps(async () => snapshot)
    for (const name of ['readActiveCombo', 'readAaState', 'readProgressionSnap', 'readLootRows'] as const) {
      const outcome = await deps[name]()
      assert.equal(outcome.status, 'unavailable', name)
      assert.match(outcome.source, /engine/)
      assert.ok(outcome.reason)
    }
  }
})

test('the Electron-reaching deps resolve to a gap outside the app without throwing', async () => {
  const deps = defaultGearEvidenceDeps()
  for (const name of ['getActiveCharacter', 'activeCharId', 'outputStatus', 'loadInventoryDump', 'getPlans', 'getProgress', 'currentWornFocus'] as const) {
    // Either the module graph loads (inside the app) or it does not (here). Both are honest
    // answers; fabricating a character or a dump is not. A throw would be a third, wrong answer.
    const outcome = await deps[name]()
    assert.ok(outcome.status === 'ok' || outcome.status === 'unavailable')
    if (outcome.status === 'unavailable') {
      assert.ok(outcome.reason.length > 20, `${name} must state why it could not load`)
    }
  }
})

test('an irrelevant question with the default deps is still a cheap empty list', async () => {
  const records = await gearEvidence('hello there', new AbortController().signal, defaultGearEvidenceDeps())
  assert.deepEqual(records, [])
})

test('a relevant question with the default deps runs end to end and discloses its sources', async () => {
  const records = await gearEvidence('who am I and what am I wearing', new AbortController().signal, defaultGearEvidenceDeps())
  assert.ok(records.length > 0, 'the run must produce records')
  const disclosure = records.find((r): r is GearEvidenceRecord => r.title === 'Evidence sources and gaps')
  assert.ok(disclosure !== undefined, 'the run must disclose what it read and what it could not')
  assert.equal(disclosure.kind, 'notes')
  assert.match(disclosure.text, /Sources used:|Gaps/)
  // Outside the app the session and the dump are unreachable, and the run must SAY that
  // rather than invent a character or an inventory.
  assert.match(disclosure.text, /session|outputs/)
  for (const record of records) {
    assert.ok(['character', 'client', 'history', 'web', 'notes'].includes(record.kind))
    assert.ok(record.text.length > 0)
    assert.ok(!record.text.includes('hello there'))
  }
})