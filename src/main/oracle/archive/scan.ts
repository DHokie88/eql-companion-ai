// scan.ts — the incremental, cancellable scanner. Async I/O everywhere, a yield between
// chunks, and the cursor persisted at every LINE boundary: a cancelled scan resumes to the
// byte, and nothing here blocks the event loop for longer than one chunk's parse.
//
// Recovery laws (the card's rotate/truncate/rewrite):
//   * TRUNCATE/ROTATE — the file is smaller than the cursor offset: the cursor is dead.
//     resetSource() drops the source's facts and the rescan rebuilds from line 1.
//   * REWRITE — the head bytes changed under the same name: same recovery, same reason.
//     Stale facts from the old content can never survive next to fresh ones.
//   * MOVE — the resolved path changed under the same source key: same recovery.
//
// EOF rule:
//   * A trailing partial line at EOF is NEVER consumed (it may be mid-write); the last
//     line of a file that does not end in a newline stays unindexed until the file grows.

import { open, stat as statPath, type FileHandle } from 'node:fs/promises'
import { createFactExtractor, type FactExtractor } from './facts'
import { listCharacterSources, type SourceFs } from './sources'
import { cursorKey, headHashOf, pathHashOf, type ArchiveStore } from './store'
import type { ArchiveFact, ArchiveSource, ScanResult, SourceCursor } from './types'

export const SCAN_CHUNK_BYTES = 256 * 1024
export const HEAD_BYTES = 4096
/** A "line" larger than this is not a game log line; the guard bounds memory. */
export const MAX_PENDING_BYTES = 4 * 1024 * 1024

export interface ScanOptions {
  store: ArchiveStore
  installId: string
  charId: string
  source: ArchiveSource
  signal: AbortSignal
  now: number
  chunkBytes?: number
  yieldFn?: () => Promise<void> | void
}

const defaultYield = async (): Promise<void> => {
  await new Promise((resolve) => setImmediate(resolve))
}

function missingResult(key: string): ScanResult {
  return { key, scannedBytes: 0, factsAdded: 0, completed: true, reset: false, missing: true }
}

/** The mutable per-source scan run: cursor position, line counter, in-memory tail. */
interface ScanRun {
  offset: number
  lineNo: number
  factCount: number
  pending: Buffer
  reset: boolean
}

interface ScanContext {
  opts: ScanOptions
  key: string
  pathHash: string
  head: Buffer
  size: number
  extractor: FactExtractor
}

/** Decide resume-vs-rebuild from the stored cursor and the file's current identity. */
function initialRun(store: ArchiveStore, ctx: ScanContext, existing: SourceCursor | null): ScanRun {
  if (existing === null) {
    return { offset: 0, lineNo: 0, factCount: 0, pending: Buffer.alloc(0), reset: false }
  }
  const stale =
    existing.pathHash !== ctx.pathHash ||
    existing.headHash !== headHashOf(ctx.head.subarray(0, Math.min(existing.offset, HEAD_BYTES))) ||
    ctx.size < existing.offset
  if (stale) {
    // Truncate, rewrite or move: the source's old facts are dead weight and possibly
    // wrong — drop them, then rebuild from line 1. Dedupe keeps overlaps honest.
    store.resetSource(ctx.opts.installId, ctx.opts.charId, ctx.opts.source.key)
    return { offset: 0, lineNo: 0, factCount: 0, pending: Buffer.alloc(0), reset: true }
  }
  ctx.extractor = createFactExtractor(store.lastZone(existing))
  return {
    offset: existing.offset,
    lineNo: existing.lineNo,
    factCount: existing.factCount,
    pending: Buffer.alloc(0),
    reset: false
  }
}

function persistCursor(run: ScanRun, ctx: ScanContext): void {
  ctx.opts.store.saveCursor({
    key: ctx.key,
    installId: ctx.opts.installId,
    charId: ctx.opts.charId,
    sourceKey: ctx.opts.source.key,
    pathHash: ctx.pathHash,
    headHash: headHashOf(ctx.head.subarray(0, Math.min(run.offset, HEAD_BYTES))),
    size: ctx.size,
    offset: run.offset,
    lineNo: run.lineNo,
    factCount: run.factCount,
    updatedAt: ctx.opts.now
  }, ctx.opts.now)
}

/**
 * Process ONE chunk: join the in-memory tail, split at the last newline, feed the complete
 * lines to the extractor, file the batch, persist the cursor at the line boundary. The tail
 * after the last newline stays in memory — never persisted, never double-read.
 */
function processChunk(run: ScanRun, chunk: Buffer, ctx: ScanContext): number {
  const combined = run.pending.length === 0 ? chunk : Buffer.concat([run.pending, chunk])
  const lastNl = combined.lastIndexOf(0x0a)
  if (lastNl < 0) {
    run.pending = Buffer.from(combined)
    // A pathological multi-megabyte "line" is not a game log line; drop it and keep scanning.
    if (run.pending.length > MAX_PENDING_BYTES) run.pending = Buffer.alloc(0)
    return 0
  }
  const complete = combined.subarray(0, lastNl)
  run.pending = Buffer.from(combined.subarray(lastNl + 1))
  run.offset += lastNl + 1
  const rows: { lineNo: number; fact: ArchiveFact }[] = []
  const parts = complete.toString('utf8').split('\n')
  // `complete` STOPS BEFORE the last newline, so every split element is a real line —
  // there is no trailing-empty artifact to skip. A blank element is a blank line: it
  // still consumes a line number (physical identity), it just mints no fact.
  for (const part of parts) {
    run.lineNo += 1
    const line = part.endsWith('\r') ? part.slice(0, -1) : part
    if (line.length === 0) continue
    const fact = ctx.extractor.push(line)
    if (fact !== null) rows.push({ lineNo: run.lineNo, fact })
  }
  ctx.opts.store.transaction(() => {
    run.factCount += ctx.opts.store.insertFacts(
      ctx.opts.installId, ctx.opts.charId, ctx.opts.source.key, rows
    )
    persistCursor(run, ctx)
  })
  return lastNl + 1
}

/** Scan ONE source incrementally. The cursor is persisted at every line boundary. */
export async function scanSource(opts: ScanOptions): Promise<ScanResult> {
  const chunkBytes = opts.chunkBytes ?? SCAN_CHUNK_BYTES
  const yieldFn = opts.yieldFn ?? defaultYield
  let fh: FileHandle
  try {
    const st = await statPath(opts.source.path)
    if (!st.isFile()) return missingResult(opts.source.key)
    fh = await open(opts.source.path, 'r')
  } catch {
    // A source that cannot be opened is a stated gap, never a crash.
    return missingResult(opts.source.key)
  }
  try {
    const st = await fh.stat()
    const size = st.size
    const key = cursorKey(opts.installId, opts.charId, opts.source.key)
    const existing = opts.store.getCursor(key)
    // The head sample is sized by the CURSOR, not by today: a file that GREW must
    // keep hashing the same first bytes, or every append would look like a rewrite.
    // The stored size is the sample size from the last scan, so it stays stable
    // across appends; a rewrite under the same name changes those bytes and trips.
    // The head buffer covers the whole possible window; the fingerprint window is
    // pinned to the committed offset, so a partial tail or an append beyond it is
    // never a rewrite - only changed committed bytes are.
    const head = Buffer.alloc(Math.min(HEAD_BYTES, size))
    if (head.length > 0) await fh.read(head, 0, head.length, 0)
    const ctx: ScanContext = {
      opts,
      key,
      pathHash: pathHashOf(opts.source.path),
      head,
      size,
      extractor: createFactExtractor()
    }
    const run = initialRun(opts.store, ctx, existing)
    let scanned = 0
    const startFactCount = run.factCount
    let completed = true
    const buf = Buffer.allocUnsafe(chunkBytes)
    // readPos is the FILE position (advances by bytes read); run.offset is the CURSOR
    // (advances only to line boundaries). They differ by the in-memory tail, and conflating
    // them would re-read the tail's bytes on the next chunk.
    let readPos = run.offset
    for (;;) {
      if (opts.signal.aborted) {
        // The cursor already holds the last persisted line boundary — resume is exact.
        completed = false
        break
      }
      const { bytesRead } = await fh.read(buf, 0, chunkBytes, readPos)
      if (bytesRead === 0) break
      readPos += bytesRead
      scanned += processChunk(run, buf.subarray(0, bytesRead), ctx)
      await yieldFn()
    }
    return {
      key: opts.source.key,
      scannedBytes: scanned,
      factsAdded: run.factCount - startFactCount,
      completed,
      reset: run.reset
    }
  } finally {
    await fh.close()
  }
}

export interface IndexRunOptions {
  store: ArchiveStore
  installId: string
  charId: string
  logsDir: string
  character: { name: string; server: string }
  /** The fs hooks for source listing — injected so tests never touch a real install. */
  fs: SourceFs
  signal: AbortSignal
  now: number
  chunkBytes?: number
  yieldFn?: () => Promise<void> | void
}

export interface IndexRun {
  outcomes: ScanResult[]
  skipped: number
  aborted: boolean
}

/**
 * Index every source of ONE character, in the deterministic order listCharacterSources
 * guarantees. Stops at the first abort with the cursors exact — the next pass resumes.
 */
export async function indexCharacter(opts: IndexRunOptions): Promise<IndexRun> {
  const listing = await listCharacterSources(opts.logsDir, opts.character, opts.fs)
  const outcomes: ScanResult[] = []
  let aborted = false
  for (const source of listing.sources) {
    if (opts.signal.aborted) {
      aborted = true
      break
    }
    const outcome = await scanSource({
      store: opts.store,
      installId: opts.installId,
      charId: opts.charId,
      source,
      signal: opts.signal,
      now: opts.now,
      chunkBytes: opts.chunkBytes,
      yieldFn: opts.yieldFn
    })
    outcomes.push(outcome)
    if (!outcome.completed) {
      aborted = true
      break
    }
  }
  return { outcomes, skipped: listing.skipped, aborted }
}
