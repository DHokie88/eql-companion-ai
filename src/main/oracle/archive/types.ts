// types.ts — the archive lane's shapes (Ask-data F).
//
// The evidence record is deliberately PLAIN and mirrors the sibling lanes' common shape
// (kind/title/text/attribution/date/url/id). `kind` is this lane's own vocabulary, NOT
// OracleKind — the integrator maps between them at the seam, so nothing here edits shared
// code. `url` is always null: archive evidence is local and has no web home.

export type ArchiveEvidenceKind = 'character' | 'client' | 'history' | 'web' | 'notes'

export interface ArchiveEvidenceRecord {
  kind: ArchiveEvidenceKind
  title: string
  text: string
  attribution: string
  /** ISO instant, or null when the evidence has no date of its own. */
  date: string | null
  /** Always null for this lane. */
  url: string | null
  /** Unique stable id, namespaced by record; a re-ask replaces rather than accumulates. */
  id: string
}

/**
 * The whitelisted typed gameplay facts this lane may extract and persist. The privacy law is
 * structural: a fact carries ONLY these typed fields — never the raw log line, never chat.
 * A fact kind outside this union cannot be persisted by the store (the column is TEXT but
 * the insert path is typed), and the extractor only ever mints these three.
 */
export type FactKind = 'kill' | 'loot' | 'zone'

export interface ArchiveFact {
  kind: FactKind
  /** Local epoch ms from the line's stamp (parseEqTimestamp). Never a UTC re-derivation. */
  ts: number
  /** Typed entity: the slain mob, the looted item, or the zone name. */
  name: string
  /** Zone in effect when the fact printed (kill/loot only; zone facts name themselves). */
  zone?: string
  /** Stacked amount (loot only). */
  amount?: number
}

/**
 * One source file's persistent scan cursor. The row is keyed by install + character + source
 * so a second character or a second install can never read another's offsets. `offset` is a
 * LINE-BOUNDARY byte count: only complete lines are ever consumed, which is what makes a
 * cancelled scan resumable to the byte.
 */
export interface SourceCursor {
  key: string
  installId: string
  charId: string
  sourceKey: string
  /** Hash of the source path — a moved source is a new source, never a resumed one. */
  pathHash: string
  /** Hash of the file's first bytes — a rewrite under the same name is detected here. */
  headHash: string
  /** File size at last scan, for rotate/truncate detection. */
  size: number
  /** Bytes fully consumed at the last line boundary. */
  offset: number
  /** Complete lines consumed — fact rows are keyed by line number, so this must persist. */
  lineNo: number
  /** Facts filed from this source so far (informational; the facts table is the truth). */
  factCount: number
  updatedAt: number
}

export interface ScanResult {
  key: string
  scannedBytes: number
  factsAdded: number
  /** False when the signal aborted mid-source; the cursor then holds the last line boundary. */
  completed: boolean
  /** True when rotate/truncate/rewrite forced this source back to offset 0. */
  reset: boolean
  /** True when a listed source could not be opened or stat'd — a gap, never a crash. */
  missing?: boolean
}

/** One readable source file: the resolved real path plus a stable key (never a raw path). */
export interface ArchiveSource {
  /** 'live' for the exact character log, 'sib:<name>' / 'arc:<name>' for archived copies. */
  key: string
  /** The symlink-resolved absolute path — the only path any reader ever opens. */
  path: string
  role: 'live' | 'sibling' | 'archiveDir'
}

export interface SourceListing {
  sources: ArchiveSource[]
  /** Entries skipped for unsafe names or symlink indirection (counted, never opened). */
  skipped: number
}

/** What the evidence records state as coverage: exact range, exact source count, exact gaps. */
export interface ArchiveCoverageInfo {
  sourceCount: number
  missingSources: number
  /** Entries skipped for unsafe names or symlink indirection (counted, never opened). */
  skipped: number
  firstTs: number | null
  lastTs: number | null
  scannedBytes: number
  /** True when an indexing pass was cancelled mid-scan — counts are then a FLOOR. */
  aborted: boolean
}