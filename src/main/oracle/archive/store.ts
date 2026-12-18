// store.ts — the persistent cursor + fact index under userData/oracle (node:sqlite).
//
// ONE database per install (the path is handed in by the live binding, which resolves
// userData); every row is keyed by (install_id, char_id) so a second character or a second
// install sharing the file can never read another's cursors or facts.
//
// WHAT IS PERSISTED — and what is NOT, structurally:
//   * cursors: one row per source file (scan offset at the last LINE boundary, line number,
//     size, path hash, head hash). Enough to resume, and to detect rotate/truncate/rewrite.
//   * facts: whitelisted typed gameplay facts ONLY (kill/loot/zone — see facts.ts). No raw
//     line, no chat, no stamp text: the extractor mints typed fields and this store never
//     sees a line. A column that could carry one does not exist.
//
// Identity and recovery:
//   * A fact row is identified by (install, char, source, line_no) — physical line identity
//     within its source, so an interrupted/resumed scan can never double-file a line.
//   * Overlap between sources (a sealed copy of a range the live log still holds) is
//     collapsed AT AGGREGATION by fact identity (ts, kind, name, zone, amount) in query.ts —
//     identical lines across sources are the same event; the store stays per-source exact.
//   * Rewrite/rotate/truncate recovery: when the scanner detects the file no longer matches
//     its cursor (size shrank, head bytes changed, path moved), it calls resetSource() —
//     the source's facts are deleted and the rescan starts at line 1. Stale facts from a
//     rewritten file can therefore never survive next to fresh ones.

import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync } from 'node:fs'
import { dirname, join, parse, resolve, sep } from 'node:path'
import { DatabaseSync, type StatementSync } from 'node:sqlite'
import type { ArchiveFact, SourceCursor } from './types'

export const ARCHIVE_SCHEMA_VERSION = 1

export const ARCHIVE_SCHEMA = `
CREATE TABLE IF NOT EXISTS cursors (
  key TEXT PRIMARY KEY,
  install_id TEXT NOT NULL,
  char_id TEXT NOT NULL,
  source_key TEXT NOT NULL,
  path_hash TEXT NOT NULL,
  head_hash TEXT NOT NULL,
  size INTEGER NOT NULL,
  offset INTEGER NOT NULL,
  line_no INTEGER NOT NULL,
  fact_count INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS cursors_char ON cursors(char_id);
CREATE TABLE IF NOT EXISTS facts (
  install_id TEXT NOT NULL,
  char_id TEXT NOT NULL,
  source_key TEXT NOT NULL,
  line_no INTEGER NOT NULL,
  ts INTEGER NOT NULL,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  zone TEXT,
  amount INTEGER,
  UNIQUE(install_id, char_id, source_key, line_no)
);
CREATE INDEX IF NOT EXISTS facts_scope_ts ON facts(install_id, char_id, ts);
CREATE INDEX IF NOT EXISTS facts_scope_kind ON facts(install_id, char_id, kind, ts);
PRAGMA user_version=${ARCHIVE_SCHEMA_VERSION};
`

/** Stable per-install id: the normalized logs dir, hashed. An install that moves gets a new id. */
export function archiveInstallId(logsDir: string): string {
  const normalized = logsDir.replace(/[\\/]+$/, '').replace(/\\/g, '/')
  const key = process.platform === 'win32' ? normalized.toLowerCase() : normalized
  return `inst-${createHash('sha256').update(key).digest('hex').slice(0, 16)}`
}

export function cursorKey(installId: string, charId: string, sourceKey: string): string {
  return `${installId}:${charId}:${sourceKey}`
}

export function pathHashOf(path: string): string {
  return createHash('sha256').update(path).digest('hex').slice(0, 16)
}

export function headHashOf(head: Uint8Array): string {
  return createHash('sha256').update(head).digest('hex').slice(0, 16)
}

interface CursorRow {
  key: string
  install_id: string
  char_id: string
  source_key: string
  path_hash: string
  head_hash: string
  size: number
  offset: number
  line_no: number
  fact_count: number
  updated_at: number
}

function rowToCursor(row: CursorRow): SourceCursor {
  return {
    key: row.key,
    installId: row.install_id,
    charId: row.char_id,
    sourceKey: row.source_key,
    pathHash: row.path_hash,
    headHash: row.head_hash,
    size: row.size,
    offset: row.offset,
    lineNo: row.line_no,
    factCount: row.fact_count,
    updatedAt: row.updated_at
  }
}

export interface ArchiveScope {
  installId: string
  charId: string
}

export interface FactQuery extends ArchiveScope {
  fromTs?: number
  toTs?: number
  kinds?: readonly ArchiveFact['kind'][]
  /** Row cap; the caller states coverage honestly when it bites. */
  limit?: number
}

export interface FactRow extends ArchiveFact {
  sourceKey: string
  lineNo: number
}

// Check in the worker at open time, not when main queues the job. A junction
// must never be followed, including by directory creation on first startup.
function guardArchiveStorage(databasePath: string): void {
  if (databasePath !== resolve(databasePath)) throw new Error('Unsafe Oracle archive path.')
  const dir = dirname(databasePath)
  let folder = parse(dir).root
  for (const part of dir.slice(folder.length).split(sep)) {
    folder = join(folder, part)
    const st = lstatSync(folder, { throwIfNoEntry: false })
    if (!st) mkdirSync(folder, { recursive: true })
    if (!(st ?? lstatSync(folder)).isDirectory()) throw new Error('Unsafe Oracle archive directory.')
  }
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    const st = lstatSync(databasePath + suffix, { throwIfNoEntry: false })
    if (st && (!st.isFile() || st.nlink !== 1)) throw new Error('Unsafe Oracle archive database.')
  }
}

export class ArchiveStore {
  readonly db: DatabaseSync
  private readonly statements = new Map<string, StatementSync>()

  constructor(readonly databasePath: string) {
    guardArchiveStorage(databasePath)
    this.db = new DatabaseSync(databasePath)
    this.db.exec('PRAGMA busy_timeout=5000;')
    const version = Number(this.db.prepare('PRAGMA user_version').get()?.user_version ?? 0)
    if (version > ARCHIVE_SCHEMA_VERSION) {
      this.db.close()
      throw new Error('Archive index database is newer than this version of Oracle')
    }
    this.db.exec(ARCHIVE_SCHEMA)
    this.db.exec('PRAGMA journal_mode=WAL;')
  }

  private statement(sql: string): StatementSync {
    let stmt = this.statements.get(sql)
    if (stmt === undefined) {
      stmt = this.db.prepare(sql)
      this.statements.set(sql, stmt)
    }
    return stmt
  }

  getCursor(key: string): SourceCursor | null {
    const row = this.statement('SELECT * FROM cursors WHERE key=?').get(key) as CursorRow | undefined
    return row === undefined ? null : rowToCursor(row)
  }

  // Resume the zone in physical line order, even when log timestamps tie or move backwards.
  lastZone(cursor: SourceCursor): string | undefined {
    const row = this.statement(`SELECT name FROM facts WHERE install_id=? AND char_id=?
      AND source_key=? AND kind='zone' AND line_no<=? ORDER BY line_no DESC LIMIT 1`)
      .get(cursor.installId, cursor.charId, cursor.sourceKey, cursor.lineNo)
    return typeof row?.name === 'string' ? row.name : undefined
  }

  saveCursor(cursor: SourceCursor, now: number): void {
    this.statement(`
      INSERT INTO cursors (key, install_id, char_id, source_key, path_hash, head_hash,
                           size, offset, line_no, fact_count, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET
        path_hash=excluded.path_hash, head_hash=excluded.head_hash, size=excluded.size,
        offset=excluded.offset, line_no=excluded.line_no, fact_count=excluded.fact_count,
        updated_at=excluded.updated_at
    `).run(
      cursor.key, cursor.installId, cursor.charId, cursor.sourceKey, cursor.pathHash,
      cursor.headHash, cursor.size, cursor.offset, cursor.lineNo, cursor.factCount, now
    )
  }

  /**
   * Delete one source's facts and cursor — the rewrite/rotate/truncate recovery entry. After
   * this the scanner treats the source as never-seen and rebuilds it from line 1. Keyed by
   * the three components, never by string surgery on the composed key.
   */
  resetSource(installId: string, charId: string, sourceKey: string): void {
    this.transaction(() => {
      this.statement('DELETE FROM facts WHERE install_id=? AND char_id=? AND source_key=?')
        .run(installId, charId, sourceKey)
      this.statement('DELETE FROM cursors WHERE key=?')
        .run(cursorKey(installId, charId, sourceKey))
    })
  }

  // Never commit a batch without its cursor, even on disk-full or worker interruption.
  transaction(write: () => void): void {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      write()
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  /**
   * File one batch of facts for one source. Rows are identified by (install, char, source,
   * line_no), so re-filing the same physical line is an ignore, never a duplicate. Returns
   * the number of rows actually inserted.
   */
  insertFacts(
    installId: string,
    charId: string,
    sourceKey: string,
    rows: readonly { lineNo: number; fact: ArchiveFact }[]
  ): number {
    if (rows.length === 0) return 0
    const stmt = this.statement(`
      INSERT OR IGNORE INTO facts (install_id, char_id, source_key, line_no, ts, kind, name, zone, amount)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    let inserted = 0
    for (const row of rows) {
      const result = stmt.run(
        installId, charId, sourceKey, row.lineNo, row.fact.ts, row.fact.kind, row.fact.name,
        row.fact.zone ?? null, row.fact.amount ?? null
      )
      inserted += Number(result.changes)
    }
    return inserted
  }

  /** Bounded fact read for aggregation; ordered by ts so a window scans in log order. */
  queryFacts(query: FactQuery): FactRow[] {
    const where = ['install_id=?', 'char_id=?']
    const params: (string | number)[] = [query.installId, query.charId]
    if (query.fromTs !== undefined) {
      where.push('ts>=?')
      params.push(query.fromTs)
    }
    if (query.toTs !== undefined) {
      where.push('ts<=?')
      params.push(query.toTs)
    }
    if (query.kinds !== undefined && query.kinds.length > 0) {
      where.push(`kind IN (${query.kinds.map(() => '?').join(',')})`)
      params.push(...query.kinds)
    }
    const limit = query.limit ?? 100_000
    const sql = `SELECT source_key, line_no, ts, kind, name, zone, amount FROM facts
       WHERE ${where.join(' AND ')} ORDER BY ts, source_key, line_no LIMIT ?`
    const rows = this.statement(sql).all(...params, limit) as {
      source_key: string
      line_no: number
      ts: number
      kind: ArchiveFact['kind']
      name: string
      zone: string | null
      amount: number | null
    }[]
    return rows.map((row) => {
      const fact: ArchiveFact = { kind: row.kind, ts: row.ts, name: row.name }
      if (row.zone !== null) fact.zone = row.zone
      if (row.amount !== null) fact.amount = row.amount
      return { sourceKey: row.source_key, lineNo: row.line_no, ...fact }
    })
  }

  /** Index-wide coverage bounds for one character — what the evidence states as its range. */
  coverage(scope: ArchiveScope): { firstTs: number | null; lastTs: number | null; total: number } {
    const row = this.statement(
      'SELECT MIN(ts) AS first_ts, MAX(ts) AS last_ts, COUNT(*) AS total FROM facts WHERE install_id=? AND char_id=?'
    ).get(scope.installId, scope.charId) as { first_ts: number | null; last_ts: number | null; total: number } | undefined
    if (row === undefined) return { firstTs: null, lastTs: null, total: 0 }
    return { firstTs: row.first_ts, lastTs: row.last_ts, total: row.total }
  }

  close(): void {
    this.statements.clear()
    this.db.close()
  }
}
