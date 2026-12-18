// sources.ts — WHICH files this lane may read, and why each one is safe to open. PURE except
// for the injected fs hooks; no Electron, no store.
//
// Two scope laws, both enforced HERE and nowhere else:
//
//  1. EXACT CHARACTER + SERVER. Only files named `eqlog_<Name>_<server>...` for the active
//     character are sources, matched case-insensitively against the resolver's own
//     CharacterRef. Another character's log is not "another lane's problem": it is never
//     opened, never stat'd, never indexed.
//
//  2. NOTHING LEAVES THE LOGS DIRECTORY. Names come from a readdir, are re-checked for path
//     separators and `..`, symlinked entries are skipped (never followed), and every candidate
//     is verified — AFTER symlink resolution — to sit under the resolved logs directory.
//
// Accept exact copies and explicit calendar suffixes, not arbitrary prefix matches:
// "freeport2" and "freeport_east" are not "freeport".

import type { ArchiveSource, SourceListing } from './types'

/**
 * Characters that can never appear in a game-written log name, plus the traversal
 * spelling. A code-point scan, not a regex: control characters written into a pattern
 * are exactly what `no-control-regex` exists to catch, and the loop states the same
 * check in the open.
 */
function isUnsafeName(name: string): boolean {
  if (name.includes('..')) return true
  for (let i = 0; i < name.length; i += 1) {
    const c = name.charCodeAt(i)
    if (c === 0x5c || c === 0x2f || c <= 0x1f) return true
  }
  return false
}

/**
 * Build the exact-prefix matcher for one character. Returns null when the character identity
 * is unusable (empty name/server) — a resolver that cannot name the character gets no sources
 * rather than a looser match.
 */
export function characterPrefix(name: string, server: string): string | null {
  const n = name.trim()
  const s = server.trim()
  if (n.length === 0 || s.length === 0) return null
  return `eqlog_${n}_${s}`.toLowerCase()
}

/** Is this file name one of the character's logs (live or archived), safely spelled? */
export function isCharacterLogFile(fileName: string, prefix: string): boolean {
  if (isUnsafeName(fileName)) return false
  const lower = fileName.toLowerCase()
  if (!lower.startsWith(prefix)) return false
  const suffix = lower.slice(prefix.length)
  if (suffix === '.txt' || suffix === '.log') return true
  const date = /^_(20\d\d)-(0[1-9]|1[0-2])(?:-(\d\d))?\.(?:txt|log)$/.exec(suffix)
  if (!date) return false
  if (date[3] === undefined) return true
  const day = Number(date[3])
  return day >= 1 && day <= new Date(Date.UTC(Number(date[1]), Number(date[2]), 0)).getUTCDate()
}

export interface DirEntry {
  name: string
  isFile: boolean
  isSymlink: boolean
  isDirectory: boolean
}

export interface SourceFs {
  /** Directory entries of one directory; null when the directory cannot be read. */
  listDir(path: string): Promise<DirEntry[] | null>
  /** Resolve symlinks to the real path; the containment check runs on the result. */
  realpath(path: string): Promise<string>
}

/** Containment check on RESOLVED paths, segment-aware: `/a/logs-evil` is not under `/a/logs`. */
function isUnder(candidate: string, root: string): boolean {
  const normRoot = root.replace(/[\\/]+$/, '')
  if (candidate === normRoot) return false
  return candidate.startsWith(`${normRoot}/`) || candidate.startsWith(`${normRoot}\\`)
}

function joinUnder(root: string, name: string): string {
  return `${root.replace(/[\\/]+$/, '')}/${name}`
}

/**
 * A source key is stable across launches for the same file and never contains another
 * character's name: 'live' for the exact log, otherwise the (safe, prefix-checked) LEAF
 * file name — an archive-dir candidate carries its 'archive/' join in the key's role
 * prefix, never in the path fragment.
 */
function sourceKey(fileName: string, role: ArchiveSource['role']): string {
  if (role === 'live') return 'live'
  const leaf = fileName.slice(fileName.lastIndexOf('/') + 1)
  return `${role === 'archiveDir' ? 'arc' : 'sib'}:${leaf.toLowerCase()}`
}

/** One candidate file name with the role it will play, before path resolution. */
interface Candidate {
  name: string
  role: ArchiveSource['role']
}

/** The shared inputs of every scan helper below. */
interface ScanContext {
  fs: SourceFs
  logsDir: string
  prefix: string
  liveName: string
}

/**
 * The `archive` subdirectory holds sealed copies (logArchive/history.ts convention).
 * Symlinked entries are skipped, never followed — even when their names match.
 */
async function scanArchiveDir(
  ctx: ScanContext, dir: string
): Promise<{ candidates: Candidate[]; skipped: number }> {
  const found: Candidate[] = []
  let skipped = 0
  const sub = await ctx.fs.listDir(joinUnder(ctx.logsDir, dir))
  if (sub === null) return { candidates: found, skipped }
  for (const subEntry of sub) {
    if (subEntry.isSymlink) {
      if (isCharacterLogFile(subEntry.name, ctx.prefix)) skipped += 1
      continue
    }
    if (subEntry.isFile && isCharacterLogFile(subEntry.name, ctx.prefix)) {
      found.push({ name: `${dir}/${subEntry.name}`, role: 'archiveDir' })
    }
  }
  return { candidates: found, skipped }
}

/** Gather every candidate the directory listing offers: live, siblings, archive-dir copies. */
async function collectCandidates(
  ctx: ScanContext,
  entries: DirEntry[]
): Promise<{ candidates: Candidate[]; skipped: number }> {
  const candidates: Candidate[] = []
  let skipped = 0
  for (const entry of entries) {
    if (entry.isSymlink) {
      // A symlinked entry is skipped, never followed — even when its name matches.
      if (entry.name.toLowerCase().startsWith(ctx.prefix)) skipped += 1
      continue
    }
    if (entry.isDirectory) {
      // The `archive` subdirectory holds sealed copies (logArchive/history.ts convention).
      if (entry.name.toLowerCase() !== 'archive') continue
      const scanned = await scanArchiveDir(ctx, entry.name)
      skipped += scanned.skipped
      candidates.push(...scanned.candidates)
      continue
    }
    if (!entry.isFile || !isCharacterLogFile(entry.name, ctx.prefix)) continue
    candidates.push({
      name: entry.name,
      role: entry.name.toLowerCase() === ctx.liveName ? 'live' : 'sibling'
    })
  }
  return { candidates, skipped }
}

/**
 * Resolve one candidate to its real path and prove it stays under the resolved logs
 * directory — the traversal tripwire. Null means the candidate is skipped.
 */
async function resolveCandidate(
  ctx: ScanContext,
  realLogsDir: string,
  candidate: Candidate
): Promise<ArchiveSource | null> {
  const path = joinUnder(ctx.logsDir, candidate.name)
  let real: string
  try {
    real = await ctx.fs.realpath(path)
  } catch {
    return null
  }
  if (!isUnder(real, realLogsDir)) return null
  return { key: sourceKey(candidate.name, candidate.role), path: real, role: candidate.role }
}

/**
 * Enumerate the character's sources under `logsDir`: the live log first, then name-sorted
 * sealed copies beside it, then name-sorted copies under the `archive` subdirectory (the
 * repo's verified sealed-copy location). Deterministic order — a resumed scan must read the
 * same sources in the same order to make cursor keys meaningful.
 */
export async function listCharacterSources(
  logsDir: string,
  character: { name: string; server: string },
  fs: SourceFs
): Promise<SourceListing> {
  const prefix = characterPrefix(character.name, character.server)
  const listing: SourceListing = { sources: [], skipped: 0 }
  if (prefix === null) return listing
  let realLogsDir: string
  try {
    realLogsDir = await fs.realpath(logsDir)
  } catch {
    return listing
  }
  const entries = await fs.listDir(logsDir)
  if (entries === null) return listing
  const ctx: ScanContext = { fs, logsDir, prefix, liveName: `${prefix}.txt` }
  const collected = await collectCandidates(ctx, entries)
  listing.skipped = collected.skipped
  // Live first, then siblings, then archive-dir copies; each group name-sorted for
  // stability. Codepoint order, NOT locale order: the cursor keys depend on a sort that
  // means the same thing on every machine.
  const order: Record<ArchiveSource['role'], number> = { live: 0, sibling: 1, archiveDir: 2 }
  collected.candidates.sort((a, b) =>
    order[a.role] - order[b.role] ||
    (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : a.name.toLowerCase() > b.name.toLowerCase() ? 1 : 0)
  )
  for (const candidate of collected.candidates) {
    const source = await resolveCandidate(ctx, realLogsDir, candidate)
    if (source === null) {
      listing.skipped += 1
      continue
    }
    listing.sources.push(source)
  }
  return listing
}
