// oracleArchiveStore.test.mts — the persistent cursor + fact index (Ask-data F).
//
// Every test runs against a TEMP directory database — no live game logs, no player data,
// nothing under userData. Synthetic fixture lines only (verbatim from committed sanitized
// fixtures where a line shape matters).

import assert from 'node:assert/strict'
import {
  existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, sep } from 'node:path'
import { test } from 'node:test'
import {
  ArchiveStore, archiveInstallId, cursorKey
} from '../src/main/oracle/archive/store'
import type { ArchiveFact, SourceCursor } from '../src/main/oracle/archive/types'

function tempDb(): { path: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'oracle-archive-test-'))
  return { path: join(dir, 'oracle', 'archive-index.sqlite'), cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

for (const subdir of ['profile', 'profile/nested']) {
  test(`never creates an archive through a junction in ${subdir}`, t => {
    const db = tempDb()
    t.after(db.cleanup)
    const root = dirname(dirname(db.path))
    const outside = join(root, 'outside')
    mkdirSync(outside)
    symlinkSync(outside, join(root, 'profile'), 'junction')
    const path = join(root, subdir, 'oracle', 'archive-index.sqlite')
    assert.throws(() => new ArchiveStore(path).close(), /Unsafe Oracle archive/)
    assert.deepEqual(readdirSync(outside), [])
  })
}

test('rejects parent traversal instead of opening a database outside oracle', t => {
  const db = tempDb()
  t.after(db.cleanup)
  const folder = dirname(db.path)
  mkdirSync(folder)
  const path = [folder, '..', 'archive-index.sqlite'].join(sep)
  assert.throws(() => new ArchiveStore(path).close(), /Unsafe Oracle archive/)
  assert.deepEqual(readdirSync(dirname(folder)), ['oracle'])
})

// SQLite can touch any of these while opening or recovering a database, even
// before the first archive write. A rejected sidecar must leave no new DB.
for (const suffix of ['', '-wal', '-shm', '-journal']) {
  for (const link of process.platform === 'win32' ? [linkSync] : [linkSync, symlinkSync]) {
    test(`rejects ${link.name} on archive-index.sqlite${suffix} before opening SQLite`, t => {
      const db = tempDb()
      t.after(db.cleanup)
      const folder = dirname(db.path)
      const outside = join(dirname(folder), 'outside')
      mkdirSync(folder)
      writeFileSync(outside, '')
      link(outside, db.path + suffix)
      assert.throws(() => new ArchiveStore(db.path).close(), /Unsafe Oracle archive/)
      assert.equal(readFileSync(outside).length, 0)
      assert.deepEqual(readdirSync(folder), [`archive-index.sqlite${suffix}`])
    })
  }
}

test('rejects a non-file sidecar without creating the archive database', t => {
  const db = tempDb()
  t.after(db.cleanup)
  mkdirSync(`${db.path}-wal`, { recursive: true })
  assert.throws(() => new ArchiveStore(db.path).close(), /Unsafe Oracle archive/)
  assert.equal(existsSync(db.path), false)
})

function fact(kind: ArchiveFact['kind'], ts: number, name: string, extra?: Partial<ArchiveFact>): ArchiveFact {
  return { kind, ts, name, ...extra }
}

const cursor = (installId: string, charId: string, sourceKey: string, over?: Partial<SourceCursor>): SourceCursor => ({
  key: cursorKey(installId, charId, sourceKey), installId, charId, sourceKey,
  pathHash: 'ph', headHash: 'hh', size: 100, offset: 50, lineNo: 3, factCount: 2, updatedAt: 7,
  ...over
})

test('cursors round-trip exactly through close and reopen (the restart law)', () => {
  const db = tempDb()
  try {
    const first = new ArchiveStore(db.path)
    const c = cursor('inst-1', 'prim_freeport', 'live', { offset: 4096, lineNo: 57, factCount: 12 })
    first.saveCursor(c, 1000)
    first.close()
    const second = new ArchiveStore(db.path)
    const back = second.getCursor(c.key)
    second.close()
    assert.notEqual(back, null)
    // saveCursor stamps `now` as updatedAt — the round trip must return exactly that.
    assert.deepEqual(back, { ...c, factCount: 12, updatedAt: 1000 })
  } finally {
    db.cleanup()
  }
})

test('a cursor save updates in place — one row per source key', () => {
  const db = tempDb()
  try {
    const store = new ArchiveStore(db.path)
    const key = cursorKey('inst-1', 'prim_freeport', 'live')
    store.saveCursor(cursor('inst-1', 'prim_freeport', 'live', { offset: 10 }), 1000)
    store.saveCursor(cursor('inst-1', 'prim_freeport', 'live', { offset: 20, lineNo: 9 }), 2000)
    const back = store.getCursor(key)
    assert.equal(back!.offset, 20)
    assert.equal(back!.lineNo, 9)
    store.close()
  } finally {
    db.cleanup()
  }
})

test('facts are keyed by physical line: re-filing the same line is an ignore, never a duplicate', () => {
  const db = tempDb()
  try {
    const store = new ArchiveStore(db.path)
    const ts = new Date(2026, 8, 10, 23, 3, 32).getTime()
    const rows = [{ lineNo: 4, fact: fact('kill', ts, 'a cracked skeleton', { zone: 'Befallen' }) }]
    assert.equal(store.insertFacts('inst-1', 'prim_freeport', 'live', rows), 1)
    // A resumed scan re-files the same physical line: identity says ignore.
    assert.equal(store.insertFacts('inst-1', 'prim_freeport', 'live', rows), 0)
    const found = store.queryFacts({ installId: 'inst-1', charId: 'prim_freeport' })
    assert.equal(found.length, 1)
    store.close()
  } finally {
    db.cleanup()
  }
})

test('the store stays per-source exact — overlap collapse is the aggregator\'s job', () => {
  const db = tempDb()
  try {
    const store = new ArchiveStore(db.path)
    const ts = new Date(2026, 8, 10, 23, 3, 32).getTime()
    const f = fact('kill', ts, 'a cracked skeleton')
    store.insertFacts('inst-1', 'prim_freeport', 'live', [{ lineNo: 1, fact: f }])
    store.insertFacts('inst-1', 'prim_freeport', 'arc:eqlog_prim_freeport_2026-09.txt', [{ lineNo: 1, fact: f }])
    // Both sources keep their row (per-source exactness); query.ts collapses the overlap.
    assert.equal(store.queryFacts({ installId: 'inst-1', charId: 'prim_freeport' }).length, 2)
    store.close()
  } finally {
    db.cleanup()
  }
})

test('resetSource deletes ONE source\'s facts and cursor, leaving the others', () => {
  const db = tempDb()
  try {
    const store = new ArchiveStore(db.path)
    const ts = new Date(2026, 8, 10, 23, 3, 32).getTime()
    const liveKey = cursorKey('inst-1', 'prim_freeport', 'live')
    store.insertFacts('inst-1', 'prim_freeport', 'live', [{ lineNo: 1, fact: fact('kill', ts, 'a') }])
    store.insertFacts('inst-1', 'prim_freeport', 'arc:x.txt', [{ lineNo: 1, fact: fact('kill', ts, 'b') }])
    store.saveCursor(cursor('inst-1', 'prim_freeport', 'live'), 1000)
    store.resetSource('inst-1', 'prim_freeport', 'live')
    assert.equal(store.getCursor(liveKey), null)
    const left = store.queryFacts({ installId: 'inst-1', charId: 'prim_freeport' })
    assert.equal(left.length, 1)
    assert.equal(left[0].sourceKey, 'arc:x.txt')
    store.close()
  } finally {
    db.cleanup()
  }
})

test('characters never see each other\'s facts (cross-character isolation)', () => {
  const db = tempDb()
  try {
    const store = new ArchiveStore(db.path)
    const ts = new Date(2026, 8, 10, 23, 3, 32).getTime()
    store.insertFacts('inst-1', 'prim_freeport', 'live', [{ lineNo: 1, fact: fact('kill', ts, 'mine') }])
    store.insertFacts('inst-1', 'other_char', 'live', [{ lineNo: 1, fact: fact('kill', ts, 'theirs') }])
    const mine = store.queryFacts({ installId: 'inst-1', charId: 'prim_freeport' })
    const theirs = store.queryFacts({ installId: 'inst-1', charId: 'other_char' })
    assert.deepEqual(mine.map((r) => r.name), ['mine'])
    assert.deepEqual(theirs.map((r) => r.name), ['theirs'])
    store.close()
  } finally {
    db.cleanup()
  }
})

test('install ids are stable, normalized, and distinct per logs dir', () => {
  const a = archiveInstallId('/games/EQ/logs')
  assert.equal(a, archiveInstallId('/games/EQ/logs/'))
  assert.equal(a, archiveInstallId('/games/EQ/logs'))
  assert.notEqual(a, archiveInstallId('/games/EQ/logs2'))
  assert.ok(a.startsWith('inst-'))
})

test('queryFacts filters by window and kinds, ordered by ts', () => {
  const db = tempDb()
  try {
    const store = new ArchiveStore(db.path)
    const base = new Date(2026, 8, 10, 23, 0, 0).getTime()
    store.insertFacts('inst-1', 'c', 'live', [
      { lineNo: 1, fact: fact('kill', base, 'k1') },
      { lineNo: 2, fact: fact('loot', base + 60_000, 'l1', { amount: 2 }) },
      { lineNo: 3, fact: fact('zone', base + 120_000, 'z1') },
      { lineNo: 4, fact: fact('kill', base + 86_400_000, 'k2') }
    ])
    const windowed = store.queryFacts({ installId: 'inst-1', charId: 'c', fromTs: base, toTs: base + 60_000 })
    assert.deepEqual(windowed.map((r) => r.kind), ['kill', 'loot'])
    const kills = store.queryFacts({ installId: 'inst-1', charId: 'c', kinds: ['kill'] })
    assert.deepEqual(kills.map((r) => r.name), ['k1', 'k2'])
    store.close()
  } finally {
    db.cleanup()
  }
})

test('coverage reports the exact indexed bounds for one character', () => {
  const db = tempDb()
  try {
    const store = new ArchiveStore(db.path)
    assert.deepEqual(store.coverage({ installId: 'inst-1', charId: 'nobody' }), { firstTs: null, lastTs: null, total: 0 })
    const base = new Date(2026, 8, 10, 23, 0, 0).getTime()
    store.insertFacts('inst-1', 'c', 'live', [
      { lineNo: 1, fact: fact('kill', base, 'k1') },
      { lineNo: 2, fact: fact('kill', base + 5000, 'k2') }
    ])
    assert.deepEqual(store.coverage({ installId: 'inst-1', charId: 'c' }), { firstTs: base, lastTs: base + 5000, total: 2 })
    store.close()
  } finally {
    db.cleanup()
  }
})

test('the same character in two installs has separate facts and coverage', () => {
  const db = tempDb()
  const store = new ArchiveStore(db.path)
  try {
    const scope = { charId: 'prim_freeport', installId: 'second' }
    store.insertFacts('first', scope.charId, 'live', [{ lineNo: 1, fact: fact('kill', 10, 'old') }])
    store.insertFacts(scope.installId, scope.charId, 'live', [{ lineNo: 1, fact: fact('kill', 20, 'new') }])
    assert.deepEqual(store.queryFacts(scope).map(row => row.name), ['new'])
    assert.deepEqual(store.coverage(scope), { firstTs: 20, lastTs: 20, total: 1 })
  } finally {
    store.close()
    db.cleanup()
  }
})
