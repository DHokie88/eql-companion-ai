// Ask data C — workspace hardening: cache bounds, no-clobber, rebuild, disposability.
// SYNTHETIC DATA ONLY. Companion to tests/oracleWorkspace.test.mts (same conventions).
//
// What this file pins:
//  1. putCache/getCache round-trip; a REAL refresh replaces the entry.
//  2. NO CLOBBER: an empty refresh result or a malformed (failed) refresh never destroys
//     stored rows — stale-but-present beats empty-and-lost.
//  3. The cache is BOUNDED and disposable: entry size cap rejects oversize rows, total
//     byte and key-count caps evict oldest-first, and deleting the cache database costs
//     cache only — durable notes and their index are untouched.
//  4. rebuild() reconciles the note index from disk (external adds/deletes, malformed
//     files skipped, symlinks NEVER followed) and never touches the cache.
//  5. On-demand migration: read paths create nothing; first write stamps user_version.
//
// Run: node --import tsx --test tests/oracleWorkspaceCache.test.mts

import test from 'node:test'
import assert from 'node:assert/strict'
import {
  existsSync, linkSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import {
  createWorkspace, type OracleWorkspace, type WorkspaceRecord
} from '../src/main/oracle/workspace'
import { encodeNote } from '../src/main/oracle/workspace/markdown'

function fixture(scope?: string): { dir: string; ws: OracleWorkspace } {
  const dir = mkdtempSync(join(tmpdir(), 'oracle-wsc-'))
  return { dir, ws: createWorkspace(dir, scope) }
}
function clean(dir: string): void { rmSync(dir, { recursive: true, force: true }) }
function rec(overrides: Partial<WorkspaceRecord> = {}): WorkspaceRecord {
  return {
    kind: 'web', title: 'Synthetic', text: 'synthetic row', attribution: 'synthetic test',
    date: null, url: null, id: randomUUID(), ...overrides
  }
}
function onlyScope(dir: string): string {
  const root = join(dir, 'oracle', 'scopes')
  const roots = existsSync(root) ? readdirSync(root) : []
  assert.equal(roots.length, 1, 'exactly one scope directory')
  return join(root, roots[0])
}
function notesDirectory(dir: string): string { return join(onlyScope(dir), 'notes') }

test('putCache/getCache round-trip; a real refresh replaces the entry', async () => {
  const f = fixture()
  try {
    const rows = [rec({ title: 'one', text: 'row one' }), rec({ title: 'two', text: 'row two' })]
    await f.ws.putCache('feed', rows)
    assert.deepEqual(await f.ws.getCache('feed'), rows)
    await f.ws.putCache('feed', [rec({ title: 'fresh', text: 'row fresh' })])
    const refreshed = await f.ws.getCache('feed')
    assert.equal(refreshed.length, 1)
    assert.equal(refreshed[0]?.title, 'fresh')
    assert.deepEqual(await f.ws.getCache('never-written'), [])
  } finally { f.ws.close(); clean(f.dir) }
})

test('an empty or malformed refresh never clobbers stored rows; bad keys are refused', async () => {
  const f = fixture()
  try {
    const rows = [rec({ title: 'keep one' }), rec({ title: 'keep two' }), rec({ title: 'keep three' })]
    await f.ws.putCache('feed', rows)
    await f.ws.putCache('feed', [])
    assert.deepEqual(await f.ws.getCache('feed'), rows, 'an empty refresh keeps the stale rows')
    await assert.rejects(() => f.ws.putCache('feed', [{ ...rec(), kind: 'bogus' } as unknown as WorkspaceRecord]))
    await assert.rejects(() => f.ws.putCache('feed', [rec({ title: 42 as never })]))
    await assert.rejects(() => f.ws.putCache('feed', 'not-an-array' as never))
    assert.deepEqual(await f.ws.getCache('feed'), rows, 'a failed refresh keeps the stale rows')
    await assert.rejects(() => f.ws.putCache('', [rec()]), 'an empty key is refused')
    await assert.rejects(() => f.ws.putCache('   ', [rec()]))
    await assert.rejects(() => f.ws.putCache('k'.repeat(300), [rec()]), 'an oversized key is refused')
    assert.deepEqual(await f.ws.getCache('feed'), rows)
  } finally { f.ws.close(); clean(f.dir) }
})

test('the cache is bounded: an oversize entry is rejected and the oldest rows evict first', async () => {
  const f = fixture()
  try {
    await f.ws.putCache('good', [rec({ text: 'keepme' })])
    await assert.rejects(() => f.ws.putCache('huge', [rec({ text: 'x'.repeat(1_500_000) })]),
      'an entry over the size cap is refused')
    assert.deepEqual(await f.ws.getCache('huge'), [])
    assert.equal((await f.ws.getCache('good'))[0]?.text, 'keepme', 'the failed put clobbered nothing')
    // Key-count cap: past it, the oldest keys are gone and the newest survive.
    for (let i = 0; i < 70; i++) {
      await f.ws.putCache(`k${i}`, [rec({ id: `row-${i}`, title: `t${i}`, text: `row ${i}` })])
    }
    assert.deepEqual(await f.ws.getCache('k5'), [], 'oldest keys evicted past the count cap')
    assert.equal((await f.ws.getCache('k6')).length, 1, 'the newest 64 keys survive')
    assert.equal((await f.ws.getCache('k69')).length, 1)
  } finally { f.ws.close(); clean(f.dir) }
})

test('the byte cap evicts oldest entries; the cache file is disposable and notes survive its loss', async () => {
  const f = fixture()
  try {
    await f.ws.save('Keep Me', 'zebraalpha durable token')
    const big = 'q'.repeat(900_000)
    for (let i = 0; i < 5; i++) await f.ws.putCache(`big${i}`, [rec({ id: `b${i}`, text: big })])
    assert.deepEqual(await f.ws.getCache('big0'), [], 'the byte cap evicted the oldest entry')
    assert.equal((await f.ws.getCache('big4')).length, 1, 'the newest entry survives')
    f.ws.close()
    const scope = onlyScope(f.dir)
    for (const suffix of ['', '-wal', '-shm']) rmSync(join(scope, `cache.sqlite${suffix}`), { force: true })
    const ws2 = createWorkspace(f.dir)
    assert.deepEqual(await ws2.getCache('big4'), [], 'a deleted cache is simply empty')
    assert.ok((await ws2.search('zebraalpha')).some(r => r.title === 'Keep Me'),
      'the durable note index is untouched by losing the cache')
    ws2.close()
  } finally { clean(f.dir) }
})

test('rebuild reconciles notes from disk, skips malformed files and symlinks, and never touches the cache', async () => {
  const f = fixture()
  try {
    await f.ws.save('Note One', 'zebraalpha rebuild token')
    await f.ws.putCache('feed', [rec({ text: 'cachetoken rebuild' })])
    const notesDir = notesDirectory(f.dir)
    // External delete + external add (a valid note file written by another tool).
    for (const name of readdirSync(notesDir)) rmSync(join(notesDir, name))
    writeFileSync(join(notesDir, 'external.md'), encodeNote({
      kind: 'notes', title: 'External', text: 'zebrabeta external token', attribution: 'user',
      date: null, url: null, id: 'external-id'
    }))
    // A malformed file and a symlink pointing at a valid note OUTSIDE the notes directory.
    writeFileSync(join(notesDir, 'broken.md'), 'this is not a note at all')
    writeFileSync(join(notesDir, 'half.md'), '---\nkind: notes\n---\n\nno id or title here')
    const secretTarget = join(f.dir, 'secret-note.md')
    writeFileSync(secretTarget, encodeNote({
      kind: 'notes', title: 'Secret', text: 'zebrasecret must not be indexed', attribution: 'user',
      date: null, url: null, id: 'secret-id'
    }))
    // Windows restricts file symlinks without Developer Mode. Check hard links on both systems.
    linkSync(secretTarget, join(notesDir, 'hardlink.md'))
    if (process.platform !== 'win32') symlinkSync(secretTarget, join(notesDir, 'linked.md'))
    else symlinkSync(f.dir, join(notesDir, 'linked.md'), 'junction')
    await f.ws.rebuild()
    assert.deepEqual(await f.ws.search('zebraalpha'), [], 'the externally deleted note is gone from the index')
    assert.ok((await f.ws.search('zebrabeta')).some(r => r.id === 'external-id'), 'the external note is indexed')
    assert.deepEqual(await f.ws.search('zebrasecret'), [], 'a symlinked file is NEVER followed')
    assert.equal((await f.ws.getCache('feed')).length, 1, 'rebuild leaves the cache untouched')
    // Rebuild again over an unchanged directory is stable.
    await f.ws.rebuild()
    assert.ok((await f.ws.search('zebrabeta')).some(r => r.id === 'external-id'))
  } finally { f.ws.close(); clean(f.dir) }
})

test('read paths create nothing; the first write stamps the schema on demand', async () => {
  const f = fixture()
  try {
    assert.deepEqual(await f.ws.getCache('nothing'), [])
    assert.deepEqual(await f.ws.search('anything'), [])
    assert.equal(existsSync(join(f.dir, 'oracle')), false, 'pure read paths create nothing on disk')
    f.ws.close()
    // A closed workspace reopens on demand — the same object survives close().
    const id = await f.ws.save('Stamped', 'zebrastamp token')
    assert.ok(id.length > 0)
    f.ws.close()
    assert.equal(existsSync(join(onlyScope(f.dir), 'cache.sqlite')), false,
      'a notes-only install never creates the disposable cache')
    const db = new DatabaseSync(join(onlyScope(f.dir), 'workspace.sqlite'))
    const row = db.prepare('PRAGMA user_version').get() as { user_version?: number } | undefined
    db.close()
    assert.equal(Number(row?.user_version ?? 0), 1, 'the on-demand migration stamped version 1')
    const notesDir = notesDirectory(f.dir)
    assert.equal(readdirSync(notesDir).length, 1)
    assert.ok(readFileSync(join(notesDir, readdirSync(notesDir)[0]), 'utf8').includes('zebrastamp token'))
  } finally { clean(f.dir) }
})