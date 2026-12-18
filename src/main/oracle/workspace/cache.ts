/**
 * The disposable half: bounded cache rows in their own SQLite file, separate from the durable
 * notes so losing the cache costs freshness and nothing else. TWO GUARANTEES the refresh lane
 * depends on: an EMPTY result never clobbers what is already stored (stale beats lost), and a
 * malformed one is refused before any write happens. Bounds: per-entry, total-bytes and
 * key-count caps, oldest first.
 */
import type { WorkspaceDatabase } from './db'
import { isWorkspaceRecord, type WorkspaceRecord } from './records'

export const MAX_CACHE_KEYS = 64
export const MAX_CACHE_BYTES = 4 * 1024 * 1024
export const MAX_CACHE_ENTRY_BYTES = 1024 * 1024
const MAX_CACHE_KEY_LENGTH = 200

interface CacheRow { key: string; rows: string; bytes: number; stored_ms: number }

export class CacheStore {
  constructor(private readonly db: WorkspaceDatabase) {}

  put(key: string, rows: WorkspaceRecord[]): void {
    const clean = validateKey(key)
    if (!Array.isArray(rows)) throw new TypeError('Cache rows must be an array')
    if (rows.length === 0) return // An empty or failed refresh must never erase stored rows.
    for (const row of rows) {
      if (!isWorkspaceRecord(row)) throw new TypeError('Every cached row must match the workspace record shape')
    }
    const payload = JSON.stringify(rows)
    const bytes = Buffer.byteLength(payload, 'utf8')
    if (bytes > MAX_CACHE_ENTRY_BYTES) throw new RangeError('Cache entry exceeds the size cap')
    this.db.transaction(() => {
      // Writes in the same millisecond still have a deterministic, true insertion order.
      const latest = this.db.statement('SELECT COALESCE(MAX(stored_ms), 0) AS latest FROM cache').get() as unknown as { latest: number }
      const stored = Math.max(Date.now(), latest.latest + 1)
      this.db.statement(`INSERT INTO cache (key, rows, bytes, stored_ms) VALUES (?, ?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET rows=excluded.rows, bytes=excluded.bytes, stored_ms=excluded.stored_ms`)
        .run(clean, payload, bytes, stored)
      this.evict()
    })
  }

  get(key: string): WorkspaceRecord[] {
    const clean = validateKey(key)
    if (this.db.openIfExists() === undefined) return []
    const row = this.db.statement('SELECT rows FROM cache WHERE key = ?').get(clean) as unknown as CacheRow | undefined
    if (row === undefined) return []
    const parsed: unknown = safeParse(row.rows)
    if (!Array.isArray(parsed)) {
      this.db.statement('DELETE FROM cache WHERE key = ?').run(clean) // A corrupt entry heals by going away.
      return []
    }
    return parsed.filter((value): value is WorkspaceRecord => isWorkspaceRecord(value))
  }

  /** Every cached row across every key — the search corpus half that is cache, not notes. */
  allRecords(): WorkspaceRecord[] {
    if (this.db.openIfExists() === undefined) return []
    const rows = this.db.statement('SELECT rows FROM cache').all() as unknown as CacheRow[]
    const out: WorkspaceRecord[] = []
    for (const row of rows) {
      const parsed: unknown = safeParse(row.rows)
      if (Array.isArray(parsed)) out.push(...parsed.filter((value): value is WorkspaceRecord => isWorkspaceRecord(value)))
    }
    return out
  }

  private evict(): void {
    while (this.overBudget()) {
      const oldest = this.db.statement('SELECT key FROM cache ORDER BY stored_ms ASC, key ASC LIMIT 1')
        .get() as unknown as CacheRow | undefined
      if (oldest === undefined) return
      this.db.statement('DELETE FROM cache WHERE key = ?').run(oldest.key)
    }
  }

  private overBudget(): boolean {
    const totals = this.db.statement('SELECT COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS bytes FROM cache')
      .get() as unknown as { n: number; bytes: number } | undefined
    const count = totals?.n ?? 0
    const bytes = totals?.bytes ?? 0
    return count > MAX_CACHE_KEYS || bytes > MAX_CACHE_BYTES
  }
}

function validateKey(key: string): string {
  const clean = key.trim()
  if (clean === '') throw new TypeError('Cache key must not be empty')
  if (clean.length > MAX_CACHE_KEY_LENGTH) throw new RangeError('Cache key is too long')
  return clean
}

function safeParse(value: string): unknown {
  try {
    return JSON.parse(value) as unknown
  } catch {
    return undefined
  }
}