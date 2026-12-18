import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { transformSync } from 'esbuild'
import { MOCK_CHARACTER, MOCK_COMBAT_STATE } from './oraclePersonalFixtures.mts'
import type { CombatSnapshot, FightSearchResult } from '../src/shared/combat'
import type { personalEvidence } from '../src/main/oracle/personal/index.ts'

// Exercise the production personalEvidence(question, signal) path, including its lazy
// source adapters. Only app imports are stubbed; local producers and routing run as-is.
const entry = new URL('../src/main/oracle/personal/index.ts', import.meta.url)
const requireLocal = createRequire(entry)
const { code } = transformSync(readFileSync(entry, 'utf8'), {
  loader: 'ts', format: 'cjs', supported: { 'dynamic-import': false }
})
type Search = (query: string, limit: number, fallback: () => FightSearchResult) => Promise<FightSearchResult>
function app(search: Search, snapshot: CombatSnapshot = MOCK_COMBAT_STATE) {
  const queries: [string, number][] = []
  const snapshots: unknown[] = []
  const shim = {
    serveCombatSnapshot(opts: unknown) {
      snapshots.push(opts)
      return Promise.resolve(snapshot)
    },
    serveSearchFights(query: string, limit: number, fallback: () => FightSearchResult) {
      queries.push([query, limit])
      return search(query, limit, fallback)
    }
  }
  function load(name: string) {
    if (name === '../../session') return { getActiveCharacter: () => MOCK_CHARACTER }
    if (name === '../../dataServer/serveShim') return shim
    return name.startsWith('./') ? requireLocal(name) : {}
  }
  const module = { exports: {} }
  new Function('require', 'module', code)(load, module)
  const { personalEvidence: ask } = module.exports as { personalEvidence: typeof personalEvidence }
  return { ask, queries, snapshots }
}

const signal = new AbortController().signal
const empty = () => Promise.resolve({ hits: [], corpus: 0 })
for (const question of [
  'Compare my recent fights', 'Show my recent fights', 'Last 3 fights', 'Compare my last two pulls',
  'How does my DPS compare across my last 5 fights?', 'How does this fight compare to previous?',
  'Show trend of last few pulls', 'Show my DPS trend', 'Compare my damage across fights',
  'Compare my last fight with the previous fight', 'Compare my DPS for the last five fights',
  'Compare the last fight and the previous fight', 'Compare my fights by DPS',
  'Compare my DPS between fights', 'Show my most recent fights', 'Compare my last ten fights',
  'Compare my DPS to previous fights', 'Compare my damage from the last few fights',
  'Compare DPS on recent pulls', 'Compare my last two boss fights'
]) {
  test(`browse served summaries: ${question}`, async () => {
    const { ask, queries, snapshots } = app(empty)
    const rows = await ask(question, signal)
    assert.deepEqual(queries, [])
    assert.deepEqual(snapshots, [{ maxSegments: 10 }])
    assert.deepEqual(rows.filter(row => row.kind === 'character').map(row => row.id),
      ['combat:fight:fight-5', 'combat:fight:fight-4'])
    assert.match(rows[0].text, /Lord Nagafen \+2: 2,500,000 total; 20,833 DPS.*ENDED; zone Solusek A/)
    assert.ok(rows.some(row => row.title === 'Data Gap' && /ownership/.test(row.text)))
  })
}

for (const [question, target] of [
  ['What was my DPS against Lord Nagafen?', 'Lord Nagafen'],
  ['Show my last fight against Lord Nagafen', 'Lord Nagafen'],
  ['Compare my DPS on Lord Nagafen', 'Lord Nagafen'],
  ['Compare my DPS in Solusek A', 'Solusek A'],
  ['Find fights against Lord Nagafen?', 'Lord Nagafen'],
  ['Search fights Lord Nagafen', 'Lord Nagafen'],
  ['Search fights matching Lord Nagafen', 'Lord Nagafen'],
  ['Compare Lord Nagafen fights in Solusek A', 'Lord Nagafen Solusek A'],
  ['Recent Lord Nagafen fights', 'Lord Nagafen'],
  ['Compare fights: Lord Nagafen', 'Lord Nagafen'],
  ['Show fights for Lord Nagafen in Solusek A', 'Lord Nagafen Solusek A'],
  ['Compare my DPS in recent fights against Lord Nagafen', 'Lord Nagafen'],
  ['Compare my recent Lord Nagafen fights', 'Lord Nagafen'],
  ['Compare my fights vs. Lord Nagafen!', 'Lord Nagafen'],
  ['Search fights for "Lord Nagafen"', 'Lord Nagafen'],
  ['Show my recent fights in Solusek A', 'Solusek A'],
  ['Compare fights with a fire elemental', 'a fire elemental'],
  ['Fights against a fire elemental', 'a fire elemental'],
  ['Compare my DPS against Lord Nagafen', 'Lord Nagafen'],
  ['Search fight history for Lord Nagafen', 'Lord Nagafen']
]) {
  test(`search only literal name or zone: ${question}`, async () => {
    const { ask, queries, snapshots } = app(query => {
      const hits = MOCK_COMBAT_STATE.segments
        .filter(row => query.split(' ').every(term => `${row.name} ${row.zone}`.includes(term)))
        .map(summary => ({ summary, score: 1 }))
      return Promise.resolve({ hits, corpus: 42 })
    })
    const rows = await ask(question, signal)
    assert.deepEqual(queries, [[target, 10]])
    assert.deepEqual(snapshots, [])
    assert.match(rows[0].text, /42 fights searched, [12] returned/)
    assert.ok(rows[1].id.startsWith('combat:fight:') && target.split(' ').every(term => rows[1].text.includes(term)))
    assert.ok(rows.some(row => row.title === 'Data Gap' && /per-source/.test(row.text)))
  })
}

test('named fight summaries distinguish encounter DPS from personal DPS', async () => {
  const summary = MOCK_COMBAT_STATE.segments[0]
  const { ask } = app(() => Promise.resolve({ hits: [{ summary, score: 1 }], corpus: 42 }))
  const rows = await ask('Compare my DPS against Lord Nagafen', signal)
  assert.match(rows[1].text, /Lord Nagafen \+2: 2,500,000 total; 20,833 encounter DPS \(not personal DPS\)/)
})

test('plain comparison browses even without explicit recency words', async () => {
  for (const question of ['Compare my fights', 'Compare fights', 'Compare my DPS', 'Fight history', 'Show my fights']) {
    const { ask, queries, snapshots } = app(empty)
    const rows = await ask(question, signal)
    assert.deepEqual(queries, [], question)
    assert.equal(snapshots.length, 1, question)
    assert.equal(rows[0].id, 'combat:fight:fight-5', question)
  }
})

const named = 'Compare fights against Fippy Darkpaw'
test('production search fallback is a gap, not evidence of zero fights', async () => {
  const { ask, queries, snapshots } = app((_q, _limit, fallback) => Promise.resolve(fallback()))
  const rows = await ask(named, signal)
  assert.deepEqual(queries, [['Fippy Darkpaw', 10]])
  assert.deepEqual(snapshots, [])
  assert.deepEqual(rows.map(r => r.title), ['Data Gap'])
  assert.match(rows[0].text, /fight search.*unavailable/i)
})

test('failed search never substitutes recent fights or leaks engine errors', async () => {
  const { ask, snapshots } = app(() => Promise.reject(new Error('internal detail')))
  const rows = await ask(named, signal)
  assert.deepEqual(snapshots, [])
  assert.equal(rows.length, 1)
  assert.match(rows[0].text, /fight search.*unavailable/i)
  assert.doesNotMatch(rows[0].text, /internal detail/)
})

test('a settled search with zero hits retains the actual corpus, even when zero', async () => {
  for (const corpus of [0, 24]) {
    const { ask, snapshots } = app(() => Promise.resolve({ hits: [], corpus }))
    const rows = await ask(named, signal)
    assert.deepEqual(snapshots, [])
    assert.equal(rows[0].title, 'Fight Search')
    assert.ok(rows[0].text.startsWith(`Fippy Darkpaw: ${corpus} fights searched, 0 returned`))
    assert.ok(!rows.some(r => r.id.startsWith('combat:fight:') || /unavailable/.test(r.text)))
  }
})

test('abort wins over a failed search', async () => {
  const controller = new AbortController()
  const { ask } = app(() => {
    controller.abort()
    return Promise.reject(new Error('transport closed'))
  })
  await assert.rejects(ask(named, controller.signal), { name: 'AbortError' })
})

test('single fight still uses the selected segment and unrelated advice stays general', async () => {
  const { ask, snapshots, queries } = app(empty)
  const rows = await ask('What was my DPS in the last fight?', signal)
  assert.ok(rows.some(row => row.id.startsWith('combat:last-fight-dps:')))
  assert.deepEqual(await ask('How do I win fights as a cleric?', signal), [])
  assert.deepEqual(snapshots, [{ maxSegments: 1 }])
  assert.deepEqual(queries, [])
})

test('browse respects the engine availability guard, never inventing an empty history', async () => {
  const { ask, queries } = app(empty, { ...MOCK_COMBAT_STATE, hydrating: true })
  const rows = await ask('Recent fights', signal)
  assert.deepEqual(queries, [])
  assert.deepEqual(rows.map(row => row.title), ['Data Gap'])
  assert.match(rows[0].text, /hydrating/)
})

test('browse filters the zone aggregate, retains the live fight, and caps returned summaries', async () => {
  const fight = MOCK_COMBAT_STATE.segments[0]
  const { ask, snapshots } = app(empty, { ...MOCK_COMBAT_STATE, segments: [
    { ...fight, kind: 'current', id: 'live', active: true, zone: undefined },
    ...MOCK_COMBAT_STATE.segments,
    { ...fight, kind: 'zone', id: 'zone' }
  ] })
  const rows = await ask('Compare my pulls', signal, undefined, { maxRecords: 1 })
  assert.deepEqual(snapshots, [{ maxSegments: 1 }])
  assert.deepEqual(rows.filter(row => row.kind === 'character').map(row => row.id), ['combat:fight:live'])
  assert.match(rows[0].text, /LIVE\.$/)
  const all = await ask('Compare my pulls', signal)
  assert.deepEqual(all.filter(row => row.kind === 'character').map(row => row.id),
    ['combat:fight:live', 'combat:fight:fight-5', 'combat:fight:fight-4'])
})
