// types.ts — the lane's shared vocabulary: the plain evidence record, the walk result, dump
// sightings WITH OWNERSHIP, verified dump readings, and the coverage shape (Ask-data E rework).
//
// The record is deliberately PLAIN: kind/title/text/attribution/date/url/id, nothing derived,
// no renderer coupling. `kind` is this lane's own vocabulary ('character'|'client'|'history'|
// 'web'|'notes'), which is NOT `OracleKind` — the integrator maps between them at the seam, so
// nothing here edits shared/oracle.ts.
//
// SAFE FIELDS ONLY law: nothing in a record or the coverage report carries a file name, a
// character name, a path, or a dump row. The structured rows a verified reader produces stay
// INSIDE the inventory (they are the lookup fuel); what leaves the lane is counts, states and
// dates. The one exception is the word 'Logs', the game's own directory spelling.

import type { OutputKindId } from '../../../shared/outputs/kinds'

export type GameEvidenceKind = 'character' | 'client' | 'history' | 'web' | 'notes'

export interface GameEvidenceRecord {
  kind: GameEvidenceKind
  title: string
  text: string
  attribution: string
  /** ISO instant, or null when the evidence has no date of its own. */
  date: string | null
  /** Always null for this lane: game-file evidence is local and has no web home. */
  url: string | null
  /** Unique stable id, namespaced by record. */
  id: string
}

/**
 * The format classes a bounded walk sorts files into. Classification is by NAME and directory
 * context only — no format is ever parsed here, and a file that matches nothing is 'other'.
 */
export type GameFileFormat =
  | 'characterLog'
  | 'map'
  | 'outputDump'
  | 'ini'
  | 'clientData'
  | 'other'

/** One tracked file the walk saw. 'other' files are counted, never listed here. */
export interface WalkedFile {
  /** Slash-joined path relative to the install root. */
  relPath: string
  format: GameFileFormat
  size: number | null
  mtimeMs: number | null
}

/**
 * What the root probe said BEFORE the walk committed to it (rework item 3). 'symlink' and
 * 'not-directory' are REFUSALS: this lane never follows its way out of the install, so a root
 * that is a link (or a junction, which libuv also reports as a symlink) or not a directory is
 * an explicit unsupported state, never a silent descent.
 */
export type RootState = 'ok' | 'missing' | 'symlink' | 'not-directory' | 'unreadable'

/** The outcome of one bounded walk: counts per class, the tracked files, and what the caps cost. */
export interface WalkResult {
  rootAvailable: boolean
  rootState: RootState
  logsDirSeen: boolean
  counts: Record<GameFileFormat, number>
  files: WalkedFile[]
  dirsVisited: number
  filesVisited: number
  /**
   * Directories that could not be inspected: a listing that failed, or a directory swapped for
   * something else before it was listed. Every absence INSIDE them is UNKNOWN (rework item 2),
   * so records condition absence claims on this counter being zero.
   */
  unreadableDirs: number
  /** A budget cap (depth/dirs/files) stopped the walk; counts are then FLOORS. */
  truncated: boolean
  /** The stat cap ran out; some tracked files carry no mtime. Existence is unaffected. */
  freshnessTruncated: boolean
}

export interface FormatClassSummary {
  format: GameFileFormat
  count: number
  /** ISO mtime of the newest stat'd member, null when none were stat'd. */
  newest: string | null
}

/**
 * A VERIFIED active character identity (rework item 1). The app's active-character resolver is
 * the only source; a not-a-name fallback answers null and the lane then returns NO
 * character-specific results. Name AND server must both be present — a dump file states its
 * owner as `<name>_<server>`, and anything less is not attributable.
 */
export interface ActiveIdentity {
  name: string
  server: string
}

/**
 * How a dump's ownership was decided. 'owned' means the file name states BOTH the character
 * name and the server and both equal the verified identity. 'unverified' means there is no
 * verified identity, so nothing may be attributed. 'ambiguous' means a file matches the
 * character NAME but states no server (the legacy serverless form), so ownership cannot be
 * decided. 'none' means no file is the verified character's.
 */
export type DumpOwnership = 'owned' | 'unverified' | 'ambiguous' | 'none'

/**
 * One dump sighting: a registry kind or a verified family joined to what the disk said, WITH
 * ownership. `found` and `matchCount` are MACHINE facts (any owner); `chosenRel` and
 * `updatedAt` describe the owned file selected for reading and are null unless ownership is
 * 'owned'. Existence is independent of freshness: a file the stat budget never reached is
 * still found, with `updatedAt` null meaning UNKNOWN — never absent (rework item 2).
 */
export interface DumpSighting {
  /** The registry kind id, or the verified family id. */
  id: string
  origin: 'registry' | 'family'
  /** The class/skill token a family file name carries ('PAL'); null where the family has none. */
  token: string | null
  fileKind: string
  /** True when a verified reader exists for this sighting. */
  supported: boolean
  found: boolean
  matchCount: number
  ownership: DumpOwnership
  /** ISO mtime of the CHOSEN owned file; null when nothing was chosen or its date is unknown. */
  updatedAt: string | null
  /** The chosen file's path relative to the install root; non-null only when ownership is 'owned'. */
  chosenRel: string | null
}

// ---------------------------------------------------------------------------
// The verified dump schemas (EQO's sanitized samples, board comment 2026-12-17). These are the
// lane's own verified knowledge; the shared registry still lists the BARE Spellbook/Factions
// forms as awaiting-sample, and is not edited here.
// ---------------------------------------------------------------------------

/** A level + spell-name row: the Spellbook and MissingSpells dumps' one shape. */
export interface LevelSpellRow {
  level: number
  spell: string
}

/** One row of the factions dump: the header's four columns, in the verified types. */
export interface FactionRow {
  id: number
  name: string
  standing: number
  pointsToMax: number
}

/** One row of a tradeskill recipes dump: integer TAB item name, no header. */
export interface RecipeRow {
  id: number
  item: string
}

/** One row of a userdata loot-filter ini: the four caret-separated columns. */
export interface LootFilterRow {
  itemId: number
  filterId: number
  iconId: number
  itemName: string
}

/**
 * The ONLY combat-setting values this lane may ever return from `<name>_<server>_LO1.ini`
 * (owner restriction, board comment 2026-12-17): the three integer keys under [Combat], and
 * nothing else — never a raw INI, never another key. The keys keep the GAME's spelling because
 * they are data keys, and null means the key was not present as an integer.
 */
export interface CombatIniSettings {
  AttackOnAssist: number | null
  UseImpliedHealing: number | null
  AutoAttackRangeAutoSwitch: number | null
}

/**
 * A verified-family dump, read through the lane's strict reader. `state` is the honest verdict:
 * 'read' with rows (and, for the tokenized families, the rows themselves as lookup fuel);
 * 'unreadable' when the file could not be read safely; 'parse-error' when the bytes are not the
 * verified schema. Records and coverage carry the COUNTS only — the rows stay in the inventory.
 */
export interface DumpReading {
  id: string
  token: string | null
  label: string
  state: 'read' | 'unreadable' | 'parse-error'
  error: string | null
  rows: number | null
  /** ISO mtime of the chosen owned file; null when its date is unknown. */
  updatedAt: string | null
  spellRows?: LevelSpellRow[]
  factionRows?: FactionRow[]
  recipeRows?: RecipeRow[]
  lootRows?: LootFilterRow[]
  combat?: CombatIniSettings
}

/**
 * What the achievements dump said, read through the EXISTING reader
 * (shared/outputs/achievements.ts). Counts only — the record carries no personal rows.
 * `found` now mirrors the OWNED sighting: without a verified identity nothing is read, and
 * the state lives on the sighting, not here.
 */
export interface AchievementsReading {
  found: boolean
  rows: number | null
  earnedClassUnlocks: number | null
  /** A short errno-ish code when the read failed; null on success or when not found. */
  error: string | null
}

/** The whole read-only inventory one bounded pass produced. */
export interface GameFileInventory {
  root: string
  rootAvailable: boolean
  rootState: RootState
  /** The verified active identity, or null when none could be verified. */
  identity: ActiveIdentity | null
  logsAvailable: boolean
  walk: WalkResult
  dumps: DumpSighting[]
  achievements: AchievementsReading | null
  readings: DumpReading[]
}

/** One sighting in the coverage report: the same facts, minus the path (no paths, no names). */
export interface DumpCoverage {
  id: string
  origin: 'registry' | 'family'
  token: string | null
  fileKind: string
  supported: boolean
  found: boolean
  matchCount: number
  ownership: DumpOwnership
  updatedAt: string | null
}

/** One reading in the coverage report: state and count, never the rows. */
export interface ReadingCoverage {
  id: string
  token: string | null
  label: string
  state: DumpReading['state']
  rows: number | null
  updatedAt: string | null
  error: string | null
}

/**
 * What `coverage()` reports: is the install visible and TRUSTED, who the identity is (a boolean
 * — never the name), what was counted, which readers are supported, and what is NOT supported.
 * Booleans and counts only — no paths, no names.
 */
export interface GameFileCoverage {
  generatedAt: string
  root: { available: boolean; state: RootState }
  identity: { verified: boolean }
  logs: { available: boolean; characterLogCount: number }
  walk: {
    dirsVisited: number
    filesVisited: number
    unreadableDirs: number
    truncated: boolean
    freshnessTruncated: boolean
  }
  formats: FormatClassSummary[]
  dumps: DumpCoverage[]
  readings: ReadingCoverage[]
  achievements: AchievementsReading | null
  gaps: string[]
}

/** Re-exported so a consumer of the coverage shape can name the registry ids it carries. */
export type { OutputKindId }