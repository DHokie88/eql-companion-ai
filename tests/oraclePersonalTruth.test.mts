import { test } from 'node:test'
import assert from 'node:assert/strict'
import { produceProgressionEvidence } from '../src/main/oracle/personal/progression.ts'
import { produceTimersEvidence } from '../src/main/oracle/personal/timers.ts'
import { EMPTY_RESPAWN_SNAP } from '../src/shared/respawn.ts'
import {
  createMockGetActiveCharacter, createMockServeModule, createMockServeModuleOnly,
  MOCK_CHARACTER_SNAP, MOCK_LEVELING_STATE, MOCK_PROGRESSION_SNAP, MOCK_RESPAWN_SNAP,
} from './oraclePersonalFixtures.mts'

function sources(states: Record<string, unknown>) {
  const snapshots = Object.fromEntries(Object.entries(states).map(([id, state]) => [id, { seq: 1, state }]))
  return {
    getActiveCharacter: createMockGetActiveCharacter(),
    serveModule: createMockServeModule(snapshots),
    serveModuleOnly: createMockServeModuleOnly(snapshots),
  }
}

const leveling = { levels: [], aaGains: [], aaSpends: [], aaPotions: [] }

test('AA purchases without an observed balance are history, not zero unspent', async () => {
  const { records, gaps } = await produceProgressionEvidence(sources({
    leveling: { ...leveling, aaSpends: MOCK_LEVELING_STATE.aaSpends },
  }))
  assert.ok(records.some(r => r.title === 'AA Spend'))
  assert.ok(!records.some(r => r.id === 'progression:aa'))
  assert.match(gaps.join(' '), /AA balance/i)
})

test('incomplete AA inputs never publish a balance or hide level history', async () => {
  const gain = { ts: 1000, amount: 5 }
  for (const state of [
    { ...MOCK_LEVELING_STATE, aaGains: undefined },
    { ...MOCK_LEVELING_STATE, aaSpends: undefined },
    { ...MOCK_LEVELING_STATE, aaGains: [gain] },
  ]) {
    const { records, gaps } = await produceProgressionEvidence(sources({ leveling: state }))
    assert.ok(records.some(r => r.title === 'Level Up'))
    assert.ok(!records.some(r => r.id === 'progression:aa'))
    assert.ok(!records.some(r => /undefined|NaN/.test(r.text)))
    assert.match(gaps.join(' '), /AA balance/i)
  }
})

test('AA accounting distinguishes an observed balance spent down to zero', async () => {
  const state = {
    ...leveling,
    aaGains: [{ ts: 1000, amount: 5, nowHave: 5 }],
    aaSpends: [{ ts: 2000, ability: 'Combat Fury', cost: 5 }],
  }
  const { records } = await produceProgressionEvidence(sources({ leveling: state }))
  assert.match(records.find(r => r.id === 'progression:aa')?.text ?? '', /^0 unspent\b/)
})

test('leveling history stays in log order across reads; latest ding is not the first', async () => {
  const state = {
    ...MOCK_LEVELING_STATE,
    levels: [{ ts: 1000, level: 12 }, { ts: 2000, level: 13 }],
    aaSpends: [...MOCK_LEVELING_STATE.aaSpends, { ts: 1_700_000_001_000, ability: 'Combat Fury', cost: 1 }],
    aaGains: [...MOCK_LEVELING_STATE.aaGains],
  }
  const before = structuredClone(state)
  for (const maxRecords of [undefined, 1]) {
    const { records } = await produceProgressionEvidence(sources({ leveling: state }), { maxRecords })
    assert.match(records.find(r => r.id === 'progression:levels')?.text ?? '', /^Level 13\b/)
    assert.equal(records.find(r => r.title === 'Level Up')?.id, 'progression:level-13')
    assert.deepEqual(state, before)
  }
})

test('level statement from /who outranks ding history without inventing a level-up', async () => {
  const level = { ts: MOCK_PROGRESSION_SNAP.lastTs, source: 'who', level: 11 }
  const { records } = await produceProgressionEvidence(sources({
    character: { ...MOCK_CHARACTER_SNAP, level }, leveling: MOCK_LEVELING_STATE, progression: MOCK_PROGRESSION_SNAP,
  }))
  const current = records.find(r => r.id === 'progression:levels')
  assert.match(current?.text ?? '', /^Level 11\b.*\/who/)
  assert.equal(current?.date, new Date(level.ts).toISOString())
  assert.deepEqual(records.filter(r => r.title === 'Level Up').map(r => r.id), ['progression:level-50'])
})

test('unavailable leveling preserves progression events and post-rebirth level', async () => {
  const progression = { ...MOCK_PROGRESSION_SNAP, rebirthTs: [MOCK_PROGRESSION_SNAP.lastTs] }
  const { records, gaps } = await produceProgressionEvidence(sources({ progression }))
  assert.match(gaps.join(' '), /leveling.*unavailable/i)
  assert.ok(records.some(r => r.id === 'progression:exp-summary'))
  assert.match(records.find(r => r.id === 'progression:levels')?.text ?? '', /^Level 1\b.*reincarnat/i)
})

const emptyTimers = {
  respawn: EMPTY_RESPAWN_SNAP,
  buffTimers: { holds: [], ends: [] },
  buffs: { active: [] },
}

test('unavailable timer feeds cannot prove there are no timers', async () => {
  const { records, gaps } = await produceTimersEvidence(sources({}))
  assert.deepEqual(records, [])
  for (const feed of ['respawn', 'buffTimers', 'buffs']) {
    assert.ok(gaps.some(gap => gap.toLowerCase().includes(feed.toLowerCase())), feed)
  }
})

test('only complete empty timer feeds support the empty record', async () => {
  const complete = await produceTimersEvidence(sources(emptyTimers))
  assert.deepEqual(complete.gaps, [])
  assert.deepEqual(complete.records.map(r => r.id), ['timer:empty'])
  for (const feed of Object.keys(emptyTimers)) {
    const partial = await produceTimersEvidence(sources({ ...emptyTimers, [feed]: null }))
    assert.deepEqual(partial.records, [])
    assert.ok(partial.gaps.some(gap => gap.toLowerCase().includes(feed.toLowerCase())))
  }
})

test('respawn sighting base is not a death; a newer sighting beats a due estimate', async () => {
  const now = Date.now()
  const row = {
    ...MOCK_RESPAWN_SNAP.rows[0], basis: 'sighting', baseTs: now - 3_600_000,
    seenTs: now - 5000, seenVia: 'combat',
  }
  const respawn = { ...MOCK_RESPAWN_SNAP, rows: [row] }
  const { records, gaps } = await produceTimersEvidence(sources({ respawn }))
  assert.equal(records.length, 1)
  assert.match(records[0].text, /UP.*seen.*combat/i)
  assert.match(records[0].text, /sighting/i)
  assert.doesNotMatch(records[0].text, /died|\bdue\b/i)
  assert.ok(gaps.length > 0)
})

test('stale sightings expire and unwatched recent kills never create clocks', async () => {
  const now = Date.now()
  const row = { ...MOCK_RESPAWN_SNAP.rows[0], baseTs: now - 7_200_000, seenTs: now - 3_600_000 }
  const recent = [{ ...MOCK_RESPAWN_SNAP.recent[0], key: 'other', watched: false, lastTs: row.baseTs }]
  const respawn = { ...MOCK_RESPAWN_SNAP, rows: [row, { ...row, zone: 'Elsewhere' }], recent }
  const { records } = await produceTimersEvidence(sources({ ...emptyTimers, respawn }))
  assert.deepEqual(records.map(r => r.id), [`timer:respawn-${row.key}`])
  assert.match(records[0].text, /due long ago.*(death|died)/i)
  assert.doesNotMatch(records[0].text, /\bUP\b/)
})
