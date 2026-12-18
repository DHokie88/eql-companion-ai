import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gatherEvidence } from '../src/main/oracle/evidenceBroker.ts'
import { oracleReaders } from '../src/main/oracle/dataReaders.ts'
import type { OracleSource } from '../src/shared/oracle.ts'

const row = (id: string, kind: OracleSource['kind']): OracleSource => ({
  id, kind, title: id, text: id, date: null, url: null, attribution: 'test'
})
const request = { question: 'What spells am I missing?', signal: new AbortController().signal }
test('the combined broker runs each source once, partitions file facts and preserves scopes', async () => {
  let walks = 0
  let network = 0
  const readers = oracleReaders({
    personal: async () => [row('profile', 'character')], gear: async () => [row('gear', 'character')],
    files: async () => { walks++; return [row('dump', 'character'), row('map', 'client')] },
    spells: async () => [row('spell', 'client')], mcp: async () => [row('aa', 'client')],
    archive: async () => [row('kills', 'history')], notes: async () => [row('saved', 'notes')],
    web: async () => { network++; return [row('wiki', 'web')] }, saved: async () => [row('item', 'items')]
  })
  const all = await gatherEvidence({ ...request, scope: 'all' }, readers)
  assert.deepEqual(all.citations.map(c => c.id).sort(), ['aa', 'dump', 'gear', 'item', 'kills', 'map', 'profile', 'saved', 'spell', 'wiki'])
  assert.equal(walks, 1)
  const local = await gatherEvidence({ ...request, scope: 'character' }, readers)
  assert.deepEqual(local.citations.map(c => c.id).sort(), ['dump', 'gear', 'profile'])
  assert.equal(network, 1)
})
