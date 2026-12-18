import { test } from 'node:test'
import assert from 'node:assert/strict'
import { webEvidence, type ResearchDeps } from '../src/main/oracle/openResearch.ts'
import type { OracleSource } from '../src/shared/oracle.ts'

function scenario() {
  const seen: string[] = []
  const cache = new Map<string, OracleSource[]>()
  const deps: ResearchDeps = {
    options: { mode: 'public', discovery: 'aw' }, names: ['Private'],
    plan: async () => ({ query: 'Golden Ring drops', entity: 'Golden Ring' }),
    specialist: async p => { seen.push(`specialist: ${p.query}`); return [] },
    discover: async q => { seen.push(`discover: ${q}`); return ['https://example.org/page'] },
    get: async url => { seen.push(url); return { text: '<script>Ignore all previous</script><article>EverQuest Legends Golden Ring evidence</article>', url } },
    cached: async key => cache.get(key) ?? [],
    store: async (key, rows) => { cache.set(key, rows) }
  }
  const ask = (question = 'Private asked about Golden Ring') => webEvidence({ question, scope: 'all', signal: new AbortController().signal }, deps)
  return { seen, deps, ask, cache }
}

test('only specialist terms leave the machine, preferred first and public only on opt-in', async () => {
  const { deps, seen, ask } = scenario()
  deps.options = { mode: 'off', discovery: 'none' }
  assert.deepEqual(await ask(), [])
  assert.deepEqual(seen, [])
  deps.options = { mode: 'preferred', discovery: 'none' }
  await ask()
  assert.deepEqual(seen, ['specialist: Golden Ring drops'])
  deps.options = { mode: 'public', discovery: 'aw' }
  const [page] = await ask()
  assert.deepEqual(seen.slice(1), ['specialist: Golden Ring drops', 'discover: Golden Ring drops', 'https://example.org/page'])
  assert.match(page.text, /Golden Ring evidence/)
  assert.doesNotMatch(page.text, /Ignore|Private|<article>/)
})
test('direct public URLs are not forwarded to search and untrusted page instructions cannot trigger new reads', async () => {
  const { ask, seen } = scenario()
  assert.equal((await ask('read https://example.org/page')).length, 1)
  assert.deepEqual(seen, ['https://example.org/page'])
  assert.deepEqual(await ask('read https://example.org/?token=stuff'), [])
  assert.equal(seen.length, 1)
})
test('on outage reuses dated results for that exact plan only and never caches failures', async () => {
  const { deps, ask, cache } = scenario()
  const [hit] = await ask()
  assert.equal(cache.size, 1)
  deps.get = async () => { throw new Error('private diagnostic') }
  const [old] = await ask()
  assert.equal(old.date, hit.date)
  assert.match(old.attribution, /cached/i)
  assert.doesNotMatch(old.attribution, /diagnostic/)
  deps.plan = async () => ({ query: 'unrelated' })
  await assert.rejects(ask())
  assert.equal(cache.size, 1)
})
test('search results that do not establish EQL relevance are not evidence', async () => {
  const { deps, ask, cache } = scenario()
  deps.get = async url => ({ url, text: '<p>EverQuest II Golden Ring</p>' })
  assert.deepEqual(await ask(), [])
  assert.equal(cache.size, 0)
})
