import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createClientEvidence, type ClientEvidenceQuery } from '../src/main/oracle/clientData/index'

interface Captured { method: string; query: Record<string, unknown> }

/** Empty result shapes per method, so routing is observable through captured calls alone. */
function emptyResult(method: string): unknown {
  if (method === 'rankings') {
    return { dataset: null, total: 0, page: 1, pageSize: 200, records: [], categories: [], subcategories: [],
      counts: { dd: 0, dot: 0, aoe: 0, heal: 0, hot: 0 }, groupCounts: { ranked: 0, zeroMana: 0, excluded: 0 },
      highlights: [], contextRevision: null, modelVersion: '1', level: 0 }
  }
  if (method === 'detail') return { dataset: null, record: null }
  if (method === 'compare') return { dataset: null, level: 0, scope: '', results: [] }
  return { dataset: null, total: 0, page: 1, pageSize: 200, records: [], categories: [], subcategories: [] }
}

function recording(calls: Captured[]): ClientEvidenceQuery {
  return async <T,>(method: string, query: object): Promise<T> => {
    calls.push({ method, query: query as Record<string, unknown> })
    return emptyResult(method) as T
  }
}
const signal = (): AbortSignal => new AbortController().signal

test('irrelevant questions return no records and make no queries at all', async () => {
  const calls: Captured[] = []
  const evidence = createClientEvidence(recording(calls))
  for (const question of ['hello', 'what is the weather today', 'tell me a joke about penguins', 'when is the raid night']) {
    assert.deepEqual(await evidence(question, signal()), [], question)
  }
  assert.deepEqual(calls, [])
})

test('a pre-aborted signal rejects before any query runs', async () => {
  const calls: Captured[] = []
  const evidence = createClientEvidence(recording(calls))
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(evidence('best damage spells', controller.signal),
    (error: unknown) => error instanceof DOMException && error.name === 'AbortError')
  assert.deepEqual(calls, [])
})

test('a plain spell question routes to detail with a name search', async () => {
  const calls: Captured[] = []
  const evidence = createClientEvidence(recording(calls))
  await evidence('What does Fireball do?', signal())
  assert.deepEqual(calls.map((call) => call.method), ['search'])
  assert.equal(String(calls[0].query.text).toLowerCase(), 'fireball')
})

test('class filters match whole words, never substrings', async () => {
  const enchanter: Captured[] = []
  await createClientEvidence(recording(enchanter))('best enchanter damage spells', signal())
  assert.equal(enchanter[0].method, 'rankings')
  assert.deepEqual(enchanter[0].query.classes, ['ENC'])

  const efficiency: Captured[] = []
  await createClientEvidence(recording(efficiency))('best damage spells by mana efficiency', signal())
  assert.equal(efficiency[0].method, 'rankings')
  assert.equal(efficiency[0].query.classes, undefined, 'efficiency must not filter to Enchanter')

  const sk: Captured[] = []
  await createClientEvidence(recording(sk))('best damage spells for the sk', signal())
  assert.deepEqual(sk[0].query.classes, ['SHD'])

  const reward: Captured[] = []
  await createClientEvidence(recording(reward))('show me damage spells and rewards', signal())
  assert.equal(reward[0].method, 'search')
  assert.equal(reward[0].query.classes, undefined, 'reward must not filter to Warrior')
})

test('level, category and sort keywords build the rankings query', async () => {
  const cases: [string, Record<string, unknown>][] = [
    ['best damage spells at level 60', { level: 60, categoryTab: 'dd', sortBy: 'amount' }],
    ['best dot damage spells', { categoryTab: 'dot', sortBy: 'amount' }],
    ['best aoe damage spells', { categoryTab: 'aoe', sortBy: 'amount' }],
    ['best healing spells', { categoryTab: 'heal', sortBy: 'amount' }],
    ['best healing over time spells', { categoryTab: 'hot', sortBy: 'amount' }],
    ['most efficient damage per mana', { sortBy: 'efficiency' }],
    ['highest damage spells', { sortBy: 'amount' }]
  ]
  for (const [question, expected] of cases) {
    const calls: Captured[] = []
    await createClientEvidence(recording(calls))(question, signal())
    const rankings = calls.filter((call) => call.method === 'rankings')
    assert.ok(rankings.length >= 1, `${question} must query rankings`)
    for (const [key, value] of Object.entries(expected)) {
      assert.equal(rankings[0].query[key], value, `${question}: ${key}`)
    }
    assert.equal(rankings[0].query.pageSize, 200, question)
    assert.deepEqual(rankings[0].query.analysis, { scope: 'single', targets: 4 }, question)
  }
})

test('learn-at-level questions route to byLevel at that level', async () => {
  const calls: Captured[] = []
  await createClientEvidence(recording(calls))('what spells can I learn at level 25', signal())
  const levels = calls.filter((call) => call.method === 'byLevel')
  assert.equal(levels.length, 1)
  assert.equal(levels[0].query.level, 25)
  assert.equal(levels[0].query.view, 'at')
})

test('a compare question resolves each name with its own search', async () => {
  const calls: Captured[] = []
  await createClientEvidence(recording(calls))('compare Fireball and Bolt One', signal())
  assert.deepEqual(calls.map((call) => call.method), ['search', 'search'])
  assert.deepEqual(calls.map((call) => String(call.query.text).toLowerCase()), ['fireball', 'bolt one'])
})

test('a rank suffix is separated from the spell name before searching', async () => {
  const calls: Captured[] = []
  await createClientEvidence(recording(calls))('What does Fireball II do?', signal())
  assert.equal(calls[0].method, 'search')
  assert.equal(String(calls[0].query.text).toLowerCase(), 'fireball')
})