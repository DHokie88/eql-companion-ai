/**
 * Ask-data E rework, item 3: SAFE READS. The walk only ever uses lstat — never stat — so a path
 * swapped for a symlink between the listing and the stat is a SKIP, not a follow. The root is
 * probed before the walk commits: a symlink/junction root or a non-directory root is an explicit
 * unsupported refusal. And every read passes an lstat gate first: a dump swapped for a link after
 * the walk is refused ('unsafe'), never read through.
 *
 * The live binding hardens the read door a second time (O_NOFOLLOW open + fstat-on-handle in
 * index.ts); that half is platform wiring covered by typecheck, like the rest of index.ts.
 *
 * Synthetic only, fictional entities throughout.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { boundedWalk, DEFAULT_WALK_BUDGET, type FsDeps, type WalkEntry } from '../src/main/oracle/gameFiles/walk.ts'
import { collectGameFileInventory } from '../src/main/oracle/gameFiles/inventory.ts'
import { evidenceRecords, coverageReport } from '../src/main/oracle/gameFiles/records.ts'
import type { ActiveIdentity } from '../src/main/oracle/gameFiles/types.ts'

interface FakeNode {
  type: 'file' | 'dir' | 'symlink'
  size?: number
  mtimeMs?: number
  children?: Record<string, FakeNode>
  /** What lstat says even when the listing said otherwise (the swap tests). */
  lstatKind?: 'file' | 'directory' | 'symlink' | 'other'
}

function file(size = 10, mtimeMs = 1_700_000_000_000): FakeNode {
  return { type: 'file', size, mtimeMs }
}
function dir(children: Record<string, FakeNode>): FakeNode {
  return { type: 'dir', children }
}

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
  return node.type === 'dir' ? 'directory' : node.type === 'symlink' ? 'symlink' : 'file'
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
        kind: child.type === 'symlink' ? 'symlink' : child.type === 'dir' ? 'directory' : 'file'
      }))
    },
    async lstat(path: string) {
      const node = lookup(tree, path)
      if (node === null) return null
      return { kind: kindOf(node), size: node.size ?? 0, mtimeMs: node.mtimeMs ?? 0 }
    }
  }
}

const TEST_IDENTITY: ActiveIdentity = { name: 'Testhero', server: 'testserver' }
const ACHIEVEMENTS_TEXT = [
  'Untapped Potential: Classes',
  'I\tPrimary Class Unlock - Bard',
  'C\t\tObtain Mask of Song.',
  ''
].join('\n')

async function walkWith(tree: Record<string, FakeNode>, root = 'ROOT') {
  return boundedWalk({
    root,
    logsDirName: 'Logs',
    mapsDirName: 'maps',
    deps: fakeDeps(tree),
    budget: DEFAULT_WALK_BUDGET,
    signal: new AbortController().signal
  })
}

// ---------------------------------------------------------------------------
// Root trust: probe before committing, refuse links and non-directories.
// ---------------------------------------------------------------------------

test('root trust: a symlink/junction root is REFUSED, not followed', async () => {
  const tree: Record<string, FakeNode> = {
    '': { ...dir({ 'Testhero_testserver-Achievements.txt': file(1000) }), lstatKind: 'symlink' }
  }
  const walk = await walkWith(tree)
  assert.equal(walk.rootAvailable, false)
  assert.equal(walk.rootState, 'symlink')
  assert.equal(walk.files.length, 0)
  assert.deepEqual(walk.counts, { characterLog: 0, map: 0, outputDump: 0, ini: 0, clientData: 0, other: 0 })

  const inv = await collectGameFileInventory({
    root: 'ROOT',
    logsDirName: 'Logs',
    mapsDirName: 'maps',
    deps: { ...fakeDeps(tree), async readDumpText(): Promise<string | null> { return null } },
    identity: TEST_IDENTITY,
    signal: new AbortController().signal
  })
  const records = evidenceRecords({ inventory: inv, nowIso: '2026-12-17T00:00:00.000Z' })
  const client = records.find((r) => r.id === 'oracle-gamefiles:client-inventory')
  assert.match(client!.text, /symlink or junction/)
  const cov = coverageReport({ inventory: inv, nowIso: '2026-12-17T00:00:00.000Z' })
  assert.equal(cov.root.state, 'symlink')
  assert.equal(cov.root.available, false)
})

test('root trust: a root that is not a directory is refused as not-directory', async () => {
  const tree: Record<string, FakeNode> = {
    '': { type: 'file', size: 10, lstatKind: 'file' }
  }
  const walk = await walkWith(tree)
  assert.equal(walk.rootAvailable, false)
  assert.equal(walk.rootState, 'not-directory')
  const inv = await collectGameFileInventory({
    root: 'ROOT',
    logsDirName: 'Logs',
    mapsDirName: 'maps',
    deps: { ...fakeDeps(tree), async readDumpText(): Promise<string | null> { return null } },
    identity: TEST_IDENTITY,
    signal: new AbortController().signal
  })
  const records = evidenceRecords({ inventory: inv, nowIso: '2026-12-17T00:00:00.000Z' })
  const client = records.find((r) => r.id === 'oracle-gamefiles:client-inventory')
  assert.match(client!.text, /not a directory/)
})

test('root trust: a missing root is the missing state, not a crash', async () => {
  const tree: Record<string, FakeNode> = { '': dir({}) }
  const walk = await walkWith(tree, 'NOWHERE')
  assert.equal(walk.rootAvailable, false)
  assert.equal(walk.rootState, 'missing')
})

// ---------------------------------------------------------------------------
// Intermediate swaps: the listing is a claim about the past, the lstat is the truth now.
// ---------------------------------------------------------------------------

test('swaps: a directory swapped for a symlink before descent is refused and counted unreadable', async () => {
  const tree: Record<string, FakeNode> = {
    '': dir({
      'eqclient.ini': file(2048),
      swapped: { ...dir({ 'hidden.txt': file(5) }), lstatKind: 'symlink' }
    })
  }
  const walk = await walkWith(tree)
  assert.equal(walk.rootAvailable, true)
  assert.equal(walk.unreadableDirs, 1)
  // The swapped directory's contents were never visited or counted.
  assert.ok(!walk.files.some((f) => f.relPath.includes('hidden.txt')))
  assert.equal(walk.counts.other, 0)
})

test('swaps: a file swapped for a symlink before stat is skipped whole', async () => {
  const tree: Record<string, FakeNode> = {
    '': dir({
      'eqclient.ini': file(2048),
      'Testhero_testserver-Achievements.txt': { ...file(1000), lstatKind: 'symlink' }
    })
  }
  const walk = await walkWith(tree)
  assert.equal(walk.counts.outputDump, 0) // not counted: it is not a file of this format
  assert.ok(!walk.files.some((f) => f.relPath.endsWith('Achievements.txt')))
  assert.equal(walk.counts.ini, 1) // the real file next to it is
})

test('swaps: a listing-time symlink is skipped without costing an unreadable dir', async () => {
  const tree: Record<string, FakeNode> = {
    '': dir({
      'eqclient.ini': file(2048),
      linked: { type: 'symlink' }
    })
  }
  const walk = await walkWith(tree)
  assert.equal(walk.unreadableDirs, 0)
  assert.equal(walk.rootAvailable, true)
})

// ---------------------------------------------------------------------------
// The read gate: a dump swapped for a link between the walk and the read is refused.
// ---------------------------------------------------------------------------

test('read gate: a dump swapped for a symlink after the walk is refused, never read through', async () => {
  const tree: Record<string, FakeNode> = {
    '': dir({
      'eqclient.ini': file(2048),
      'Testhero_testserver-Achievements.txt': file(1000)
    })
  }
  const dumpPath = 'ROOT/Testhero_testserver-Achievements.txt'
  const lstatCalls = new Map<string, number>()
  const readCalls: string[] = []
  const base = fakeDeps(tree)
  const deps: FsDeps & { readDumpText(path: string): Promise<string | null> } = {
    ...base,
    async lstat(path: string) {
      const n = (lstatCalls.get(path) ?? 0) + 1
      lstatCalls.set(path, n)
      const st = await base.lstat(path)
      // First lstat (the walk's) sees the file; the SECOND (the read gate) sees the swap.
      if (path === dumpPath && n >= 2 && st !== null) return { ...st, kind: 'symlink' }
      return st
    },
    async readDumpText(path: string): Promise<string | null> {
      readCalls.push(path)
      return path === dumpPath ? ACHIEVEMENTS_TEXT : null
    }
  }
  const inv = await collectGameFileInventory({
    root: 'ROOT',
    logsDirName: 'Logs',
    mapsDirName: 'maps',
    deps,
    identity: TEST_IDENTITY,
    signal: new AbortController().signal
  })
  // The sighting survived the walk (the file was real when listed)...
  const achievements = inv.dumps.find((d) => d.id === 'achievements')
  assert.equal(achievements?.ownership, 'owned')
  assert.equal(achievements?.chosenRel, 'Testhero_testserver-Achievements.txt')
  // ...but the read was refused at the gate, and the text was never fetched.
  assert.equal(inv.achievements?.found, true)
  assert.equal(inv.achievements?.rows, null)
  assert.equal(inv.achievements?.error, 'unsafe')
  assert.ok(!readCalls.includes(dumpPath), 'the swapped dump was read through')

  const records = evidenceRecords({ inventory: inv, nowIso: '2026-12-17T00:00:00.000Z' })
  const ach = records.find((r) => r.id === 'oracle-gamefiles:achievements')
  assert.match(ach!.text, /could not be read/)
})