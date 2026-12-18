import { test } from 'node:test'
import assert from 'node:assert/strict'
import { savedReport, workspaceScope } from '../src/main/oracle/dataReport.ts'

const citation = { kind: 'character' as const, text: 'Pet: 25 damage', number: 1, title: 'Pet', date: '2026-01-02', id: 'pet', attribution: 'Logs', url: null }
const message = { id: 'answer', binding: 'profile1', role: 'assistant' as const, createdAt: 123, citations: [citation], text: 'Test [1]' }
const request = { kind: 'report' as const, thread: 'chat', index: 0, message: 'answer' }

test('only a current answer can become a report and includes its evidence', () => {
  const saved = savedReport(request, [message], 'profile1')
  assert.match(saved.text, /Test \[1\]/)
  assert.match(saved.text, /Pet: 25 damage/)
  assert.match(saved.text, /2026-01-02/)
  for (const invalid of [[], [{ ...message, id: 'replaced' }], [{ ...message, binding: undefined }], [{ ...message, role: 'user' as const }]]) {
    assert.throws(() => savedReport(request, invalid, 'profile1'))
  }
  assert.throws(() => savedReport(request, [message], 'profile2'))
})
test('workspace partition follows installation, player and server, not active scope, model or loadout', () => {
  const active = { name: 'Player', server: 'Server', logPath: '/test/logs/a' }
  const value = workspaceScope('/test', active)
  assert.notEqual(workspaceScope('/other', active), value)
  assert.notEqual(workspaceScope('/test', { ...active, server: 'Another' }), value)
  assert.notEqual(workspaceScope('/test', null), value)
  assert.doesNotMatch(value, /player|test|server/i)
})
