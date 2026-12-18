import assert from 'node:assert/strict'
import type { OracleSource } from '../src/shared/oracle.ts'
import { fetchPublicText } from '../src/main/oracle/publicWeb'
import { searchAw } from '../src/main/oracle/researchAw'
import { test } from 'node:test'
import { bounded, createWebEvidence, readers, type ResearchHost } from '../src/main/oracle/researchRuntime.ts'
import { publicPlan } from '../src/main/oracle/publicPlan.ts'
import type { OracleWorkspace, WorkspaceRecord } from '../src/main/oracle/workspace/index.ts'
import type { DataOptions } from '../src/shared/oracleData.ts'

const preferred: DataOptions = { mode: 'preferred', discovery: 'none' }
const discover: DataOptions = { mode: 'public', discovery: 'aw' }
const signal = new AbortController().signal
const page = JSON.stringify({ parse: { title: 'Golden Ring', text: '<p>Golden Ring: 5 mana.</p>' } })
const official = 'window.EQL.News.articles = [{"title":"Golden Ring update","pageName":"ring","start_date_epoch":"1765756800","subtypeArray":["eqlegends"]}]'
function fixture() {
  const calls: string[] = []
  const writes: string[] = []
  const cache = new Map<string, WorkspaceRecord[]>()
  const workspace = {
    getCache: async (key: string) => cache.get(key) ?? [],
    putCache: async (key: string, rows: WorkspaceRecord[]) => { writes.push(key); cache.set(key, rows) }
  } as OracleWorkspace
  const host = {
    names: async () => ['Crimson', 'Testrealm'],
    plan: async (q: string, names: string[]) => publicPlan(q, ['Golden Ring', 'Crimson'].map(title => ({
      kind: 'items' as const, title, id: title, text: 'Local details', url: null, attribution: 'fixture', date: null
    })), names),
    get: async (url: string, _signal: AbortSignal) => {
      calls.push(url)
      if (url.includes('action=parse')) return { url, text: page }
      if (url.endsWith('/patch-notes')) return { url, text: official }
      if (url.endsWith('/patch-notes/ring')) return { url, text: '<div class="news-article-body">Golden Ring changed.</div>' }
      return { url, text: '' }
    },
    discover: async (query: string) => { calls.push(`search:${query}`); return [] as string[] }
  }
  const ask = (q = 'Where does Golden Ring drop for Crimson on Testrealm?', options = preferred, abort = signal) =>
    createWebEvidence(host)(q, abort, options, workspace)
  return { calls, writes, cache, workspace, host, ask }
}

test('off is dark even without Electron; the worker plan is the only outbound search input', async () => {
  const { calls, workspace, ask } = fixture()
  assert.deepEqual(await createWebEvidence(publicHost())('epic quest', signal, { mode: 'off', discovery: 'none' }, workspace), [])
  assert.deepEqual(await ask('Crimson'), [])
  assert.deepEqual(await ask('Golden Ring token=fixture'), [])
  assert.equal(calls.length, 0)
  const rows = await ask(undefined, discover)
  assert.deepEqual(rows.map(r => r.kind), ['web', 'web'])
  assert.match(rows[0].text, /5 mana/)
  assert.ok(rows[0].date && Number.isFinite(Date.parse(rows[0].date)))
  assert.match(rows[0].attribution, /retrieved/i)
  assert.equal(rows[1].date, '2025-12-15')
  assert.match(rows[1].attribution, /official/)
  assert.ok(calls[0].includes('page=Golden+Ring'))
  assert.doesNotMatch(calls.join(' '), /Crimson|Testrealm|Where|search:|Local details/i)
})
test('each source retains its own last good result and dates; an updated article replaces the old one', async () => {
  const { ask, host, writes, cache } = fixture()
  const [wiki, news] = await ask()
  host.get = async url => ({ url, text: url.endsWith('/patch-notes')
    ? official.replace('"ring"', '"ring-two"').replace('Ring update', 'Ring revision')
    : url.endsWith('/ring-two') ? '<article class="news-article-body">Updated!</article>' : '<p>no entries</p>' })
  const mixed = await ask()
  assert.equal(mixed.length, 2)
  assert.ok(mixed.some(r => r.id === wiki.id && r.date === wiki.date && /^Cached/.test(r.attribution)))
  assert.ok(mixed.some(r => r.text === 'Updated!' && r.id !== news.id && !/^Cached/.test(r.attribution)))
  const count = writes.length
  host.get = async () => { throw Error('private diagnostic') }
  const fallback = await ask()
  assert.equal(fallback.length, 2)
  assert.ok(fallback.every(r => /^Cached/.test(r.attribution) && !/diagnostic|Cached.+Cached/.test(r.attribution)))
  assert.equal(writes.length, count)
  assert.ok([...cache].every(([key, rows]) => !key.includes('Ring') && rows.every(row => row.kind === 'web')))
  await assert.rejects(ask('patch notes'), /unavailable/i)
  assert.equal(writes.length, count)
})
test('explicit and discovered links pass privacy and public host checks before transport', async () => {
  const { ask, host, calls } = fixture()
  for (const url of ['https://reddit.com/r/game', 'https://redd.it/abc', 'https://cdn.discordapp.com/files',
    'https://discord.gg/group', 'https://forum.ownedcore.com/game', 'http://127.1/data', 'https://intranet/file',
    'https://example.org/Crim%73on', 'https://example.org/a?token=x', 'https://example.org/%74oken/abc',
    'https://example.org/name%40example.com', 'https://example.org/path/eqlog_Fixture_Testrealm.txt']) {
    assert.deepEqual(await ask('read ' + url, discover), [], url)
  }
  assert.equal(calls.length, 0)
  host.get = async url => {
    calls.push(url)
    return { url, text: url.includes('example.org') ? '<main>EverQuest Legends Golden Ring stats for this item.</main>' : '' }
  }
  host.discover = async q => { calls.push('search:' + q); return ['https://discord.com/path', 'https://example.org/guide'] }
  const [row] = await ask(undefined, discover)
  assert.equal(row.url, 'https://example.org/guide')
  assert.deepEqual(calls.slice(-2), ['search:Golden Ring drops', 'https://example.org/guide'])
  calls.length = 0
  assert.deepEqual(await ask('read https://example.org/item', preferred), [])
  assert.equal((await ask('read https://example.org/item', discover)).length, 1)
  assert.deepEqual(calls, ['https://example.org/item'])
})
test('stalled reads cannot consume the broker deadline; user cancellation prevents late writes', async () => {
  const { host, workspace, ask, writes } = fixture()
  const [first] = await ask()
  const seen: AbortSignal[] = []
  host.get = (_url, abort) => { seen.push(abort); return new Promise(() => undefined) }
  const bounded = createWebEvidence(host, 25)
  const rows = await bounded('Golden Ring drops', signal, preferred, workspace)
  assert.ok(rows.some(r => r.id === first.id && /^Cached/.test(r.attribution)))
  assert.equal(seen.length, 1)
  assert.equal(seen[0].aborted, true)
  const cancel = new AbortController()
  host.get = async url => { cancel.abort(); return { url, text: page } }
  await assert.rejects(ask(undefined, preferred, cancel.signal), { name: 'AbortError' })
  assert.equal(writes.length, 1)
  host.plan = () => new Promise(() => undefined)
  await assert.rejects(bounded('patch notes', signal, preferred, workspace), /unavailable|timed out/i)
})
test('aw discovery requires a trusted SSH alias; the fixed command takes only game terms over stdin', async () => {
  const { searchAw } = await import('../src/main/oracle/researchAw.ts')
  const calls: {args: string[]; input: string}[] = []
  const exec = async (args: string[], input: string) => {
    calls.push({ args, input })
    return JSON.stringify({ results: [{url: 'https://example.org/guide', content: 'never quote a search snippet'},
      {url: 'https://redd.it/abc'}, {url: 'http://127.0.0.1'}, {url: 4}, {url: 'https://example.org/guide'}] })
  }
  const trusted = { host: 'aw', model: 'fixture', address: '' }
  for (const config of [null, { ...trusted, host: 'other' }, { ...trusted, loopbackPort: 8002 }]) {
    await assert.rejects(searchAw(config, 'Golden Ring', signal, exec))
  }
  await assert.rejects(searchAw(trusted, 'abc; exit', signal, exec))
  await assert.rejects(searchAw(trusted, 'Golden Ring', AbortSignal.abort(), exec))
  assert.equal(calls.length, 0)
  const links = await searchAw(trusted, "Bard's Song", signal, exec)
  assert.deepEqual(links, ['https://example.org/guide'])
  assert.equal(calls.length, 1)
  const { args, input } = calls[0]
  assert.ok(args.includes('BatchMode=yes') && args.includes('StrictHostKeyChecking=yes'))
  assert.equal(args.at(-2), 'aw')
  assert.match(args.at(-1)!, /127\.0\.0\.1", 8082,/)
  assert.match(args.at(-1)!, /127\.0\.0\.1/)
  assert.doesNotMatch(args.join(' '), /Bard|Song|fixture/)
  assert.equal(JSON.parse(input), "EverQuest Legends Bard's Song")
})
test('research never follows a redirect outside the selected page or presents it as approved content', async () => {
  const { host, ask } = fixture()
  host.get = async () => ({ url: 'https://other.org/redirect', text: page })
  await assert.rejects(ask(), /unavailable/i)
  await assert.rejects(ask('https://example.org/article', discover), /unavailable/i)
})

const publicHost = (get = fetchPublicText): ResearchHost => ({
  names: async () => [],
  plan: async (q: string) => publicPlan(q, [], []),
  get,
  discover: async (q: string, signal: AbortSignal) => searchAw({ host: 'aw', address: '', model: 'fixture' }, q, signal)
})
const live = { skip: process.env.ORACLE_RESEARCH_LIVE !== '1', timeout: 120_000 }
test('live GET-only preferred research uses public sources', live, async () => {
  const rows = await createWebEvidence(publicHost())('What changed in the latest patch notes?',
    AbortSignal.timeout(35_000), preferred, { getCache: async () => [], putCache: async () => { assert.fail('No writes without good evidence') } })
  assert.ok(rows.length > 0)
  assert.ok(rows.every(row => row.kind === 'web' && row.date && Number.isFinite(Date.parse(row.date)) && row.attribution.length > 0))
  assert.ok(rows.some(row => row.url?.startsWith('https://eqlwiki.com/') && row.text.length > 24))
  assert.ok(rows.some(row => row.url?.startsWith('https://www.everquestlegends.com/patch-notes/')))
})
test('live opt-in SearXNG discovery uses trusted SSH and public GETs only', live, async () => {
  const cache = {
    getCache: async () => [],
    putCache: async (_key: string, rows: OracleSource[]) => {
      assert.ok(rows.length > 0)
      assert.ok(rows.every(row => row.url?.startsWith('https://')))
    }
  } as OracleWorkspace
  const rows = await createWebEvidence(publicHost())('Where does Golden Ring drop?', AbortSignal.timeout(35_000), discover, cache)
  assert.ok(rows.length > 0)
  assert.ok(rows.every(row => row.kind === 'web' && row.date && !/^Cached/.test(row.attribution)))
})
test('live GET-only smoke never caches failure', live, async () => {
  const calls: string[] = []
  const get = async (url: string, abort: AbortSignal) => { calls.push(url); return fetchPublicText(url, abort) }
  const ask = createWebEvidence(publicHost(get))
  const store = {
    getCache: async () => [],
    putCache: async (_key: string, rows: OracleSource[]) => {
      assert.ok(rows.every(row => row.url?.startsWith('https://eqlwiki.com/')))
      assert.ok(rows.every(row => row.attribution.startsWith('eqlwiki.com page.')))
    }
  } as OracleWorkspace
  const [row] = await ask('Where is the priest of discord?', AbortSignal.timeout(45_000), preferred, store)
  assert.equal(row.url, 'https://eqlwiki.com/Priest_of_Discord')
  assert.match(row.text, /Discord/)
  const count = calls.length
  await assert.rejects(ask('Where is the priest of discord?', AbortSignal.timeout(45_000), preferred,
    { getCache: async () => [row], putCache: async () => { assert.fail('failure overwrote last good evidence') } }), /unavailable/i)
  assert.ok(calls.length > count)
})
test('an adapter URL changing origin cannot lend its approved identity to another site', async () => {
  const { webRow } = await import('../src/main/oracle/researchRuntime.ts')
  const row = webRow({ kind: 'notes', id: 'x', title: 'Unverified', text: 'Golden Ring', attribution: 'community',
    date: null, url: 'https://eqlwiki.com/bb/' })
  assert.equal(row.kind, 'web')
  assert.match(row.date!, /^\d{4}-\d{2}-\d{2}T/, 'a source date that was already missing remains missing')
  await assert.rejects(readers({ names: async () => [], plan: async () => ({ query: '' }), discover: async () => [],
    get: async (_url, abort) => {
      await bounded(abort, 1000, () => Promise.resolve({ url: 'https://other.org', text: page }))
      return { url: '', text: '' }
    }
  }, signal, 27_000).get('https://eqlwiki.com/test', signal), /origin/i)
})

test('live actual source smoke never accepts an altered selected URL', live, async () => {
  await assert.rejects(createWebEvidence(publicHost(async (url, abort) => {
    const result = await fetchPublicText(url, abort)
    return { ...result, url: 'https://eqlwiki.com/Golden_Ring' }
  }))('read https://eqlwiki.com/api.php?action=parse&page=Golden_Ring&prop=text&format=json&formatversion=2&redirects=1',
    AbortSignal.timeout(15_000), discover, { getCache: async () => [], putCache: async () => { assert.fail('No writes without good evidence') } }), /unavailable/i)
})

test('a patch question puts the official article before wiki hits competing for limited citation space', async () => {
  const { ask, calls } = fixture()
  const rows = await ask('Did the latest patch change Golden Ring?')
  assert.match(rows[0].attribution, /official patch notes/)
  assert.match(rows[0].text, /Golden Ring changed/)
  assert.ok(rows.some(row => row.url?.startsWith('https://eqlwiki.com/')))
  assert.match(calls[0], /everquestlegends.com\/patch-notes$/)
})
