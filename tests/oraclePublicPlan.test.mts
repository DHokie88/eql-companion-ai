import { test } from 'node:test'
import assert from 'node:assert/strict'
import { publicPlan, suppliedPage } from '../src/main/oracle/publicPlan.ts'
import type { OracleSource } from '../src/shared/oracle.ts'

const fixture = (title: string, kind: OracleSource['kind'] = 'items'): OracleSource => ({
  kind, id: title, title, date: null, text: 'Never publish source bodies', attribution: 'local', url: null
})
const items = [fixture('Ring'), fixture('Golden_Ring'), fixture('Private', 'discord'), fixture('Crimson'), fixture('Gate', 'spells')]
const names = ['Crimson', 'Server']
test('publishes only exact static catalog entities or curated concepts, never raw text, character names or chat', () => {
  const plan = publicPlan('Where does Golden Ring drop for Crimson on Server? Private 9912', items, names)
  assert.equal(plan.entity, 'Golden Ring')
  assert.equal(plan.query, 'Golden Ring drops')
  assert.deepEqual(publicPlan('Crimson private 9912', items, names), { query: '' })
  assert.deepEqual(publicPlan('investigate my last combat', items, names), { query: '' })
  assert.equal(publicPlan('Is the latest patch live?', [], names).query, 'patch notes')
  assert.equal(publicPlan('Are pet focus effects working?', [], names).query, 'pet focus')
})
test('no public discovery for a local path, other games, secrets, URLs, or a raw log/chat paste', () => {
  for (const q of ['EQ2 Golden Ring', 'P99 Golden Ring', 'C:\\users\\secret\\Golden Ring', '/home/name/Golden Ring',
    'token=abc Golden Ring', 'Golden Ring\nprivate', 'Bob tells you, Golden Ring', 'https://example.org/Golden_Ring']) {
    assert.equal(publicPlan(q, items, names).query, '', q)
  }
})
test('explicit public link only; private identifiers, query credentials and pasted chat stay local', () => {
  assert.equal(suppliedPage('Read https://example.org/a/b.', names), 'https://example.org/a/b')
  for (const q of ['https://me:password@example.org', 'https://example.org/Crim%73on', 'https://example.org/?key=foo',
    'https://example.org/?token=123', 'https://example.org/a#token', 'Alice tells you, https://example.org', 'http://example.org/?redirect=http://localhost',
    'https://example.org/%252fsecret', 'read https://example.org and https://example.net']) assert.equal(suppliedPage(q, names), null, q)
})
