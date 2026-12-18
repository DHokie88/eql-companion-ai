/**
 * Ask-data E rework, item 2: TRUTHFUL INVENTORY. Existence is preserved independent of
 * freshness — a file the stat budget never reached is still found, with an unknown date, and
 * still choosable for reading. And an absence is claimed ONLY over a completed walk: a truncated
 * walk, an unreadable directory, or an invisible root makes absence UNKNOWN, never "the command
 * has never produced a dump here".
 *
 * Synthetic only, fictional entities throughout.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { collectGameFileInventory } from '../src/main/oracle/gameFiles/inventory.ts'
import { evidenceRecords, coverageReport } from '../src/main/oracle/gameFiles/records.ts'
import { boundedWalk, DEFAULT_WALK_BUDGET, type FsDeps, type WalkEntry } from '../src/main/oracle/gameFiles/walk.ts'
import type { ActiveIdentity } from '../src/main/oracle/gameFiles/types.ts'

interface FakeNode {
  type: 'file' | 'dir' | 'symlink'
  size?: number
  mtimeMs?: number
  children?: Record<string, FakeNode>
  /** Paths whose listing throws (the unreadable-directory tests). */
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

function fakeDeps(tree: Record<string, FakeNode>, throwOn: readonly string[] = []): FsDeps {
  return {
    async listDir(path: string): Promise<WalkEntry[]> {
      if (throwOn.includes(path)) {
        const err = new Error(`EACCES: ${path}`) as NodeJS.ErrnoException
        err.code = 'EACCES'
        throw err
      }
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
      const kind = node.type === 'dir' ? 'directory' : node.type === 'symlink' ? 'symlink' : 'file'
      return { kind, size: node.size ?? 0, mtimeMs: node.mtimeMs ?? 0 }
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

async function collect(tree: Record<string, FakeNode>, opts: {
  identity?: ActiveIdentity | null
  budget?: Partial<typeof DEFAULT_WALK_BUDGET>
  throwOn?: readonly string[]
} = {}) {
  return collectGameFileInventory({
    root: 'ROOT',
    logsDirName: 'Logs',
    mapsDirName: 'maps',
    deps: {
      ...fakeDeps(tree, opts.throwOn ?? []),
      async readDumpText(path: string): Promise<string | null> {
        return path === 'ROOT/Testhero_testserver-Achievements.txt' ? ACHIEVEMENTS_TEXT : null
      }
    },
    identity: opts.identity === undefined ? TEST_IDENTITY : opts.identity,
    signal: new AbortController().signal,
    budget: { ...DEFAULT_WALK_BUDGET, ...opts.budget }
  })
}

const DUMP_TREE: Record<string, FakeNode> = {
  '': dir({
    'eqclient.ini': file(2048),
    'Testhero_testserver-Achievements.txt': file(1000, 1_700_100_000_000),
    userdata: dir({ 'keep.txt': file(5) })
  })
}

const NO_DUMP_TREE: Record<string, FakeNode> = {
  '': dir({
    'eqclient.ini': file(2048),
    userdata: dir({ 'keep.txt': file(5) })
  })
}

// ---------------------------------------------------------------------------
// Existence is independent of freshness.
// ---------------------------------------------------------------------------

test('existence: a stat-budget-exhausted dump is still FOUND, CHOSEN, and READ, undated', async () => {
  const inv = await collect(DUMP_TREE, { budget: { maxStats: 0 } })
  assert.equal(inv.walk.freshnessTruncated, true)
  const achievements = inv.dumps.find((d) => d.id === 'achievements')
  assert.ok(achievements)
  // The old defect: chosenRel stayed null because no mtime could beat -1, and the file was
  // reported not found. Existence now survives the stat budget.
  assert.equal(achievements!.found, true)
  assert.equal(achievements!.ownership, 'owned')
  assert.equal(achievements!.chosenRel, 'Testhero_testserver-Achievements.txt')
  assert.equal(achievements!.updatedAt, null) // unknown date, never "absent"
  // And the read still happens: reading does not depend on the freshness stat.
  assert.equal(inv.achievements?.rows, 2)
  assert.equal(inv.achievements?.error, null)

  const records = evidenceRecords({ inventory: inv, nowIso: '2026-12-17T00:00:00.000Z' })
  const dumps = records.find((r) => r.id === 'oracle-gamefiles:output-dumps')
  // The ACHIEVEMENTS line is the one under test: found + undated + owned, never "not found"
  // and never the old "never produced" lie over a freshness-truncated walk.
  const achLine = dumps!.text.split('\n').find((l) => l.startsWith('Achievements:'))
  assert.ok(achLine)
  assert.match(achLine!, /undated/)
  assert.match(achLine!, /owned by the verified character/)
  assert.doesNotMatch(achLine!, /never produced/)
  assert.doesNotMatch(achLine!, /not found/)
})

test('existence: null-mtime files sort last but remain choosable when they are the only ones', async () => {
  const walk = await boundedWalk({
    root: 'ROOT',
    logsDirName: 'Logs',
    mapsDirName: 'maps',
    deps: fakeDeps(DUMP_TREE),
    budget: { ...DEFAULT_WALK_BUDGET, maxStats: 0 },
    signal: new AbortController().signal
  })
  const listed = walk.files.filter((f) => f.relPath === 'Testhero_testserver-Achievements.txt')
  assert.equal(listed.length, 1)
  assert.equal(listed[0]?.mtimeMs, null) // listed, undated — not missing
})

// ---------------------------------------------------------------------------
// Absence is claimed only over a completed walk.
// ---------------------------------------------------------------------------

test('absence: a truncated walk with no dump says UNKNOWN, never "never produced"', async () => {
  const inv = await collect(NO_DUMP_TREE, { budget: { maxFiles: 1 } })
  assert.equal(inv.walk.truncated, true)
  const achievements = inv.dumps.find((d) => d.id === 'achievements')
  assert.equal(achievements?.found, false)

  const records = evidenceRecords({ inventory: inv, nowIso: '2026-12-17T00:00:00.000Z' })
  const dumps = records.find((r) => r.id === 'oracle-gamefiles:output-dumps')
  assert.match(dumps!.text, /UNKNOWN/)
  assert.doesNotMatch(dumps!.text, /never produced/)
  const gaps = records.find((r) => r.id === 'oracle-gamefiles:gaps')
  assert.match(gaps!.text, /budget/)
})

test('absence: an unreadable directory makes absences inside it UNKNOWN', async () => {
  const inv = await collect(NO_DUMP_TREE, { throwOn: ['ROOT/userdata'] })
  assert.equal(inv.walk.unreadableDirs, 1)
  const achievements = inv.dumps.find((d) => d.id === 'achievements')
  assert.equal(achievements?.found, false)
  const records = evidenceRecords({ inventory: inv, nowIso: '2026-12-17T00:00:00.000Z' })
  const dumps = records.find((r) => r.id === 'oracle-gamefiles:output-dumps')
  assert.match(dumps!.text, /UNKNOWN/)
  assert.doesNotMatch(dumps!.text, /never produced|not found/)
  const gaps = records.find((r) => r.id === 'oracle-gamefiles:gaps')
  assert.match(gaps!.text, /could not be inspected/)
})

test('absence: a completed walk with no dump MAY say not found', async () => {
  const inv = await collect(NO_DUMP_TREE)
  assert.equal(inv.walk.truncated, false)
  assert.equal(inv.walk.unreadableDirs, 0)
  const records = evidenceRecords({ inventory: inv, nowIso: '2026-12-17T00:00:00.000Z' })
  const dumps = records.find((r) => r.id === 'oracle-gamefiles:output-dumps')
  assert.match(dumps!.text, /not found - nothing of this shape is on disk/)
  const gaps = records.find((r) => r.id === 'oracle-gamefiles:gaps')
  // With a verified identity and a complete walk, the achievements tip is honest.
  assert.match(gaps!.text, /No achievements dump for the verified character/)
})

test('absence: an invisible root assesses nothing and says so', async () => {
  const inv = await collectGameFileInventory({
    root: 'NOWHERE',
    logsDirName: 'Logs',
    mapsDirName: 'maps',
    deps: {
      ...fakeDeps(NO_DUMP_TREE),
      async readDumpText(): Promise<string | null> {
        return null
      }
    },
    identity: TEST_IDENTITY,
    signal: new AbortController().signal
  })
  assert.equal(inv.rootAvailable, false)
  assert.equal(inv.rootState, 'missing')
  const records = evidenceRecords({ inventory: inv, nowIso: '2026-12-17T00:00:00.000Z' })
  const dumps = records.find((r) => r.id === 'oracle-gamefiles:output-dumps')
  assert.match(dumps!.text, /not assessed/)
  const cov = coverageReport({ inventory: inv, nowIso: '2026-12-17T00:00:00.000Z' })
  assert.equal(cov.root.state, 'missing')
  assert.ok(cov.gaps.some((g) => /not visible/.test(g)))
})