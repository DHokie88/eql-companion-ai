// Ask data C — scoped local workspace storage. SYNTHETIC DATA ONLY.
//
// What this file pins, and why each block exists:
//  1. save() returns the record id, writes ONE safe unique markdown file that is never
//     overwritten, and the note is searchable immediately.
//  2. Path-attack titles ('../../escape', absolute paths, NUL bytes, 400-char titles) can
//     never move a file outside the scoped notes directory — the slug is the only thing
//     that reaches the filesystem, and the whole scope lives under a HASH of the scope
//     string, so a traversal-shaped scope is just another hash.
//  3. Restart: close() + createWorkspace() over the same userData restores notes AND cache
//     (the on-demand migration must be idempotent).
//  4. search() returns PLAIN records with the exact card shape (seven keys, no internals),
//     full text (never excerpted), and covers cached rows too.
//  5. Scope isolation: two scopes on one userData cannot read each other; the default
//     (installation) scope is its own bucket.
//
// Run: node --import tsx --test tests/oracleWorkspace.test.mts

import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  createWorkspace, WORKSPACE_KINDS, type OracleWorkspace, type WorkspaceRecord
} from '../src/main/oracle/workspace'

function fixture(scope?: string): { dir: string; ws: OracleWorkspace } {
  const dir = mkdtempSync(join(tmpdir(), 'oracle-ws-'))
  return { dir, ws: createWorkspace(dir, scope) }
}
function dispose(...workspaces: OracleWorkspace[]): void {
  for (const ws of workspaces) ws.close()
}
function clean(dir: string): void { rmSync(dir, { recursive: true, force: true }) }
function rec(overrides: Partial<WorkspaceRecord> = {}): WorkspaceRecord {
  return {
    kind: 'web', title: 'Synthetic', text: 'synthetic row', attribution: 'synthetic test',
    date: null, url: null, id: randomUUID(), ...overrides
  }
}
function scopeRoots(dir: string): string[] {
  const root = join(dir, 'oracle', 'scopes')
  return existsSync(root) ? readdirSync(root).map(name => join(root, name)) : []
}
function onlyScope(dir: string): string {
  const roots = scopeRoots(dir)
  assert.equal(roots.length, 1, 'exactly one scope directory')
  return roots[0]
}
function notesDirectory(dir: string): string { return join(onlyScope(dir), 'notes') }
/** Every file under the fixture dir, as paths relative to it. */
function allFiles(dir: string): string[] {
  const out: string[] = []
  const walk = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name)
      if (entry.isDirectory()) walk(path)
      else out.push(path.slice(dir.length + 1))
    }
  }
  walk(dir)
  return out
}

test('save writes one safe unique markdown file, returns the record id, and is immediately searchable', async () => {
  const f = fixture()
  try {
    const id = await f.ws.save('Zebra Fusion Primer', 'How the zebra fusion reactor calibrates.')
    assert.equal(typeof id, 'string')
    assert.ok(id.length > 0, 'save returns the record id')
    const notesDir = notesDirectory(f.dir)
    const files = readdirSync(notesDir)
    assert.deepEqual(files, ['zebra-fusion-primer.md'], 'the slug is the only filesystem-facing part of a title')
    const content = readFileSync(join(notesDir, files[0]), 'utf8')
    assert.ok(content.startsWith('---\n'), 'the file is markdown with frontmatter')
    assert.ok(content.includes('kind: "notes"'), 'frontmatter scalars are JSON-encoded')
    assert.ok(content.includes('How the zebra fusion reactor calibrates.'))
    const hits = await f.ws.search('zebra fusion')
    assert.ok(hits.some(r => r.id === id), 'a saved note is searchable at once')
    assert.ok(hits.find(r => r.id === id)?.title === 'Zebra Fusion Primer')
  } finally { dispose(f.ws); clean(f.dir) }
})

test('saving the same title twice never overwrites: two files, two ids, both searchable', async () => {
  const f = fixture()
  try {
    const first = await f.ws.save('Zebra Fusion Primer', 'How the zebra fusion reactor calibrates.')
    const second = await f.ws.save('Zebra Fusion Primer', 'A second, different body of text.')
    assert.notEqual(first, second)
    const notesDir = notesDirectory(f.dir)
    assert.equal(readdirSync(notesDir).length, 2, 'the second save claims a unique name')
    assert.ok(readFileSync(join(notesDir, 'zebra-fusion-primer.md'), 'utf8').includes('calibrates'),
      'the first file is untouched')
    const hits = await f.ws.search('zebra fusion')
    assert.equal(hits.filter(r => r.title === 'Zebra Fusion Primer').length, 2, 'both notes are found')
  } finally { dispose(f.ws); clean(f.dir) }
})

test('path-attack titles stay inside the scoped notes directory', async () => {
  const f = fixture()
  try {
    const attacks = [
      '../../escape', '..\\..\\win32', '/etc/passwd', 'a/b/c', '', '   ',
      'ev\u0000il', 'x'.repeat(400), 'note.md', 'zebra'
    ]
    for (const title of attacks) await f.ws.save(title, `payload for ${title.length}`)
    assert.deepEqual(readdirSync(f.dir), ['oracle'], 'nothing was created outside <userData>/oracle')
    const roots = scopeRoots(f.dir)
    assert.equal(roots.length, 1, 'one hashed scope directory')
    const notesDir = join(roots[0], 'notes')
    const files = readdirSync(notesDir)
    assert.equal(files.length, attacks.length, 'one file per save')
    for (const name of files) {
      assert.match(name, /^[a-z0-9-]+\.md$/, `unsafe file name escaped the slug: ${name}`)
    }
    // Every file in the whole fixture lives under the one scope directory, and the only
    // non-note files are the two workspace databases.
    for (const rel of allFiles(f.dir)) {
      assert.ok(rel.startsWith(join('oracle', 'scopes')), `file outside the scope dir: ${rel}`)
      const leaf = rel.slice(rel.lastIndexOf('/') + 1)
      const allowed = leaf.endsWith('.md') || leaf.startsWith('workspace.sqlite') || leaf.startsWith('cache.sqlite')
      assert.ok(allowed, `unexpected file in the fixture: ${rel}`)
    }
    const hits = await f.ws.search('payload')
    assert.equal(hits.length, attacks.length, 'every attacked save is still a searchable note')
  } finally { dispose(f.ws); clean(f.dir) }
})

test('save rejects non-string and oversized input without writing', async () => {
  const f = fixture()
  try {
    await assert.rejects(() => f.ws.save(42 as never, 'text'))
    await assert.rejects(() => f.ws.save('ok', null as never))
    await assert.rejects(() => f.ws.save('ok', 'x'.repeat(3_000_000)))
    assert.equal(existsSync(join(f.dir, 'oracle')), false, 'a rejected save writes nothing — not even a directory')
  } finally { dispose(f.ws); clean(f.dir) }
})

test('restart restores notes and cache; migrations are idempotent over a reopened database', async () => {
  const f = fixture('character-restart')
  try {
    await f.ws.save('Persisted Note', 'zebrarestart durable token')
    await f.ws.putCache('feed', [rec({ text: 'restartcache token' })])
    f.ws.close()
    const ws2 = createWorkspace(f.dir, 'character-restart')
    assert.ok((await ws2.search('zebrarestart')).some(r => r.title === 'Persisted Note'))
    assert.equal((await ws2.getCache('feed')).length, 1, 'the cache survived the restart')
    const id = await ws2.save('After Restart', 'zebrarestart writes again')
    assert.ok(id.length > 0)
    assert.ok((await ws2.search('after restart')).some(r => r.id === id))
    ws2.close()
  } finally { dispose(f.ws); clean(f.dir) }
})

test('search returns plain card-shaped records with FULL text, covering notes and cache', async () => {
  const f = fixture()
  try {
    const long = `${'padding sentence '.repeat(300)} ZEBRAFLUX unique tail marker`
    const id = await f.ws.save('Long Note', long)
    await f.ws.putCache('webfeed', [rec({
      kind: 'web', title: 'Web Page', text: 'quantumflux web token', url: 'https://example.invalid/q'
    })])
    const hits = await f.ws.search('zebraflux unique')
    const note = hits.find(r => r.id === id)
    assert.ok(note, 'the long note is found')
    assert.equal(note?.text, long, 'records carry full text; excerpts are the consumer\'s job')
    const webHits = await f.ws.search('quantumflux web')
    assert.ok(webHits.some(r => r.kind === 'web' && r.title === 'Web Page'), 'cached rows are searchable too')
    for (const r of [...hits, ...webHits]) {
      assert.deepEqual(Object.keys(r).sort(), ['attribution', 'date', 'id', 'kind', 'text', 'title', 'url'],
        'exactly the card shape — no path or internals leak')
      assert.ok((WORKSPACE_KINDS as readonly string[]).includes(r.kind))
      assert.equal(typeof r.title, 'string')
      assert.equal(typeof r.text, 'string')
      assert.equal(typeof r.attribution, 'string')
      assert.equal(typeof r.id, 'string')
      assert.ok(r.date === null || typeof r.date === 'string')
      assert.ok(r.url === null || typeof r.url === 'string')
    }
    assert.deepEqual(await f.ws.search(''), [], 'an empty question finds nothing')
    assert.deepEqual(await f.ws.search('zzzqqqxxx nothinghere'), [])
  } finally { dispose(f.ws); clean(f.dir) }
})

test('scopes are hashed and isolated: no cross-read between scopes or the default bucket', async () => {
  const f = fixture()
  const a = createWorkspace(f.dir, 'character-a')
  const b = createWorkspace(f.dir, 'character-b')
  const d = createWorkspace(f.dir)
  try {
    await a.save('Alpha Note', 'zebraalpha unique token')
    await b.save('Beta Note', 'zebrabeta unique token')
    await d.save('Default Note', 'zebradefault token')
    assert.ok((await a.search('zebraalpha')).some(r => r.title === 'Alpha Note'))
    assert.deepEqual(await b.search('zebraalpha'), [], 'scope B cannot read scope A')
    assert.deepEqual(await d.search('zebraalpha'), [], 'the default scope cannot read a character scope')
    assert.deepEqual(await d.search('zebrabeta'), [])
    await a.putCache('sharedkey', [rec({ text: 'cachetoken alpha' })])
    assert.deepEqual(await b.getCache('sharedkey'), [], 'cache keys are scope-bound too')
    assert.equal((await a.getCache('sharedkey')).length, 1)
    const roots = scopeRoots(f.dir)
    assert.equal(roots.length, 3, 'three distinct hashed scope directories')
    assert.equal(new Set(roots).size, 3)
    // The default (undefined) scope and the empty-string scope are different buckets.
    const e = createWorkspace(f.dir, '')
    await e.save('Empty Scope', 'zebraempty token')
    assert.equal(scopeRoots(f.dir).length, 4)
    assert.deepEqual(await a.search('zebraempty'), [])
    e.close()
  } finally { dispose(f.ws, a, b, d); clean(f.dir) }
})

test('a traversal-shaped scope is just another hash: it stays inside the oracle root', async () => {
  const f = fixture('../../../../evil')
  try {
    await f.ws.save('Contained', 'zebraevil contained token')
    assert.deepEqual(readdirSync(f.dir), ['oracle'], 'nothing escaped the userData directory')
    assert.equal(scopeRoots(f.dir).length, 1)
    assert.ok((await f.ws.search('zebraevil')).some(r => r.title === 'Contained'))
    const literal = createWorkspace(f.dir, 'evil')
    assert.deepEqual(await literal.search('zebraevil'), [], 'the literal scope is a different bucket')
    literal.close()
  } finally { dispose(f.ws); clean(f.dir) }
})