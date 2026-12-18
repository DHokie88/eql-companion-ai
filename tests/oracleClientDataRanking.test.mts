import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createClientEvidence, type ClientEvidenceQuery } from '../src/main/oracle/clientData/index'
import { SpellLibraryQueries } from '../src/main/spellLibrary/queries'
import { spellRow, storageFixture, syntheticCatalog } from './spellLibrarySynthetic.mts'

interface Captured { method: string; query: Record<string, unknown> }
type OnCall = (method: string, query: Record<string, unknown>) => void

/** The REAL in-process query engine (SpellLibraryQueries) behind the injected seam. No Electron. */
function engine(rows: string[][], hooks: OnCall[] = []) {
  const fixture = storageFixture()
  const source = fixture.storage.publish({ root: fixture.root, reason: 'startup', parserVersion: '1', ...syntheticCatalog(rows) })
  const queries = new SpellLibraryQueries(fixture.storage)
  const calls: Captured[] = []
  const seam: ClientEvidenceQuery = async <T,>(method: string, query: object): Promise<T> => {
    const captured = query as Record<string, unknown>
    calls.push({ method, query: captured })
    for (const hook of hooks) hook(method, captured)
    return queries.handle(method, { installId: source.dataset.installId, query }) as T
  }
  return { ...fixture, dataset: source.dataset, calls, seam,
    evidence: createClientEvidence(seam),
    close: () => fixture.close() }
}
const signal = (): AbortSignal => new AbortController().signal
const ids = (records: { id: string }[]): string[] => records.map((record) => record.id)

function bolts(count: number): string[][] {
  return Array.from({ length: count }, (_, index) => spellRow(index + 1, `Bolt ${index + 1}`, 10, 10 + index))
}

test('a damage ranking covers the full eligible set with honest units and source dates', async () => {
  const rows = [spellRow(1, 'Alpha Bolt', 10, 100), spellRow(2, 'Beta Bolt', 20, 300),
    spellRow(3, 'Gamma Bolt', 10, 200), spellRow(90, 'Free Bolt', 0, 1000)]
  const f = engine(rows)
  try {
    const records = await f.evidence('best damage spells', signal())
    assert.deepEqual(ids(records), ['client:rankings:2', 'client:rankings:3', 'client:rankings:1', 'client:rankings:90'])
    const beta = records[0]
    assert.equal(beta.kind, 'client')
    assert.match(beta.text, /Total damage: 300/)
    assert.match(beta.text, /Per mana: 15\.00/)
    assert.doesNotMatch(beta.text, /dps|hps/, 'a total is never a per-second rate')
    assert.match(records[3].text, /zero mana/i, 'the free group is labeled, not hidden')
    assert.equal(records[3].text.includes('Total damage: 1000'), true)
    for (const record of records) {
      assert.equal(record.date, f.dataset.firstObserved)
      assert.ok(record.attribution.length > 0)
      assert.equal(record.url, null)
    }
  } finally { f.close() }
})

test('an efficiency question sorts the full eligible set by per-mana value', async () => {
  const rows = [spellRow(1, 'Alpha Bolt', 10, 100), spellRow(2, 'Beta Bolt', 20, 300),
    spellRow(3, 'Gamma Bolt', 10, 200), spellRow(90, 'Free Bolt', 0, 1000)]
  const f = engine(rows)
  try {
    const records = await f.evidence('most efficient damage per mana', signal())
    assert.deepEqual(ids(records), ['client:rankings:3', 'client:rankings:2', 'client:rankings:1', 'client:rankings:90'])
    const zeroCall = f.calls.find((call) => call.query.group === 'zero-mana')
    assert.ok(zeroCall, 'the zero-mana group is queried as its own group')
  } finally { f.close() }
})

test('pagination walks every page and pins the snapshot across pages and groups', async () => {
  const rows = bolts(250)
  const hooks: OnCall[] = []
  const f = engine(rows, hooks)
  let republished = false
  hooks.push((method, query) => {
    if (method === 'rankings' && Number(query.page ?? 1) > 1 && !republished) {
      republished = true
      const altered = rows.map((row) => { const copy = [...row]; copy[172] = '1|0|-99999|0|100|0'; return copy })
      f.storage.publish({ root: f.root, reason: 'manual', parserVersion: '1', ...syntheticCatalog(altered, 'Republished mid-run') })
    }
  })
  try {
    const records = await f.evidence('best damage spells', signal())
    assert.equal(records.length, 250, 'every eligible row is ranked, never a top excerpt')
    assert.ok(f.calls.filter((call) => call.query.group === 'ranked').length >= 2, 'more than one page was fetched')
    const pinned = f.calls.filter((call) => call.query.snapshotId !== undefined)
    assert.ok(pinned.length >= 1)
    for (const call of pinned) assert.equal(call.query.snapshotId, f.dataset.snapshotId)
    for (const record of records) assert.doesNotMatch(record.text, /99999/, 'a pinned page reads the pinned snapshot')
    assert.ok(records.some((record) => record.text.includes('Total damage: 10')))
  } finally { f.close() }
})

test('class and level filters reach both ranking groups', async () => {
  const late = spellRow(2, 'Late Bolt', 10, 50)
  late[47] = '255'
  const f = engine([spellRow(1, 'Alpha Bolt', 10, 100), late, spellRow(90, 'Free Bolt', 0, 1000)])
  try {
    const records = await f.evidence('best wizard damage spells at level 60', signal())
    assert.deepEqual(ids(records), ['client:rankings:1', 'client:rankings:90'])
    const rankings = f.calls.filter((call) => call.method === 'rankings')
    for (const call of rankings) {
      assert.deepEqual(call.query.classes, ['WIZ'])
      assert.equal(call.query.level, 60)
    }
    const zero = rankings.find((call) => call.query.group === 'zero-mana')
    assert.ok(zero, 'the zero-mana group is fetched')
    assert.equal(zero.query.snapshotId, f.dataset.snapshotId, 'the zero-mana group pins the same snapshot')
  } finally { f.close() }
})

test('healing, hot, dot and aoe questions select their own ranking categories', async () => {
  const dot = spellRow(2, 'Burn'); dot[11] = '7'; dot[12] = '3'
  const area = spellRow(3, 'Area'); area[30] = '8'; area[143] = '4'
  const heal = spellRow(4, 'Mend'); heal[28] = '1'; heal[172] = '1|79|150|0|100|0'
  const hot = spellRow(5, 'Reger'); hot[28] = '1'; hot[11] = '7'; hot[12] = '3'; hot[172] = '1|0|100|0|100|0'
  const f = engine([spellRow(1, 'Bolt'), dot, area, heal, hot])
  try {
    const healRecords = await f.evidence('best healing spells', signal())
    assert.deepEqual(ids(healRecords), ['client:rankings:4'])
    assert.match(healRecords[0].text, /Total healing: 150/)

    const hotRecords = await f.evidence('best healing over time spells', signal())
    assert.deepEqual(ids(hotRecords), ['client:rankings:5'])

    const dotRecords = await f.evidence('best dot damage spells', signal())
    assert.deepEqual(ids(dotRecords), ['client:rankings:2'])

    const aoeRecords = await f.evidence('best aoe damage spells', signal())
    assert.deepEqual(ids(aoeRecords), ['client:rankings:3'])

    const categories = f.calls.filter((call) => call.method === 'rankings').map((call) => call.query.categoryTab)
    assert.deepEqual(categories, ['heal', 'hot', 'dot', 'aoe'])
  } finally { f.close() }
})