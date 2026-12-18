import assert from 'node:assert/strict'
import { test } from 'node:test'
import { invoke } from '../src/main/oracle/mcpHost/index.ts'
import { verifiedJson, snapshotUrls } from '../src/main/oracle/mcpHost/snapshot.ts'

const go = (name: string, args = {}) => invoke(name, args, new AbortController().signal)
test('pinned MCP combinations work offline and do not misstate race eligibility', async () => {
  const result = await go('eql_class_combos', { include: ['PAL', 'Druid'], limit: 2 })
  const rows = result.structuredContent as { combos: { abbreviations: string[] }[]; note: string }
  assert.equal(rows.combos.length, 2)
  assert.ok(rows.combos.every(c => c.abbreviations.includes('PAL') && c.abbreviations.includes('DRU')))
  assert.match(rows.note, /not validate/)
})
test('no arbitrary MCP method, file, download, archive or network tools', async () => {
  for (const name of ['__proto__', 'constructor', 'eql_source_fetch', 'eql_video_transcript', 'eql_client_storyline', '/bin/sh']) await assert.rejects(go(name))
  await assert.rejects(go('eql_builds_class', { id: 'constructor' }))
  await assert.rejects(go('eql_builds_skills', { classId: ['bad'] }))
  await assert.rejects(invoke('eql_class_combos', {}, AbortSignal.abort()))
})
test('only pinned non-executable JSON is installable and corrupt data fails closed', () => {
  for (const [key, url] of snapshotUrls()) {
    assert.match(url, /^https:\/\/raw\.githubusercontent\.com\/ArtSabintsev\/everquest-legends-mcp\/[a-f0-9]{40}\/src\/data\/[a-z-]+\/[a-z-]+\.json$/)
    assert.throws(() => verifiedJson(key, Buffer.from('{}')))
  }
  assert.throws(() => verifiedJson('../unknown', Buffer.from('[]')))
})
