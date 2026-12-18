// index.ts — THE LIVE BINDING (Ask-data E). The only file in this directory that touches a real
// disk, the store, or Electron-adjacent config; everything below it is pure and injected.
//
// TWO EXPORTS, per the task:
//   gameFileEvidence(question, signal) — relevance-gated: an irrelevant question returns [] before
//     a single fs call, which is what keeps the lane cheap inside a multi-source ask.
//   coverage(signal) — the bounded inventory summary: what is visible, what was counted, which
//     readers are supported, and the gaps.
//
// READ-ONLY, ALWAYS: listDir/lstat/read only, never a write; the game log files are never read
// (counts and dates only). The parses are bounded: the achievements dump through the existing
// strict reader, and the verified family readers (verifiedDumps.ts) — every read size-capped.
//
// SAFE READS (rework item 3): the walk uses lstat, never stat, and probes the root before it
// commits (a symlink/junction root is refused, not followed); readDumpText lstats first, opens
// with O_NOFOLLOW where the platform has it, and fstats the OPENED HANDLE before reading, so a
// path swapped for a link is refused instead of followed. Symlinks and NTFS junctions are skipped
// by the walk (libuv reports junctions as symlinks, so one check covers both).
//
// IDENTITY (rework item 1): the ONE active-character resolver (log/config) is the only identity
// source; its not-a-name fallback answers null, and the lane then returns NO character-specific
// results (inventory.ts states 'unverified' and reads nothing).
//
// The root and the Logs directory come from the ONE resolver (log/config), never hardcoded, so the
// Settings override and auto-discovery apply here exactly as they do to log tailing.

import { constants } from 'node:fs'
import { lstat as lstatFile, open, readdir } from 'node:fs/promises'
import { basename } from 'node:path'
import { MAPS_SUBDIR } from '../../maps/packs'
import { effectiveEqRoot, eqLogsDir } from '../../log/config'
import { getActiveCharacter } from '../../session'
import type { GameEvidenceRecord, GameFileCoverage } from './types'
import { verifiedIdentity } from './identity'
import { collectGameFileInventory, type InventoryDeps } from './inventory'
import { coverageReport, evidenceRecords } from './records'
import { isGameFileQuestion } from './relevance'
import type { LstatResult, WalkEntry } from './walk'

/**
 * A dump larger than this is not read: the verified achievements fixture is ~64 KB and every
 * verified family sample is small, and a size cap is the difference between "bounded read" and
 * "whatever the disk holds". The cap is enforced on the bytes ACTUALLY read, not just on the
 * stat, so a file that grows under the reader still cannot pull an unbounded one.
 */
const DUMP_CAP_BYTES = 4 * 1024 * 1024

function lstatKindOf(st: { isSymbolicLink(): boolean; isDirectory(): boolean; isFile(): boolean }): LstatResult['kind'] {
  if (st.isSymbolicLink()) return 'symlink'
  if (st.isDirectory()) return 'directory'
  if (st.isFile()) return 'file'
  return 'other'
}

const realDeps: InventoryDeps = {
  async listDir(path: string): Promise<WalkEntry[]> {
    const entries = await readdir(path, { withFileTypes: true })
    return entries.map((dirent) => ({
      name: dirent.name,
      kind: dirent.isSymbolicLink()
        ? 'symlink'
        : dirent.isDirectory()
          ? 'directory'
          : dirent.isFile()
            ? 'file'
            : 'other'
    }))
  },
  async lstat(path: string): Promise<LstatResult | null> {
    try {
      // lstat, NEVER stat (rework item 3): the answer describes the path itself, so a symlink
      // swapped in after the listing is seen as a symlink and skipped, not followed.
      const st = await lstatFile(path)
      return { kind: lstatKindOf(st), size: st.size, mtimeMs: st.mtimeMs }
    } catch {
      // A file EQ replaced or removed between listing and lstat is a skip, not an error.
      return null
    }
  },
  async readDumpText(path: string): Promise<string | null> {
    try {
      const pre = await lstatFile(path)
      if (!pre.isFile() || pre.size > DUMP_CAP_BYTES) return null
      // O_NOFOLLOW where the platform has it (POSIX): the open itself refuses a symlink at the
      // final component. Windows gets the lstat gate plus the handle fstat below.
      const flags =
        process.platform === 'win32' ? constants.O_RDONLY : constants.O_RDONLY | constants.O_NOFOLLOW
      const handle = await open(path, flags)
      try {
        // fstat ON THE HANDLE: the kind and size of the file that was actually opened, immune
        // to a path swap between open and read.
        const st = await handle.stat()
        if (!st.isFile() || st.size > DUMP_CAP_BYTES) return null
        const buf = Buffer.alloc(DUMP_CAP_BYTES + 1)
        const { bytesRead } = await handle.read(buf, 0, buf.length, 0)
        if (bytesRead > DUMP_CAP_BYTES) return null
        return buf.subarray(0, bytesRead).toString('utf8')
      } finally {
        await handle.close()
      }
    } catch {
      return null
    }
  }
}

async function collect(signal: AbortSignal) {
  signal.throwIfAborted()
  // The resolver's not-a-name fallback (and any empty half) answers null: without a verified
  // identity the lane returns NO character-specific results (rework item 1). The resolver is a
  // bounded readdir + per-log stat of the Logs directory, run once per question after the gate.
  const identity = verifiedIdentity(getActiveCharacter())
  return collectGameFileInventory({
    root: effectiveEqRoot(),
    logsDirName: basename(eqLogsDir()) || 'Logs',
    mapsDirName: MAPS_SUBDIR,
    deps: realDeps,
    identity,
    signal
  })
}

/** Evidence records for a game-file question; [] for anything else, before any fs call. */
export async function gameFileEvidence(
  question: string,
  signal: AbortSignal
): Promise<GameEvidenceRecord[]> {
  if (!isGameFileQuestion(question)) return []
  signal.throwIfAborted()
  const inventory = await collect(signal)
  return evidenceRecords({ inventory, nowIso: new Date().toISOString() })
}

/** The bounded coverage summary: visibility, counts, reader support, gaps. */
export async function coverage(signal: AbortSignal): Promise<GameFileCoverage> {
  signal.throwIfAborted()
  const inventory = await collect(signal)
  return coverageReport({ inventory, nowIso: new Date().toISOString() })
}