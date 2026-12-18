/**
 * Ask-data E (+ rework): the local read-only game-file inventory's PURE half. Everything here is
 * synthetic and injected — a fake filesystem tree with FICTIONAL entities, no Electron, no real
 * install, no game log, no real character names. The live binding (index.ts) is the thin fs/config
 * wiring around these same functions and is covered by the way every other main-side module is:
 * typecheck + the targeted suites around it.
 *
 * The rework suites live beside this file: oracleGameFilesOwnership (two-character/server
 * isolation), oracleGameFilesInventory (existence vs freshness, unknown vs absence),
 * oracleGameFilesSafety (root trust, swaps, the read gate) and oracleGameFilesReaders (the
 * verified schema readers).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { classifyRootFile } from '../src/main/oracle/gameFiles/classify.ts'
import { boundedWalk, DEFAULT_WALK_BUDGET, type FsDeps, type WalkEntry } from '../src/main/oracle/gameFiles/walk.ts'
import { isGameFileQuestion } from '../src/main/oracle/gameFiles/relevance.ts'
import { collectGameFileInventory } from '../src/main/oracle/gameFiles/inventory.ts'
import { evidenceRecords, coverageReport } from '../src/main/oracle/gameFiles/records.ts'
import type { ActiveIdentity } from '../src/main/oracle/gameFiles/types.ts'

// ---------------------------------------------------------------------------
// A fake filesystem, so every walk assertion below runs against authored bytes.
// ---------------------------------------------------------------------------

interface FakeNode {
  type: 'file' | 'dir' | 'symlink' | 'other'
  size?: number
  mtimeMs?: number
  children?: Record<string, FakeNode>
  /** What lstat says even when the listing said otherwise (the swap tests use this). */
  lstatKind?: 'file' | 'directory' | 'symlink' | 'other'
}

function file(size = 10, mtimeMs = 1_700_000_000_000): FakeNode {
  return { type: 'file', size, mtimeMs }
}
function dir(children: Record<string, FakeNode>): FakeNode {
  return { type: 'dir', children }
}
const symlink = (): FakeNode => ({ type: 'symlink' })

function lookup(tree: Record<string, FakeNode>, path: string): FakeNode | null {
  if (path === 'ROOT') return tree[''] ?? null
  if (!path.startsWith('ROOT/')) return null
  let node: FakeNode | undefined = tree['']
  for (const seg of path.slice('ROOT/'.length).split('/').filter((s) => s !== '')) {
    node = node?.children?.[seg]
    if (node === undefined) return null
  }
  return node ?? null
}

function kindOf(node: FakeNode): 'file' | 'directory' | 'symlink' | 'other' {
  if (node.lstatKind !== undefined) return node.lstatKind
  return node.type === 'dir' ? 'directory' : node.type === 'symlink' ? 'symlink' : node.type === 'other' ? 'other' : 'file'
}

function fakeDeps(tree: Record<string, FakeNode>): FsDeps {
  return {
    async listDir(path: string): Promise<WalkEntry[]> {
      const node = lookup(tree, path)
      if (node === null || node.type !== 'dir') {
        const err = new Error(`ENOENT: ${path}`) as NodeJS.ErrnoException
        err.code = 'ENOENT'
        throw err
      }
      return Object.entries(node.children ?? {}).map(([name, child]) => ({
        name,
        kind: child.type === 'symlink' ? 'symlink' : child.type === 'dir' ? 'directory' : child.type === 'other' ? 'other' : 'file'
      }))
    },
    async lstat(path: string) {
      const node = lookup(tree, path)
      if (node === null) return null
      return { kind: kindOf(node), size: node.size ?? 0, mtimeMs: node.mtimeMs ?? 0 }
    }
  }
}

const SYNTHETIC_TREE: Record<string, FakeNode> = {
  '': dir({
    'eqclient.ini': file(2048, 1_700_000_000_000),
    'spells_us.txt': file(9_000_000, 1_690_000_000_000),
    'junkfile.xyz': file(5, 1_680_000_000_000),
    'Testhero_testserver-Achievements.txt': file(64_539, 1_700_100_000_000),
    Logs: dir({
      'eqlog_SecretChar_testserver.txt': file(50_000, 1_700_200_000_000)
    }),
    maps: dir({
      'Befallen.txt': file(3000, 1_695_000_000_000),
      'Befallen_1.txt': file(3100, 1_695_500_000_000)
    }),
    linked: dir({
      'secret.txt': file(1)
    }),
    a: dir({
      b: dir({
        c: dir({
          'deep.txt': file(1)
        })
      })
    })
  })
}

// The symlink entry above replaces a real dir in the fake; wire it as a symlink node instead.
SYNTHETIC_TREE[''].children!['linked'] = symlink()

const SYNTHETIC_ACHIEVEMENTS_TEXT = [
  'Untapped Potential: Classes',
  'I\tPrimary Class Unlock - Bard',
  'C\t\tObtain Mask of Song.',
  'I\t\tThis achievement will autocomplete if you chose to confirm your Primary Class as a Bard',
  'EverQuest: Raids',
  'C\tSome Raid Achievement',
  'C\t\tObtain Thing.',
  ''
].join('\n')

/** The verified identity every inventory test in this file runs under (fictional). */
const TEST_IDENTITY: ActiveIdentity = { name: 'Testhero', server: 'testserver' }

async function walkSynthetic(overrides: Partial<typeof DEFAULT_WALK_BUDGET> = {}): Promise<Awaited<ReturnType<typeof boundedWalk>>> {
  return boundedWalk({
    root: 'ROOT',
    logsDirName: 'Logs',
    mapsDirName: 'maps',
    deps: fakeDeps(SYNTHETIC_TREE),
    budget: { ...DEFAULT_WALK_BUDGET, ...overrides },
    signal: new AbortController().signal
  })
}

// ---------------------------------------------------------------------------
// classify.ts — filename + context to format class. No format is ever parsed here.
// ---------------------------------------------------------------------------

test('classifyRootFile sorts the known shapes into their format classes', () => {
  assert.equal(classifyRootFile('eqlog_SecretChar_testserver.txt', { logsDir: true, mapsDir: false }), 'characterLog')
  assert.equal(classifyRootFile('Befallen_1.txt', { logsDir: false, mapsDir: true }), 'map')
  assert.equal(classifyRootFile('Testhero_testserver-Achievements.txt', { logsDir: false, mapsDir: false }), 'outputDump')
  assert.equal(classifyRootFile('Testhero_testserver-Spellbook.txt', { logsDir: false, mapsDir: false }), 'outputDump')
  assert.equal(classifyRootFile('eqclient.ini', { logsDir: false, mapsDir: false }), 'ini')
  assert.equal(classifyRootFile('spells_us.txt', { logsDir: false, mapsDir: false }), 'clientData')
  assert.equal(classifyRootFile('dbstr_us.txt', { logsDir: false, mapsDir: false }), 'clientData')
  assert.equal(classifyRootFile('GlobalLoad.txt', { logsDir: false, mapsDir: false }), 'clientData')
  assert.equal(classifyRootFile('global_chr.s3d', { logsDir: false, mapsDir: false }), 'clientData')
  assert.equal(classifyRootFile('EQUI_Animations.xml', { logsDir: false, mapsDir: false }), 'clientData')
})

test('classifyRootFile sorts the lane-verified dump shapes as outputDump', () => {
  // EQO's sanitized verified samples (fictional owner): the tokenized forms.
  assert.equal(classifyRootFile('Testhero_testserver-PAL-Spellbook.txt', { logsDir: false, mapsDir: false }), 'outputDump')
  assert.equal(classifyRootFile('Testhero_testserver-PAL-MissingSpells.txt', { logsDir: false, mapsDir: false }), 'outputDump')
  assert.equal(classifyRootFile('Testhero_testserver-RNG-MissingSpells.txt', { logsDir: false, mapsDir: false }), 'outputDump')
  assert.equal(classifyRootFile('Testhero_testserver-PAL-Factions.txt', { logsDir: false, mapsDir: false }), 'outputDump')
  assert.equal(classifyRootFile('Testhero_testserver-Blacksmithing-Recipes.txt', { logsDir: false, mapsDir: false }), 'outputDump')
  // The ini shapes stay ini (the readers gate on the exact name, not the class).
  assert.equal(classifyRootFile('Testhero_testserver_LO1.ini', { logsDir: false, mapsDir: false }), 'ini')
  assert.equal(classifyRootFile('LF_Testhero_testserver.ini', { logsDir: false, mapsDir: false }), 'ini')
})

test('classifyRootFile is context-bound: a log name outside the logs dir and a map name outside maps are not those classes', () => {
  assert.equal(classifyRootFile('eqlog_SecretChar_testserver.txt', { logsDir: false, mapsDir: false }), 'other')
  assert.equal(classifyRootFile('Befallen.txt', { logsDir: false, mapsDir: false }), 'other')
  assert.equal(classifyRootFile('notes.txt', { logsDir: false, mapsDir: false }), 'other')
})

// ---------------------------------------------------------------------------
// walk.ts — bounded, symlink-free, signal-aware, root-trusted.
// ---------------------------------------------------------------------------

test('boundedWalk classifies the synthetic tree and never descends a symlink', async () => {
  const walk = await walkSynthetic()
  assert.equal(walk.counts.characterLog, 1)
  assert.equal(walk.counts.map, 2)
  assert.equal(walk.counts.outputDump, 1)
  assert.equal(walk.counts.ini, 1)
  assert.equal(walk.counts.clientData, 1)
  assert.equal(walk.counts.other, 2) // junkfile.xyz + deep.txt (a/b/c is within budget)
  // The symlinked dir was skipped whole: secret.txt was never visited or counted.
  assert.ok(!walk.files.some((f) => f.relPath.endsWith('secret.txt')))
  assert.equal(walk.truncated, false)
  assert.equal(walk.rootAvailable, true)
  assert.equal(walk.rootState, 'ok')
  assert.equal(walk.unreadableDirs, 0)
})

test('boundedWalk stops at maxDepth and reports truncation instead of climbing forever', async () => {
  const shallow = await walkSynthetic({ maxDepth: 1 })
  assert.equal(shallow.counts.other, 1) // only junkfile.xyz; a/b/c/deep.txt never listed
  assert.equal(shallow.truncated, true)
})

test('boundedWalk stops at maxFiles and marks the result truncated', async () => {
  const capped = await walkSynthetic({ maxFiles: 2 })
  assert.equal(capped.truncated, true)
  assert.ok(capped.filesVisited <= 2 + 1)
})

test('boundedWalk stops statting at maxStats and says freshness is truncated', async () => {
  const oneStat = await walkSynthetic({ maxStats: 1 })
  assert.equal(oneStat.freshnessTruncated, true)
  const statd = oneStat.files.filter((f) => f.mtimeMs !== null)
  assert.equal(statd.length, 1)
  // Existence survives the stat budget: the undated files are still LISTED (rework item 2).
  const listed = oneStat.files.filter((f) => f.mtimeMs === null)
  assert.ok(listed.length >= 1)
})

test('boundedWalk is signal-aware: an aborted signal throws before any listing', async () => {
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(
    boundedWalk({
      root: 'ROOT',
      logsDirName: 'Logs',
      mapsDirName: 'maps',
      deps: fakeDeps(SYNTHETIC_TREE),
      budget: DEFAULT_WALK_BUDGET,
      signal: controller.signal
    }),
    /abort/i
  )
})

test('boundedWalk treats an unreadable root as unavailable, not as a crash', async () => {
  const walk = await boundedWalk({
    root: 'NOWHERE',
    logsDirName: 'Logs',
    mapsDirName: 'maps',
    deps: fakeDeps(SYNTHETIC_TREE),
    budget: DEFAULT_WALK_BUDGET,
    signal: new AbortController().signal
  })
  assert.equal(walk.rootAvailable, false)
  assert.equal(walk.rootState, 'missing')
  assert.equal(walk.counts.other, 0)
})

// ---------------------------------------------------------------------------
// relevance.ts — cheap gate: irrelevant questions never touch the filesystem.
// ---------------------------------------------------------------------------

test('isGameFileQuestion admits game-file questions and refuses the rest', () => {
  assert.equal(isGameFileQuestion('where are my game files and maps?'), true)
  assert.equal(isGameFileQuestion('when was my eqlog file last modified?'), true)
  assert.equal(isGameFileQuestion('is my inventory dump on disk?'), true)
  assert.equal(isGameFileQuestion('what should a cleric scribe at level 25?'), false)
  assert.equal(isGameFileQuestion(''), false)
  assert.equal(isGameFileQuestion('???'), false)
  // The verified families' own words admit the gate too.
  assert.equal(isGameFileQuestion('show my blacksmithing recipes dump'), true)
  assert.equal(isGameFileQuestion('what is my loot filter file?'), true)
})

// ---------------------------------------------------------------------------
// inventory.ts + records.ts — the pure orchestration and the record shapes.
// ---------------------------------------------------------------------------

async function syntheticInventory(overrides: { identity?: ActiveIdentity | null; budget?: Partial<typeof DEFAULT_WALK_BUDGET> } = {}) {
  const identity = overrides.identity === undefined ? TEST_IDENTITY : overrides.identity
  return collectGameFileInventory({
    root: 'ROOT',
    logsDirName: 'Logs',
    mapsDirName: 'maps',
    deps: {
      ...fakeDeps(SYNTHETIC_TREE),
      async readDumpText(path: string): Promise<string | null> {
        return path === 'ROOT/Testhero_testserver-Achievements.txt' ? SYNTHETIC_ACHIEVEMENTS_TEXT : null
      }
    },
    identity,
    signal: new AbortController().signal,
    budget: { ...DEFAULT_WALK_BUDGET, ...overrides.budget }
  })
}

test('collectGameFileInventory sees the achievements dump and reads it through the existing reader', async () => {
  const inv = await syntheticInventory()
  assert.equal(inv.rootAvailable, true)
  const achievements = inv.dumps.find((d) => d.id === 'achievements')
  assert.ok(achievements?.found)
  assert.equal(achievements?.supported, true)
  assert.equal(achievements?.ownership, 'owned')
  assert.equal(achievements?.chosenRel, 'Testhero_testserver-Achievements.txt')
  assert.ok(inv.achievements)
  assert.equal(inv.achievements?.rows, 5) // 2 achievements + 3 components
  assert.equal(inv.achievements?.earnedClassUnlocks, 1) // only the class-unlock Obtain row counts
  assert.equal(inv.achievements?.error, null)
})

test('evidenceRecords produce unique, bounded, name-free records with valid kinds and ISO dates', async () => {
  const inv = await syntheticInventory()
  const records = evidenceRecords({ inventory: inv, nowIso: '2026-12-17T00:00:00.000Z' })
  assert.ok(records.length >= 4)
  const ids = new Set(records.map((r) => r.id))
  assert.equal(ids.size, records.length)
  const kinds = new Set(['character', 'client', 'history', 'web', 'notes'])
  for (const r of records) {
    assert.ok(kinds.has(r.kind), `bad kind ${r.kind}`)
    // EQO: no false category — 'notes' is never this lane's catch-all.
    assert.notEqual(r.kind, 'notes', `false category notes on ${r.id}`)
    assert.ok(r.title.length > 0 && r.title.length <= 120)
    assert.ok(r.text.length > 0 && r.text.length <= 1400)
    assert.equal(r.url, null)
    assert.ok(r.attribution.length > 0)
    assert.ok(r.date === null || !Number.isNaN(Date.parse(r.date)))
    // Safe fields only: no character names, no dump file names, no private paths.
    assert.ok(!r.text.includes('SecretChar'), `private name leaked into ${r.id}`)
    assert.ok(!r.text.includes('Testhero'), `private dump name leaked into ${r.id}`)
    assert.ok(!r.text.includes('ROOT'), `private path leaked into ${r.id}`)
  }
})

test('the gaps record says what is NOT supported instead of inventing formats', async () => {
  const inv = await syntheticInventory()
  const records = evidenceRecords({ inventory: inv, nowIso: '2026-12-17T00:00:00.000Z' })
  const gaps = records.find((r) => r.id === 'oracle-gamefiles:gaps')
  assert.ok(gaps)
  // Gaps are a client-surface fact, never a 'notes' catch-all.
  assert.equal(gaps!.kind, 'client')
  assert.match(gaps!.text, /Spellbook/)
  assert.match(gaps!.text, /Factions/)
  assert.match(gaps!.text, /loot.filter/i)
  // MissingSpells is no longer a format gap: the lane has a verified reader for it.
  assert.doesNotMatch(gaps!.text, /no known file format/)
})

test('coverageReport is a bounded summary: counts, freshness, the dump matrix, gaps', async () => {
  const inv = await syntheticInventory()
  const cov = coverageReport({ inventory: inv, nowIso: '2026-12-17T00:00:00.000Z' })
  assert.equal(cov.generatedAt, '2026-12-17T00:00:00.000Z')
  assert.equal(cov.root.available, true)
  assert.equal(cov.root.state, 'ok')
  assert.equal(cov.identity.verified, true)
  assert.equal(cov.logs.available, true)
  assert.equal(cov.logs.characterLogCount, 1)
  const maps = cov.formats.find((f) => f.format === 'map')
  assert.equal(maps?.count, 2)
  assert.ok(maps?.newest)
  // 7 registry kinds + 6 verified-family baselines; no family matched in this tree.
  assert.equal(cov.dumps.length, 13)
  const spellbook = cov.dumps.find((k) => k.id === 'spellbook' && k.origin === 'registry')
  assert.equal(spellbook?.supported, false) // awaiting-sample in the registry
  assert.equal(spellbook?.found, false)
  const ach = cov.dumps.find((k) => k.id === 'achievements')
  assert.equal(ach?.supported, true)
  assert.equal(ach?.found, true)
  assert.equal(ach?.ownership, 'owned')
  assert.ok(Array.isArray(cov.gaps) && cov.gaps.length > 0)
  for (const gap of cov.gaps) assert.equal(typeof gap, 'string')
  // The coverage report carries no paths and no chosen files.
  const flat = JSON.stringify(cov)
  assert.ok(!flat.includes('ROOT'))
  assert.ok(!flat.includes('chosenRel'))
})