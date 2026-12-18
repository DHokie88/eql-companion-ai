import test from 'node:test'
import assert from 'node:assert/strict'
import { gatherEvidence, historyFor, mergeEvidence } from '../src/main/oracle/evidenceBroker.ts'
import type { OracleSource } from '../src/shared/oracle.ts'

const row = (kind: OracleSource['kind'], id: string = kind): OracleSource => ({
  kind, id, title: id, text: 'evidence', attribution: 'fixture', date: null, url: null
})
const question = { question: 'Where can I farm an upgrade for my equipment?', scope: 'all' as const, signal: new AbortController().signal }

test('new scopes are real IPC choices and restrict retrieval before any read', async () => {
  const { oracleQuestion } = await import('../src/shared/oracle.ts')
  for (const scope of ['character', 'history', 'client', 'web', 'notes'] as const) {
    const calls: string[] = []
    assert.equal(oracleQuestion({ id: 'test', question: 'data', scope }).scope, scope)
    const fetch = (kind: OracleSource['kind']) => async () => { calls.push(kind); return [row(kind)] }
    const result = await gatherEvidence({ ...question, scope }, {
      character: fetch('character'), client: fetch('client'), web: fetch('web'), notes: fetch('notes'), history: fetch('history'), saved: fetch('items')
    })
    assert.deepEqual(calls, [scope])
    assert.deepEqual(result.citations.map(c => c.kind), [scope])
  }
})

test('an ordinary catalog scope cannot leak private sources or initiate a web query', async () => {
  const calls: string[] = []
  const result = await gatherEvidence({ ...question, scope: 'items' }, {
    web: async () => { calls.push('web'); return [] }, character: async () => { calls.push('toon'); return [] },
    saved: async req => { calls.push(req.scope); return [row('items'), row('discord')] }
  })
  assert.deepEqual(calls, ['items'])
  assert.deepEqual(result.citations.map(c => c.kind), ['items'])
})

test('an unavailable lane cannot bury valid evidence or leak error details', async () => {
  const result = await gatherEvidence(question, { saved: async () => [row('items')], character: async () => [row('character')],
    web: async () => { throw new Error('PRIVATE') } })
  assert.deepEqual(result.citations.map(c => c.kind), ['character', 'items'])
  assert.match(result.notice ?? '', /web/i)
  assert.doesNotMatch(result.notice ?? '', /PRIVATE/)
})

test('multi-source retrieval bounds output, skips empty rows and preserves minority sources and sequential IDs', () => {
  const large = Array.from({ length: 50 }, (_, i) => ({ ...row('character', String(i)), text: 'x'.repeat(12000) }))
  const result = mergeEvidence([large, [row('client'), row('client')], [{ ...row('notes'), text: ' ' }, row('web')]])
  assert.deepEqual(result.slice(0, 3).map(c => c.kind), ['character', 'client', 'web'])
  assert.equal(new Set(result.map(c => c.id)).size, result.length)
  assert.ok(result.length <= 12 && result.every((c, i) => c.number === i + 1 && c.text.length <= 2400))
})

test('cancel ends even a stalled source read', async () => {
  const ctrl = new AbortController()
  const pending = gatherEvidence({ ...question, signal: ctrl.signal }, { saved: async () => new Promise(() => { /* intentionally stalled */ }) })
  ctrl.abort()
  await assert.rejects(pending, /abort|cancel/i)
})

test('chat context is a contiguous suffix scoped to the same installation, player and source choice', () => {
  const make = (binding?: string) => ({ role: 'user' as const, id: '1', createdAt: 0, text: 'question', citations: [], binding })
  const own = make('a')
  assert.deepEqual(historyFor([make(), own, make('b'), own], 'a'), [own])
  assert.deepEqual(historyFor([make('b'), make()], 'a'), [])
})
