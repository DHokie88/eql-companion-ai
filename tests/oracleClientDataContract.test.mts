import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clientEvidence, createClientEvidence, type ClientEvidenceQuery, type ClientEvidenceRecord } from '../src/main/oracle/clientData/index'
import { SpellLibraryQueries } from '../src/main/spellLibrary/queries'
import { spellRow, storageFixture, syntheticCatalog } from './spellLibrarySynthetic.mts'

const KINDS = new Set(['character', 'client', 'history', 'web', 'notes'])

function engine(rows: string[][]) {
  const fixture = storageFixture()
  const source = fixture.storage.publish({ root: fixture.root, reason: 'startup', parserVersion: '1', ...syntheticCatalog(rows) })
  const queries = new SpellLibraryQueries(fixture.storage)
  const calls: { method: string }[] = []
  const seam: ClientEvidenceQuery = async <T,>(method: string, query: object): Promise<T> => {
    calls.push({ method })
    return queries.handle(method, { installId: source.dataset.installId, query }) as T
  }
  return { ...fixture, dataset: source.dataset, calls, seam,
    evidence: createClientEvidence(seam),
    close: () => fixture.close() }
}
const signal = (): AbortSignal => new AbortController().signal
const fixtureRows = (): string[][] => [spellRow(1, 'Fireball'), spellRow(2, 'Bolt One', 10, 250), spellRow(3, 'Alpha Bolt', 10, 100)]

function assertShape(record: ClientEvidenceRecord): void {
  assert.deepEqual(Object.keys(record).sort(), ['attribution', 'date', 'id', 'kind', 'text', 'title', 'url'])
  assert.ok(KINDS.has(record.kind))
  assert.ok(record.title.length > 0)
  assert.ok(record.text.length > 0)
  assert.ok(record.attribution.length > 0)
  assert.equal(record.url, null)
  assert.ok(record.date === null || !Number.isNaN(Date.parse(record.date)), 'date is ISO or null, never fabricated')
  for (const value of [record.title, record.text, record.attribution]) {
    assert.doesNotMatch(value, /[\u2014\u2013]/, 'no em or en dashes in copy')
  }
}

test('every record is a plain shaped record with stable unique ids and honest dates', async () => {
  const f = engine(fixtureRows())
  try {
    for (const question of ['best damage spells', 'What does Fireball do?', 'compare Fireball and Bolt One', 'list damage spells']) {
      const records = await f.evidence(question, signal())
      assert.ok(records.length > 0, question)
      for (const record of records) assertShape(record)
      const byKind = new Map<string, Set<string>>()
      for (const record of records) {
        const seen = byKind.get(record.kind) ?? new Set<string>()
        assert.ok(!seen.has(record.id), `duplicate id within kind ${record.kind}`)
        seen.add(record.id)
        byKind.set(record.kind, seen)
      }
    }
  } finally { f.close() }
})

test('the same question produces byte-identical records, ids included', async () => {
  const f = engine(fixtureRows())
  try {
    const first = await f.evidence('best damage spells', signal())
    const second = await f.evidence('best damage spells', signal())
    assert.deepEqual(second, first)
  } finally { f.close() }
})

test('the production entry answers irrelevant questions without loading the app', async () => {
  assert.deepEqual(await clientEvidence('hello there friend', signal()), [])
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(clientEvidence('best damage spells', controller.signal),
    (error: unknown) => error instanceof DOMException && error.name === 'AbortError')
})