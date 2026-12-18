import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gatherEvidence } from '../src/main/oracle/evidenceBroker.ts'
import { oracleReaders } from '../src/main/oracle/dataReaders.ts'
import type { OracleSource } from '../src/shared/oracle.ts'

const row = (id: string, kind: OracleSource['kind']): OracleSource => ({
  id, kind, title: id, text: id, date: null, url: null, attribution: 'test'
})
test('an unbound personal question never spends a citation on another character or a combat segment', async () => {
  const { personalEvidence } = await import('../src/main/oracle/personal/index.ts')
  const { MOCK_LOADOUT_BOOK } = await import('./oraclePersonalFixtures.mts')
  const readers = oracleReaders({
    personal: req => personalEvidence(req.question, req.signal, {
      getActiveCharacter: () => null,
      buildCharacterSheet: async () => null,
      matchingLoadout: () => MOCK_LOADOUT_BOOK,
      getComboCorrections: () => [],
      serveCombat: async () => { throw new Error('Combat unavailable without a character') },
      serveModule: async () => null,
      serveModuleOnly: async () => null,
      loadInventoryDump: () => { throw new Error('Inventory unavailable without a character') },
    } as never),
    gear: async () => [row('unbound-inventory', 'character')],
    files: async () => [row('unbound-dump', 'character')],
    archive: async () => [row('unbound-fight', 'history')]
  })
  const result = await gatherEvidence({ ...request, question: 'What was I wearing?', scope: 'character' }, readers)
  assert.ok(result.citations.length > 0)
  assert.ok(!result.citations.some(c => c.id === 'unbound-inventory' || c.id === 'unbound-dump' || c.id === 'unbound-fight'))
  assert.ok(result.citations.some(c => /no active character/i.test(c.text)))
  const character = await gatherEvidence({ ...request, question: 'Who am I?', scope: 'character' }, readers)
  assert.ok(character.citations.every(c => /no active character/i.test(c.text)))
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

test('personal reader failure cannot expose unverified character data', async () => {
  const readers = oracleReaders({
    personal: async () => { throw new Error('subject validation failed') },
    gear: async () => [row('unverified-gear', 'character')],
    files: async () => [row('unverified-file', 'character')]
  })
  const result = await gatherEvidence({ ...request, scope: 'character' }, readers)
  assert.ok(result.citations.some(c => /could not be read/i.test(c.text)))
  assert.ok(result.citations.every(c => !c.id.startsWith('unverified-')))
})
