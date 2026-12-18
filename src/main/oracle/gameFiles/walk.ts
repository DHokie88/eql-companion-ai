// walk.ts — the bounded, symlink-free, signal-aware inventory walk.
//
// SAFETY RULES, all structural:
//   * never follow a symlink or a Windows junction — a 'symlink' entry is skipped whole, and
//     libuv reports NTFS junctions as symlinks, so one check covers both;
//   * ROOT TRUST (rework item 3): the root is lstat'd before anything is listed through it, and
//     every directory is lstat'd again before it is listed — a root (or a directory swapped in
//     between listing and descent) that is a symlink, a junction, or not a directory is REFUSED,
//     never descended. The walk only ever uses lstat, never stat: a path swapped for a link is a
//     skip, not a follow;
//   * every cap is a number here (depth, dirs, files, stats) and hitting one sets a flag on the
//     result instead of throwing — a truncated walk is still an honest walk (counts are floors);
//   * a directory that could not be listed is COUNTED (unreadableDirs), never silently skipped:
//     every absence inside it is UNKNOWN, and records condition absence claims on that counter;
//   * the signal is checked before every directory, so a cancelled question costs at most one
//     listing;
//   * nothing is ever written: the only fs calls are listDir and lstat, both injected.

import { classifyRootFile } from './classify'
import type { GameFileFormat, RootState, WalkedFile, WalkResult } from './types'

export interface WalkEntry {
  name: string
  kind: 'file' | 'directory' | 'symlink' | 'other'
}

/** One lstat answer: the kind the LINK itself is, plus its own size/mtime. Null = missing. */
export interface LstatResult {
  kind: 'file' | 'directory' | 'symlink' | 'other'
  size: number
  mtimeMs: number
}

/** The two fs calls the walk makes; injected so tests run the whole thing against a fake tree. */
export interface FsDeps {
  listDir(path: string): Promise<WalkEntry[]>
  /** lstat, NEVER stat (rework item 3): a path swapped for a symlink is skipped, not followed. */
  lstat(path: string): Promise<LstatResult | null>
}

export interface WalkBudget {
  /** Deepest directory LEVEL to list. Root is level 0; a dir deeper than this is not listed. */
  maxDepth: number
  maxDirs: number
  maxFiles: number
  /** Freshness stats are the expensive call, so they get their own, smaller cap. */
  maxStats: number
}

export const DEFAULT_WALK_BUDGET: WalkBudget = {
  maxDepth: 3,
  maxDirs: 300,
  maxFiles: 25_000,
  maxStats: 4_000
}

export interface WalkOptions {
  root: string
  /** The directory name that marks a character-log context (the game spells it 'Logs'). */
  logsDirName: string
  /** The directory name that marks a map context ('maps', the Maps pack root). */
  mapsDirName: string
  deps: FsDeps
  budget: WalkBudget
  signal: AbortSignal
}

interface PendingDir {
  path: string
  depth: number
  rel: string
}

interface WalkState {
  opts: WalkOptions
  result: WalkResult
  statsUsed: number
  rootListed: boolean
  /** Set when a budget cap ended the walk; the loop condition reads it. */
  stopped: boolean
}

function emptyCounts(): Record<GameFileFormat, number> {
  return { characterLog: 0, map: 0, outputDump: 0, ini: 0, clientData: 0, other: 0 }
}

function joinPath(parent: string, name: string): string {
  return parent === '' ? name : `${parent}/${name}`
}

function topSegment(rel: string): string | null {
  const seg = rel.split('/')[0]
  return seg === '' ? null : seg.toLowerCase()
}

function isSameName(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase()
}

/** A directory listing that failed for ANY reason is a skip, not a crash — except at the root. */
async function listDirSafe(deps: FsDeps, path: string): Promise<WalkEntry[] | null> {
  try {
    return await deps.listDir(path)
  } catch {
    return null
  }
}

async function lstatSafe(deps: FsDeps, path: string): Promise<LstatResult | null> {
  try {
    return await deps.lstat(path)
  } catch {
    return null
  }
}

/**
 * The root probe (item 3): null when the root is a directory the walk may commit to, otherwise
 * the refusal state. Extracted so the walk loop stays inside the complexity ceiling.
 */
async function rootRefusal(deps: FsDeps, root: string): Promise<RootState | null> {
  const probe = await lstatSafe(deps, root)
  if (probe === null) return 'missing'
  if (probe.kind === 'directory') return null
  return probe.kind === 'symlink' ? 'symlink' : 'not-directory'
}

function fileContext(pending: PendingDir, opts: WalkOptions): { logsDir: boolean; mapsDir: boolean } {
  const top = topSegment(pending.rel)
  return {
    logsDir: top !== null && isSameName(top, opts.logsDirName),
    mapsDir: top !== null && isSameName(top, opts.mapsDirName)
  }
}

/**
 * Process one FILE entry. Returns false when the file cap ended the walk.
 *
 * EXISTENCE IS INDEPENDENT OF FRESHNESS (rework item 2): when the stat budget is exhausted the
 * file is still LISTED with null size/mtime — unknown dates, never a missing file. And the
 * listing-time kind is re-checked with lstat before the file is counted: a path swapped for a
 * symlink between listing and here is skipped whole (rework item 3), because the listing is a
 * claim about the past and the lstat is the truth now.
 */
async function processFile(
  state: WalkState,
  pending: PendingDir,
  entry: WalkEntry
): Promise<boolean> {
  const { opts, result } = state
  result.filesVisited += 1
  if (result.filesVisited > opts.budget.maxFiles) {
    result.truncated = true
    return false
  }
  const rel = joinPath(pending.rel, entry.name)
  const format = classifyRootFile(entry.name, fileContext(pending, opts))
  if (format === 'other') {
    result.counts[format] += 1
    return true // counted, never listed, never stat'd
  }
  if (state.statsUsed >= opts.budget.maxStats) {
    result.freshnessTruncated = true
    result.counts[format] += 1
    result.files.push({ relPath: rel, format, size: null, mtimeMs: null })
    return true
  }
  state.statsUsed += 1
  const st = await opts.deps.lstat(joinPath(pending.path, entry.name))
  if (st?.kind !== 'file') return true // swapped or vanished: skipped whole
  result.counts[format] += 1
  result.files.push({ relPath: rel, format, size: st.size, mtimeMs: st.mtimeMs })
  return true
}

/** Process one DIRECTORY entry: mark the logs dir, or push it when budget allows. */
function processDir(state: WalkState, stack: PendingDir[], pending: PendingDir, entry: WalkEntry): void {
  const { opts, result } = state
  const nextDepth = pending.depth + 1
  if (nextDepth === 1 && isSameName(entry.name, opts.logsDirName)) result.logsDirSeen = true
  if (nextDepth > opts.budget.maxDepth) {
    result.truncated = true
    return
  }
  if (stack.length >= opts.budget.maxDirs) {
    result.truncated = true
    return
  }
  stack.push({ path: joinPath(pending.path, entry.name), depth: nextDepth, rel: joinPath(pending.rel, entry.name) })
}

/** Process one directory's entries. Returns false when the file cap ended the walk. */
async function visitEntries(
  state: WalkState,
  stack: PendingDir[],
  pending: PendingDir,
  entries: WalkEntry[]
): Promise<boolean> {
  for (const entry of entries) {
    // Symlinks AND junctions are skipped whole: never listed, never stat'd, never descended.
    if (entry.kind === 'symlink' || entry.kind === 'other') continue
    if (entry.kind === 'directory') {
      processDir(state, stack, pending, entry)
      continue
    }
    const keepGoing = await processFile(state, pending, entry)
    if (!keepGoing) return false
  }
  return true
}

/**
 * True when a pending directory may be listed. The root always may (its probe happened before
 * the walk); a deeper dir only when its lstat STILL says directory — a swap between listing and
 * descent is a counted skip, because what is inside it is UNKNOWN, not absent (items 2 and 3).
 */
async function dirMayBeListed(deps: FsDeps, pending: PendingDir): Promise<boolean> {
  if (pending.depth === 0) return true
  const probe = await lstatSafe(deps, pending.path)
  return probe?.kind === 'directory'
}

export async function boundedWalk(opts: WalkOptions): Promise<WalkResult> {
  opts.signal.throwIfAborted()
  const state: WalkState = {
    opts,
    result: {
      rootAvailable: false,
      rootState: 'missing',
      logsDirSeen: false,
      counts: emptyCounts(),
      files: [],
      dirsVisited: 0,
      filesVisited: 0,
      unreadableDirs: 0,
      truncated: false,
      freshnessTruncated: false
    },
    statsUsed: 0,
    rootListed: false,
    stopped: false
  }
  // ROOT TRUST: probe the root before committing to it. A symlink/junction root or a root that
  // is not a directory is an explicit refusal — this lane never follows its way out (item 3).
  const refusal = await rootRefusal(opts.deps, opts.root)
  if (refusal !== null) {
    state.result.rootState = refusal
    return state.result
  }
  const stack: PendingDir[] = [{ path: opts.root, depth: 0, rel: '' }]
  while (stack.length > 0 && !state.stopped) {
    opts.signal.throwIfAborted()
    if (state.result.dirsVisited >= opts.budget.maxDirs) {
      state.result.truncated = true
      break
    }
    const pending = stack.shift()
    if (pending === undefined) break
    if (!(await dirMayBeListed(opts.deps, pending))) {
      state.result.unreadableDirs += 1
      continue
    }
    const entries = await listDirSafe(opts.deps, pending.path)
    if (entries === null) {
      // The root being unreadable IS the answer (no install visible); a deeper failure is a
      // counted skip, so absence claims inside it stay UNKNOWN instead of falsely complete.
      if (pending.depth === 0) {
        state.result.rootState = 'unreadable'
        return state.result
      }
      state.result.unreadableDirs += 1
      continue
    }
    if (!state.rootListed) {
      state.rootListed = true
      state.result.rootAvailable = true
      state.result.rootState = 'ok'
    }
    state.result.dirsVisited += 1
    const keepGoing = await visitEntries(state, stack, pending, entries)
    if (!keepGoing) state.stopped = true
  }
  return state.result
}

/** The tracked files of one format, newest-stat'd first (null mtimes sort last). */
export function filesOfFormat(walk: WalkResult, format: GameFileFormat): WalkedFile[] {
  return walk.files
    .filter((f) => f.format === format)
    .sort((a, b) => (b.mtimeMs ?? -1) - (a.mtimeMs ?? -1))
}