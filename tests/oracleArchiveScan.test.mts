// oracleArchiveScan.test.mts — the incremental scanner and source listing (Ask-data F):
// restart, cancel/resume, escaping paths, cross-character isolation, overlap dedupe, and
// rotate/truncate/rewrite recovery.
//
// Source listing runs against an INJECTED fake fs (no disk needed for the scope laws);
// the scanner runs against REAL files in a temp dir — never a live game log, never the
// user's Logs directory. Fixture lines are verbatim from committed sanitized fixtures.

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { extractFacts } from '../src/main/oracle/archive/facts'
import { answerTopic } from '../src/main/oracle/archive/query'
import {
  type DirEntry, type SourceFs
} from '../src/main/oracle/archive/sources'
import { indexCharacter, scanSource } from '../src/main/oracle/archive/scan'
import { ArchiveStore, archiveInstallId, cursorKey } from '../src/main/oracle/archive/store'

const CHARACTER = { name: 'Primitive', server: 'freeport' }
const PREFIX = 'eqlog_primitive_freeport'

const ENTERED = '[Thu Sep 10 23:02:11 2026] You have entered Befallen.'
const SLAIN = '[Thu Sep 10 23:03:32 2026] You have slain a cracked skeleton!'
const LOOTED = "[Thu Sep 10 23:04:53 2026] --You have looted 2 Bone Chips from a sturdy skeleton's corpse.--"
const CHAT = "[Thu Sep 10 23:05:01 2026] Someone tells you, 'hello there.'"

function tempDir(): { dir: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'oracle-archive-scan-'))
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

function fileEntry(name: string): DirEntry {
  return { name, isFile: true, isSymlink: false, isDirectory: false }
}

function fakeFs(directories: Record<string, DirEntry[]>): SourceFs {
  return {
    async listDir(path) { return directories[path] ?? null },
    async realpath(path) { return path }
  }
}

// --- the scanner: restart, cancel, recovery --------------------------------------

interface ScanHarness {
  store: ArchiveStore
  path: string
  content: string
  cleanup: () => void
  now: number
}

function scanHarness(lines: string[]): ScanHarness {
  const { dir, cleanup } = tempDir()
  const path = join(dir, `${PREFIX}.txt`)
  const content = lines.length === 0 ? '' : `${lines.join('\n')}\n`
  writeFileSync(path, content)
  const store = new ArchiveStore(join(dir, 'oracle', 'archive-index.sqlite'))
  return { store, path, content, cleanup: () => { if (store.db.isOpen) store.close(); cleanup() }, now: 1000 }
}

function source(path: string) {
  return { key: 'live', path, role: 'live' as const }
}

function scanOpts(h: ScanHarness, over: Partial<Parameters<typeof scanSource>[0]> = {}) {
  return {
    store: h.store,
    installId: 'inst-1',
    charId: 'prim_freeport',
    source: source(h.path),
    signal: new AbortController().signal,
    now: h.now,
    ...over
  }
}

function manyLines(count: number): string[] {
  const lines: string[] = []
  for (let i = 0; i < count; i += 1) {
    lines.push(ENTERED.replace('Befallen.', `Zone ${i}.`))
    lines.push(SLAIN.replace('a cracked skeleton!', `mob ${i}!`))
    if (i % 2 === 0) lines.push(LOOTED.replace('2 Bone Chips', `${i + 1} Bone Chips`))
    lines.push(CHAT)
  }
  return lines
}

test('a full scan files exactly the whitelisted facts and persists the cursor', async () => {
  const lines = [ENTERED, SLAIN, LOOTED, CHAT]
  const h = scanHarness(lines)
  try {
    const result = await scanSource(scanOpts(h))
    assert.equal(result.completed, true)
    const expected = extractFacts(lines.join('\n')).length
    assert.equal(result.factsAdded, expected)
    const cursor = h.store.getCursor(cursorKey('inst-1', 'prim_freeport', 'live'))
    assert.notEqual(cursor, null)
    assert.equal(cursor!.offset, h.content.length)
    assert.equal(cursor!.lineNo, lines.length)
    // The chat line is in the file but in NO fact: the whitelist held.
    const facts = h.store.queryFacts({ installId: 'inst-1', charId: 'prim_freeport' })
    assert.equal(facts.length, expected)
    for (const fact of facts) {
      assert.equal(JSON.stringify(fact).includes('tells you'), false)
    }
  } finally {
    h.cleanup()
  }
})

test('RESTART: a fresh store instance resumes from the cursor and re-files nothing', async () => {
  const lines = manyLines(10)
  const h = scanHarness(lines)
  try {
    await scanSource(scanOpts(h))
    const factsBefore = h.store.queryFacts({ installId: 'inst-1', charId: 'prim_freeport' }).length
    // Simulate the app restarting: close, reopen the same database file.
    h.store.close()
    const reopened = new ArchiveStore(h.store.databasePath)
    try {
      const result = await scanSource(scanOpts({ ...h, store: reopened }))
      assert.equal(result.completed, true)
      assert.equal(result.factsAdded, 0)
      assert.equal(result.scannedBytes, 0)
      const after = reopened.queryFacts({ installId: 'inst-1', charId: 'prim_freeport' }).length
      assert.equal(after, factsBefore)
    } finally {
      reopened.close()
    }
  } finally {
    h.cleanup()
  }
})

test('APPEND: new lines are indexed incrementally, old ones are not re-filed', async () => {
  const lines = manyLines(6)
  const h = scanHarness(lines)
  try {
    await scanSource(scanOpts(h))
    const appended = [ENTERED.replace('Befallen.', 'Nether.'), SLAIN.replace('a cracked skeleton!', 'a ghoul!')]
    writeFileSync(h.path, `${h.content}${appended.join('\n')}\n`)
    const result = await scanSource(scanOpts(h))
    assert.equal(result.completed, true)
    assert.equal(result.factsAdded, 2)
    const all = h.store.queryFacts({ installId: 'inst-1', charId: 'prim_freeport' })
    assert.equal(all.length, extractFacts(lines.join('\n')).length + 2)
  } finally {
    h.cleanup()
  }
})

test('CANCEL: an aborted scan stops at a line boundary and resumes to the exact fact', async () => {
  const lines = manyLines(40)
  const h = scanHarness(lines)
  try {
    const controller = new AbortController()
    let yields = 0
    const partial = await scanSource(scanOpts(h, {
      chunkBytes: 256,
      signal: controller.signal,
      yieldFn: () => { yields += 1; if (yields >= 3) controller.abort() }
    }))
    assert.equal(partial.completed, false)
    assert.ok(partial.scannedBytes > 0)
    // The cursor sits exactly at a line boundary — the resume law.
    const cursor = h.store.getCursor(cursorKey('inst-1', 'prim_freeport', 'live'))
    assert.notEqual(cursor, null)
    const bytes = readFileSync(h.path)
    assert.equal(bytes[cursor!.offset - 1], 0x0a, 'cursor is not at a line boundary')
    const partialFacts = h.store.queryFacts({ installId: 'inst-1', charId: 'prim_freeport' }).length
    assert.ok(partialFacts < extractFacts(lines.join('\n')).length)
    // Resume with no abort: the rest is filed, nothing is doubled.
    const resumed = await scanSource(scanOpts(h))
    assert.equal(resumed.completed, true)
    const all = h.store.queryFacts({ installId: 'inst-1', charId: 'prim_freeport' })
    assert.equal(all.length, extractFacts(lines.join('\n')).length)
    const identities = new Set(all.map((f) => `${f.sourceKey}:${f.lineNo}`))
    assert.equal(identities.size, all.length)
  } finally {
    h.cleanup()
  }
})

test('TRUNCATE: a shrunken file resets the source and rebuilds it from line 1', async () => {
  const lines = manyLines(8)
  const h = scanHarness(lines)
  try {
    await scanSource(scanOpts(h))
    const short = [ENTERED.replace('Befallen.', 'Commons.'), SLAIN.replace('a cracked skeleton!', 'a bat!')]
    writeFileSync(h.path, `${short.join('\n')}\n`)
    const result = await scanSource(scanOpts(h))
    assert.equal(result.reset, true)
    assert.equal(result.completed, true)
    const facts = h.store.queryFacts({ installId: 'inst-1', charId: 'prim_freeport' })
    // Only the NEW file's facts survive: the zone line, then the kill. The old file's
    // facts were deleted by the reset, not left beside the fresh ones.
    assert.deepEqual(facts.map((f) => [f.kind, f.name]), [
      ['zone', 'Commons'],
      ['kill', 'a bat']
    ])
  } finally {
    h.cleanup()
  }
})

test('REWRITE: same size, new head bytes — the source is rebuilt, stale facts die', async () => {
  const lines = manyLines(8)
  const h = scanHarness(lines)
  try {
    await scanSource(scanOpts(h))
    const rewritten = lines.map((line, i) => (i === 1 ? SLAIN.replace('a cracked skeleton!', 'a imp!') : line))
    const content = `${rewritten.join('\n')}\n`
    // Pad to the SAME byte length so only the head hash can catch it.
    const padded = `${content}${' '.repeat(Math.max(0, h.content.length - content.length))}`
    writeFileSync(h.path, padded)
    const result = await scanSource(scanOpts(h))
    assert.equal(result.reset, true)
    const facts = h.store.queryFacts({ installId: 'inst-1', charId: 'prim_freeport' })
    // The rewritten line's fact is present (the extractor strips the '!' delimiter), and
    // the OLD content's fact for that line is gone — reset deleted it, dedupe cannot.
    assert.ok(facts.some((f) => f.name === 'a imp'), 'rewritten kill filed')
    assert.equal(facts.some((f) => f.name === 'mob 0'), false, 'stale fact from the old content died')
  } finally {
    h.cleanup()
  }
})

test('a trailing partial line is NEVER consumed (it may be mid-write)', async () => {
  const h = scanHarness([ENTERED, SLAIN])
  try {
    // A partial line after the last complete one: the scanner must leave it alone.
    const partial = LOOTED.slice(0, 20)
    writeFileSync(h.path, `${h.content}${partial}`)
    const result = await scanSource(scanOpts(h))
    assert.equal(result.completed, true)
    const facts = h.store.queryFacts({ installId: 'inst-1', charId: 'prim_freeport' })
    assert.equal(facts.length, 2)
    const cursor = h.store.getCursor(cursorKey('inst-1', 'prim_freeport', 'live'))
    const bytes = readFileSync(h.path)
    assert.ok(cursor!.offset < bytes.length, 'the partial tail keeps the cursor behind EOF')
    assert.equal(bytes[cursor!.offset - 1], 0x0a)
  } finally {
    h.cleanup()
  }
})

// --- cross-character + overlap, end to end through indexCharacter ----------------

test('CROSS-CHARACTER: indexCharacter touches only the active character\'s files', async () => {
  const { dir, cleanup } = tempDir()
  try {
    const primitive = join(dir, `${PREFIX}.txt`)
    const other = join(dir, 'eqlog_Other_freeport.txt')
    writeFileSync(primitive, `${ENTERED}\n${SLAIN}\n`)
    writeFileSync(other, `${ENTERED.replace('Befallen.', 'Otherzone.')}\n${SLAIN.replace('a cracked skeleton!', 'an other mob!')}\n`)
    const fs = fakeFs({
      [dir]: [fileEntry(`${PREFIX}.txt`), fileEntry('eqlog_Other_freeport.txt')]
    })
    const store = new ArchiveStore(join(dir, 'oracle', 'archive.sqlite'))
    try {
      const run = await indexCharacter({
        store,
        installId: archiveInstallId(dir),
        charId: 'prim_freeport',
        logsDir: dir,
        character: CHARACTER,
        fs,
        signal: new AbortController().signal,
        now: 1000
      })
      assert.equal(run.outcomes.length, 1)
      assert.equal(run.aborted, false)
      const facts = store.queryFacts({ installId: archiveInstallId(dir), charId: 'prim_freeport' })
      assert.equal(facts.length, 2)
      assert.equal(facts.some((f) => f.name === 'an other mob!'), false)
      assert.equal(store.queryFacts({ installId: archiveInstallId(dir), charId: 'other_freeport' }).length, 0)
    } finally {
      store.close()
    }
  } finally {
    cleanup()
  }
})

test('OVERLAP: a live log and a sealed copy of the same range aggregate to ONE event', async () => {
  const { dir, cleanup } = tempDir()
  try {
    const content = `${ENTERED}\n${SLAIN}\n${LOOTED}\n${CHAT}\n`
    const liveName = `${PREFIX}.txt`
    const archiveName = `${PREFIX}_2026-09.txt`
    writeFileSync(join(dir, liveName), content)
    writeFileSync(join(dir, archiveName), content)
    const fs = fakeFs({ [dir]: [fileEntry(liveName), fileEntry(archiveName)] })
    const store = new ArchiveStore(join(dir, 'oracle', 'archive.sqlite'))
    try {
      const run = await indexCharacter({
        store,
        installId: archiveInstallId(dir),
        charId: 'prim_freeport',
        logsDir: dir,
        character: CHARACTER,
        fs,
        signal: new AbortController().signal,
        now: 1000
      })
      assert.equal(run.outcomes.length, 2)
      // Per-source exactness: both sources filed their rows...
      assert.equal(store.queryFacts({ installId: archiveInstallId(dir), charId: 'prim_freeport' }).length, 6)
      // ...and the AGGREGATE collapses the overlap to the single-file truth:
      const answer = answerTopic(store, { installId: archiveInstallId(dir), charId: 'prim_freeport' }, 'all', null)
      const truth = extractFacts(content)
      assert.equal(answer.counts.zone, truth.filter((f) => f.kind === 'zone').length)
      assert.equal(answer.counts.kill, truth.filter((f) => f.kind === 'kill').length)
      assert.equal(answer.counts.loot, truth.filter((f) => f.kind === 'loot').length)
      assert.equal(answer.total, truth.length)
    } finally {
      store.close()
    }
  } finally {
    cleanup()
  }
})

test('a missing source file is a stated gap, never a crash', async () => {
  const h = scanHarness([ENTERED])
  try {
    rmSync(h.path)
    const result = await scanSource(scanOpts(h))
    assert.equal(result.missing, true)
    assert.equal(result.completed, true)
  } finally {
    h.cleanup()
  }
})

test('repeated small appends resume the zone and advance only once, including a split line', async () => {
  const h = scanHarness([ENTERED])
  try {
    await scanSource(scanOpts(h))
    const boundary = `${h.content}${SLAIN}\n`
    // Short writes leave an incomplete tail, then complete the same line.
    // writeFileSync replaces; the game appends, so preserve the old prefix.
    const append = (tail: string): void => {
      writeFileSync(h.path, Buffer.concat([readFileSync(h.path), Buffer.from(tail)]))
    }
    const partial = SLAIN.slice(0, 11)
    append(partial)
    const completed = await scanSource(scanOpts(h, { chunkBytes: 7 }))
    assert.equal(completed.reset, false)
    assert.equal(h.store.getCursor(cursorKey('inst-1', 'prim_freeport', 'live'))!.offset, h.content.length)
    append(`${SLAIN.slice(partial.length)}\n`)
    const finished = await scanSource(scanOpts(h))
    assert.equal(finished.reset, false)
    assert.equal(h.store.getCursor(cursorKey('inst-1', 'prim_freeport', 'live'))!.offset, boundary.length)
    append(`${LOOTED}\n`)
    const next = await scanSource(scanOpts(h))
    assert.equal(next.reset, false)
    assert.equal(next.scannedBytes, Buffer.byteLength(`${LOOTED}\n`))
    const scope = { installId: 'inst-1', charId: 'prim_freeport' }
    assert.deepEqual(h.store.queryFacts(scope).map(row => row.zone), [undefined, 'Befallen', 'Befallen'])
    assert.equal((await scanSource(scanOpts(h))).scannedBytes, 0)
  } finally {
    h.store.close()
    h.cleanup()
  }
})

test('a failed cursor write cannot publish facts ahead of the checkpoint', async () => {
  const h = scanHarness([ENTERED])
  try {
    h.store.db.exec(`CREATE TRIGGER fail_cursor BEFORE INSERT ON cursors
      BEGIN SELECT RAISE(ABORT, 'cursor failure'); END`)
    await assert.rejects(scanSource(scanOpts(h)), /cursor failure/)
    const scope = { installId: 'inst-1', charId: 'prim_freeport' }
    assert.deepEqual(h.store.queryFacts(scope), [])
    h.store.db.exec('DROP TRIGGER fail_cursor')
    assert.equal((await scanSource(scanOpts(h))).factsAdded, 1)
  } finally {
    h.store.close()
    h.cleanup()
  }
})
