import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  listCharacterSources, isCharacterLogFile, characterPrefix, type DirEntry, type SourceFs
} from '../src/main/oracle/archive/sources'

const CHARACTER = { name: 'Primitive', server: 'freeport' }
const PREFIX = 'eqlog_primitive_freeport'

function fileEntry(name: string): DirEntry {
  return { name, isFile: true, isSymlink: false, isDirectory: false }
}

function dirEntry(name: string): DirEntry {
  return { name, isFile: false, isSymlink: false, isDirectory: true }
}

function symlinkEntry(name: string): DirEntry {
  return { name, isFile: false, isSymlink: true, isDirectory: false }
}

/** Fake fs: a directory map plus realpath overrides. Absent dirs read as null (unreadable). */
function fakeFs(directories: Record<string, DirEntry[]>, realpathOverrides: Record<string, string> = {}): SourceFs {
  return {
    async listDir(path: string): Promise<DirEntry[] | null> {
      return directories[path] ?? null
    },
    async realpath(path: string): Promise<string> {
      const override = realpathOverrides[path]
      if (override !== undefined) return override
      return path
    }
  }
}

// --- source listing: the scope laws ---------------------------------------------

test('characterPrefix refuses an unusable identity instead of loosening the match', () => {
  assert.equal(characterPrefix('Primitive', 'freeport'), PREFIX)
  assert.equal(characterPrefix('  ', 'freeport'), null)
  assert.equal(characterPrefix('Primitive', ''), null)
})

test('isCharacterLogFile: exact prefix, safe names, known extensions only', () => {
  assert.ok(isCharacterLogFile(`${PREFIX}.txt`, PREFIX))
  assert.ok(isCharacterLogFile(`${PREFIX}_2026-09.txt`, PREFIX))
  assert.ok(isCharacterLogFile(`${PREFIX}_2026-09.log`, PREFIX))
  // Another character, another server, unsafe spellings, other extensions:
  assert.equal(isCharacterLogFile('eqlog_Other_freeport.txt', PREFIX), false)
  assert.equal(isCharacterLogFile(`${PREFIX}_evil.txt/x`, PREFIX), false)
  assert.equal(isCharacterLogFile(`../${PREFIX}.txt`, PREFIX), false)
  assert.equal(isCharacterLogFile(`${PREFIX}.exe`, PREFIX), false)
})

test('listing takes ONLY the exact character: live, suffixed siblings, archive dir', async () => {
  const logs = '/logs'
  const fs = fakeFs({
    [logs]: [
      fileEntry(`${PREFIX}.txt`),
      fileEntry(`${PREFIX}_2026-08.txt`),
      fileEntry('eqlog_Other_freeport.txt'),
      fileEntry('eqlog_Primitive_otherhost.txt'),
      fileEntry('notes.txt'),
      dirEntry('archive')
    ],
    [`${logs}/archive`]: [
      fileEntry(`${PREFIX}.txt`),
      fileEntry('eqlog_Other_freeport.txt'),
      fileEntry(`${PREFIX}_2026-07.txt`)
    ]
  })
  const listing = await listCharacterSources(logs, CHARACTER, fs)
  assert.deepEqual(listing.sources.map((s) => s.role), ['live', 'sibling', 'archiveDir', 'archiveDir'])
  // Codepoint order within the archive group: '.txt' (0x2E) sorts before '_2026-07' (0x5F).
  assert.deepEqual(listing.sources.map((s) => s.key), [
    'live',
    'sib:eqlog_primitive_freeport_2026-08.txt',
    'arc:eqlog_primitive_freeport.txt',
    'arc:eqlog_primitive_freeport_2026-07.txt'
  ])
  assert.equal(listing.skipped, 0)
})

test('matching is case-insensitive — the game does not promise casing', async () => {
  const logs = '/logs'
  const fs = fakeFs({
    [logs]: [fileEntry('EQLOG_Primitive_FreePort.TXT'), fileEntry(`${PREFIX}_2026-08.txt`)]
  })
  const listing = await listCharacterSources(logs, CHARACTER, fs)
  assert.equal(listing.sources[0].role, 'live')
  assert.equal(listing.sources.length, 2)
})

test('symlinks and unsafe names are skipped, never followed (escaping paths)', async () => {
  const logs = '/logs'
  const fs = fakeFs({
    [logs]: [
      fileEntry(`${PREFIX}.txt`),
      symlinkEntry(`${PREFIX}_link.txt`),
      fileEntry(`${PREFIX}_../escape.txt`),
      dirEntry('archive')
    ],
    [`${logs}/archive`]: [symlinkEntry(`${PREFIX}.txt`), fileEntry(`${PREFIX}_2026-06.txt`)]
  })
  const listing = await listCharacterSources(logs, CHARACTER, fs)
  assert.equal(listing.sources.length, 2)
  assert.ok(listing.skipped >= 2)
})

test('a resolved path that leaves the logs dir is refused after realpath', async () => {
  const logs = '/logs'
  const fs = fakeFs(
    { [logs]: [fileEntry(`${PREFIX}.txt`)] },
    { [`${logs}/${PREFIX}.txt`]: '/elsewhere/eqlog_Primitive_freeport.txt' }
  )
  const listing = await listCharacterSources(logs, CHARACTER, fs)
  assert.equal(listing.sources.length, 0)
  assert.equal(listing.skipped, 1)
})

test('an unreadable logs dir is empty, not a crash', async () => {
  const fs = fakeFs({})
  const listing = await listCharacterSources('/nowhere', CHARACTER, fs)
  assert.deepEqual(listing.sources, [])
  const throwing: SourceFs = {
    async listDir(): Promise<DirEntry[] | null> { return null },
    async realpath(): Promise<string> { throw new Error('nope') }
  }
  const second = await listCharacterSources('/logs', CHARACTER, throwing)
  assert.deepEqual(second.sources, [])
})

test('live and dated archive names never admit a longer server or arbitrary suffix', async () => {
  const names = ['.txt', '_2026-09.txt', '_2026-09-10.log', '2.txt', 'east_2026-09.txt',
    '_east.txt', '_backup.txt', '_2026-13.txt', '_2026-02-30.log', '_2026-09.txt.bak']
  const fs = fakeFs({ '/logs': [dirEntry('Archive'), ...names.map(t => fileEntry(PREFIX + t))],
    '/logs/Archive': [fileEntry(`${PREFIX}_2026-08.txt`)] })
  const result = await listCharacterSources('/logs', CHARACTER, fs)
  assert.deepEqual(result.sources.map(s => s.key), ['live', `sib:${PREFIX}_2026-09-10.log`,
    `sib:${PREFIX}_2026-09.txt`, `arc:${PREFIX}_2026-08.txt`])
})
