import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createClientEvidence, type ClientEvidenceQuery } from '../src/main/oracle/clientData/index'
import { SpellLibraryQueries } from '../src/main/spellLibrary/queries'
import { spellRow, storageFixture, syntheticCatalog } from './spellLibrarySynthetic.mts'

interface Captured { method: string; query: Record<string, unknown> }

/** The REAL in-process query engine (SpellLibraryQueries) behind the injected seam. No Electron. */
function engine(rows: string[][]) {
  const fixture = storageFixture()
  const source = fixture.storage.publish({ root: fixture.root, reason: 'startup', parserVersion: '1', ...syntheticCatalog(rows) })
  const queries = new SpellLibraryQueries(fixture.storage)
  const calls: Captured[] = []
  const seam: ClientEvidenceQuery = async <T,>(method: string, query: object): Promise<T> => {
    calls.push({ method, query: query as Record<string, unknown> })
    return queries.handle(method, { installId: source.dataset.installId, query }) as T
  }
  return { ...fixture, dataset: source.dataset, calls, seam,
    evidence: createClientEvidence(seam),
    close: () => fixture.close() }
}
const signal = (): AbortSignal => new AbortController().signal

test('a detail question resolves the name, then asks the real detail query', async () => {
  const f = engine([spellRow(1, 'Fireball')])
  try {
    const records = await f.evidence('What does Fireball do?', signal())
    assert.deepEqual(f.calls.map((call) => call.method), ['search', 'detail'])
    const detail = f.calls[1].query
    assert.equal(detail.id, 1)
    assert.equal(detail.includeEffects, true)
    assert.equal(detail.snapshotId, f.dataset.snapshotId)
    assert.equal(records.length, 1)
    assert.equal(records[0].kind, 'client')
    assert.equal(records[0].id, 'client:detail:1')
    assert.equal(records[0].title, 'Fireball')
    assert.match(records[0].text, /Synthetic description/)
    assert.match(records[0].text, /Total damage: 100/)
    assert.equal(records[0].date, f.dataset.firstObserved)
  } finally { f.close() }
})

test('ambiguous same-name spells each become their own uniquely identified record', async () => {
  const f = engine([spellRow(1, 'Fireball'), spellRow(2, 'Fireball', 20, 250)])
  try {
    const records = await f.evidence('What does Fireball do?', signal())
    const client = records.filter((record) => record.kind === 'client')
    assert.deepEqual(client.map((record) => record.id), ['client:detail:1', 'client:detail:2'])
    assert.ok(records.some((record) => record.kind === 'notes'), 'ambiguity is stated, not hidden')
    assert.equal(new Set(records.map((record) => record.id)).size, records.length)
  } finally { f.close() }
})

test('a missing rank is not a missing spell', async () => {
  const f = engine([spellRow(1, 'Fireball I')])
  try {
    const records = await f.evidence('What does Fireball II do?', signal())
    assert.match(records[0].text, /Fireball.*rank II/i)
    assert.doesNotMatch(records[0].text, /no spell named/i)
  } finally { f.close() }
})

test('a rank suffix selects the matching rank row only', async () => {
  const f = engine([spellRow(1, 'Fireball I'), spellRow(2, 'Fireball II')])
  try {
    const records = await f.evidence('What does Fireball II do?', signal())
    assert.deepEqual(records.filter((record) => record.kind === 'client').map((record) => record.id), ['client:detail:2'])
    assert.equal(records.find((record) => record.kind === 'client')?.title, 'Fireball II')
  } finally { f.close() }
})

test('an unknown spell name produces an honest note, never invented facts', async () => {
  const f = engine([spellRow(1, 'Fireball')])
  try {
    const records = await f.evidence('What does Flamefall do?', signal())
    assert.deepEqual(f.calls.map((call) => call.method), ['search'])
    assert.equal(records.length, 1)
    assert.equal(records[0].kind, 'notes')
    assert.match(records[0].text, /Flamefall/)
    assert.equal(records[0].date, f.dataset.firstObserved)
  } finally { f.close() }
})

test('a compare question resolves both names and asks the real compare query', async () => {
  const f = engine([spellRow(1, 'Fireball'), spellRow(2, 'Bolt One', 10, 250)])
  try {
    const records = await f.evidence('compare Fireball and Bolt One', signal())
    assert.deepEqual(f.calls.map((call) => call.method), ['search', 'search', 'compare'])
    const compare = f.calls[2].query
    assert.deepEqual(compare.ids, [1, 2])
    assert.equal(compare.metric, 'auto')
    assert.equal(compare.snapshotId, f.dataset.snapshotId)
    assert.equal(records.length, 1)
    assert.equal(records[0].kind, 'client')
    assert.equal(records[0].id, 'client:compare:1-2')
    assert.match(records[0].title, /Fireball/)
    assert.match(records[0].title, /Bolt One/)
    assert.match(records[0].text, /Total damage: 100/)
    assert.match(records[0].text, /Total damage: 250/)
  } finally { f.close() }
})

test('a listing question routes to search with the parsed filters', async () => {
  const f = engine([spellRow(1, 'Alpha Bolt', 10, 100), spellRow(90, 'Free Bolt', 0, 1000)])
  try {
    const records = await f.evidence('list wizard damage spells', signal())
    assert.deepEqual(f.calls.map((call) => call.method), ['search'])
    const search = f.calls[0].query
    assert.deepEqual(search.classes, ['WIZ'])
    assert.equal(search.type, 'dd')
    assert.equal(search.text, undefined)
    assert.equal(records.length, 2)
    assert.ok(records.every((record) => record.kind === 'client'))
    assert.deepEqual(records.map((record) => record.id), ['client:search:1', 'client:search:90'])
  } finally { f.close() }
})

test('a search listing is capped honestly with a truncation note', async () => {
  const rows = Array.from({ length: 60 }, (_, index) => spellRow(index + 1, `Bolt ${index + 1}`, 10, 10 + index))
  const f = engine(rows)
  try {
    const records = await f.evidence('list damage spells', signal())
    const client = records.filter((record) => record.kind === 'client')
    const note = records.find((record) => record.kind === 'notes')
    assert.equal(client.length, 50)
    assert.ok(note, 'truncation is stated')
    assert.match(note.text, /50/)
    assert.match(note.text, /60/)
  } finally { f.close() }
})