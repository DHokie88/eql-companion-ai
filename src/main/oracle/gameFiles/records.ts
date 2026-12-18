// records.ts — the pure shaping half: an inventory in, shared plain evidence records and the
// coverage report out.
//
// SAFE FIELDS ONLY. A record's text carries counts, format classes, states and dates — never a
// file name, never a character name, never a path (the install root contains the OS user's name,
// and dump file names carry the character's). The one exception is the word 'Logs', which is the
// game's own directory spelling, not anyone's data.
//
// HONEST STATES (rework items 1-2). Every dump line says what the disk AND the walk together
// can support: ownership decided against the verified identity, existence independent of
// freshness, and an absence claimed ONLY when the walk actually completed. 'unverified',
// 'ambiguous' and 'unknown' are stated states — never silence, and never the old false
// "the command has never produced a dump here" over a truncated or unowned walk.
//
// KINDS (EQO, board comment 2026-12-17): personal results are kind 'character' and are emitted
// ONLY for a verified identity that owns the dump; gaps are kind 'client' — a fact about what
// the client surface does not expose — and 'notes' is never a catch-all category here.
//
// Every record is BOUNDED: title <= 120 chars, text <= 1200, and the whole set is at most ten
// records (4 base + achievements + 5 verified-family readings). Ids are stable per record
// ('oracle-gamefiles:<record>'), so a re-ask replaces rather than accumulates.

import type {
  AchievementsReading,
  DumpReading,
  DumpSighting,
  FormatClassSummary,
  GameEvidenceKind,
  GameEvidenceRecord,
  GameFileCoverage,
  GameFileFormat,
  GameFileInventory,
  RootState
} from './types'
import { filesOfFormat } from './walk'

const ATTRIBUTION = 'EQ Oracle - local read-only game-file inventory'
const TITLE_CAP = 120
const TEXT_CAP = 1200

const FORMAT_LABELS: Record<GameFileFormat, string> = {
  characterLog: 'character log files',
  map: 'map files',
  outputDump: '/outputfile dumps',
  ini: 'INI files',
  clientData: 'client data files',
  other: 'other files'
}

const FORMAT_ORDER: readonly GameFileFormat[] = [
  'characterLog',
  'map',
  'outputDump',
  'ini',
  'clientData',
  'other'
]

function isoOf(ms: number | null): string | null {
  return ms === null ? null : new Date(ms).toISOString()
}

function clampText(text: string): string {
  return text.length <= TEXT_CAP ? text : `${text.slice(0, TEXT_CAP - 1)}…`
}

interface RecordInput {
  kind: GameEvidenceKind
  id: string
  title: string
  text: string
  date: string | null
}

function record(input: RecordInput): GameEvidenceRecord {
  return {
    kind: input.kind,
    title: input.title.slice(0, TITLE_CAP),
    text: clampText(input.text),
    attribution: ATTRIBUTION,
    date: input.date,
    url: null,
    id: `oracle-gamefiles:${input.id}`
  }
}

/**
 * The walk completed enough to support an ABSENCE claim: the root was visible and trusted, no
 * budget cap stopped it, and no directory went uninspected. Item 2's whole point: an absence
 * asserted over an incomplete walk is a lie, so every "not found" line is gated on this.
 */
export function walkComplete(inv: GameFileInventory): boolean {
  return inv.rootAvailable && !inv.walk.truncated && inv.walk.unreadableDirs === 0
}

function newestMsOf(inv: GameFileInventory, format: GameFileFormat): number | null {
  let newest: number | null = null
  for (const file of filesOfFormat(inv.walk, format)) {
    if (file.mtimeMs !== null && (newest === null || file.mtimeMs > newest)) newest = file.mtimeMs
  }
  return newest
}

function overallNewestMs(inv: GameFileInventory): number | null {
  let newest: number | null = null
  for (const file of inv.walk.files) {
    if (file.mtimeMs !== null && (newest === null || file.mtimeMs > newest)) newest = file.mtimeMs
  }
  return newest
}

function rootRefusalText(state: RootState): string {
  switch (state) {
    case 'symlink':
      return 'The install root is a symlink or junction - this lane does not follow it; nothing was counted.'
    case 'not-directory':
      return 'The install root is not a directory - this lane does not read through it; nothing was counted.'
    case 'unreadable':
      return 'The install root could not be listed; nothing was counted.'
    default:
      return 'The install root is not visible on this machine; nothing was counted.'
  }
}

function clientInventoryText(inv: GameFileInventory): string {
  if (!inv.rootAvailable) return rootRefusalText(inv.rootState)
  const lines: string[] = ['Local game-file inventory (read-only walk of the install root):']
  for (const format of FORMAT_ORDER) {
    const count = inv.walk.counts[format]
    if (count === 0) continue
    const newest = isoOf(newestMsOf(inv, format))
    lines.push(`${FORMAT_LABELS[format]}: ${count}${newest === null ? '' : `, newest ${newest}`}`)
  }
  if (inv.walk.truncated) lines.push('The walk hit its budget - these counts are floors.')
  if (inv.walk.unreadableDirs > 0) {
    lines.push(`${inv.walk.unreadableDirs} directories could not be inspected - these counts are floors.`)
  }
  if (inv.walk.freshnessTruncated) lines.push('Some files carry no date - the freshness stat budget ran out.')
  return lines.join('\n')
}

function characterLogText(inv: GameFileInventory): string {
  if (!inv.rootAvailable) return rootRefusalText(inv.rootState)
  const count = inv.walk.counts.characterLog
  const newest = isoOf(newestMsOf(inv, 'characterLog'))
  const head = `Character logs under the install's Logs directory: ${count}.`
  if (count === 0) {
    return walkComplete(inv)
      ? `${head} No eqlog files are visible - the game has not logged here, or the Logs directory is not readable.`
      : `${head} No eqlog files are visible, and the walk did not complete - absence is UNKNOWN.`
  }
  return `${head} Newest log ${newest ?? 'undated'}. Log CONTENTS are never read by this lane; counts and dates only.`
}

/** One sighting's honest line: state first, absence only over a completed walk. */
function dumpLine(dump: DumpSighting, complete: boolean): string {
  const kind = dump.fileKind
  const dated = dump.updatedAt === null ? ', undated' : `, dated ${dump.updatedAt}`
  switch (dump.ownership) {
    case 'owned':
      return `${kind}: found${dated} - owned by the verified character.`
    case 'unverified':
      return `${kind}: ${dump.matchCount} file(s) on disk - the active character identity is unverified, so no character-specific result.`
    case 'ambiguous':
      return `${kind}: a dump matching the character name exists but states no server - ownership ambiguous, not read.`
    case 'none':
      break
  }
  if (dump.found) {
    return `${kind}: none for the verified character; ${dump.matchCount} file(s) of this shape exist for other owners.`
  }
  if (!complete) {
    return `${kind}: not seen - the inventory walk did not complete, so absence is UNKNOWN.`
  }
  return `${kind}: not found - nothing of this shape is on disk.`
}

function outputDumpText(inv: GameFileInventory): string {
  if (!inv.rootAvailable) return 'The install root is not visible or not trusted; dump ownership was not assessed.'
  const complete = walkComplete(inv)
  const lines: string[] = ['Dump files beside the client executable (ownership decided against the verified character):']
  for (const dump of inv.dumps) {
    // A tokenless family baseline (reader exists, nothing seen) is coverage, not a record line.
    if (!dump.found && dump.origin === 'family' && dump.token === null) continue
    lines.push(dumpLine(dump, complete))
  }
  return lines.join('\n')
}

function achievementsText(reading: AchievementsReading): string {
  if (reading.error !== null) {
    return 'The verified character owns an achievements dump, but it could not be read; it is counted, not parsed.'
  }
  if (reading.rows === null || reading.earnedClassUnlocks === null) {
    return 'The verified character owns an achievements dump, but it was not parsed.'
  }
  return [
    `Achievements dump read with the app's verified reader: ${reading.rows} rows,`,
    `${reading.earnedClassUnlocks} earned class-unlock claim(s).`,
    'Only complete Obtain rows count; an incomplete row is not evidence a quest was not done.'
  ].join(' ')
}

// ---------------------------------------------------------------------------
// The verified-family reading records: kind 'character', counts only, only for READ readings.
// ---------------------------------------------------------------------------

function tokenSuffix(reading: DumpReading): string {
  return reading.token === null ? '' : ` (${reading.token})`
}

function newestReadingDate(readings: DumpReading[]): string | null {
  let newest: string | null = null
  for (const reading of readings) {
    if (reading.updatedAt !== null && (newest === null || reading.updatedAt > newest)) newest = reading.updatedAt
  }
  return newest
}

function readingRecord(input: {
  readings: DumpReading[]
  families: readonly string[]
  id: string
  title: string
  sentence: (reading: DumpReading) => string | null
}): GameEvidenceRecord | null {
  const lines: string[] = []
  for (const reading of input.readings) {
    if (reading.state !== 'read' || !input.families.includes(reading.id)) continue
    const line = input.sentence(reading)
    if (line !== null) lines.push(line)
  }
  if (lines.length === 0) return null
  const dated = input.readings.filter((r) => r.state === 'read' && input.families.includes(r.id))
  return record({
    kind: 'character',
    id: input.id,
    title: input.title,
    text: lines.join('\n'),
    date: newestReadingDate(dated)
  })
}

/**
 * Per-class MISSING versus LEARNED (EQO: "cover per-class missing versus learned, counts/
 * lookup"): the spellbook and missing-spells readings merged by class token into ONE line per
 * class. A class with only one of the two dumps says so instead of implying a comparison.
 */
function classSpellRecord(readings: DumpReading[]): GameEvidenceRecord | null {
  const byToken = new Map<string, { learned: number | null; missing: number | null }>()
  for (const reading of readings) {
    if (reading.state !== 'read' || reading.token === null) continue
    const entry = byToken.get(reading.token) ?? { learned: null, missing: null }
    if (reading.id === 'classSpellbook') entry.learned = reading.rows
    else if (reading.id === 'classMissing') entry.missing = reading.rows
    else continue
    byToken.set(reading.token, entry)
  }
  if (byToken.size === 0) return null
  const lines = ['Class spell dumps (verified format), per class token:']
  for (const token of [...byToken.keys()].sort()) {
    const entry = byToken.get(token)
    if (entry === undefined) continue
    const learned = entry.learned === null ? 'no spellbook dump' : `${entry.learned} learned`
    const missing = entry.missing === null ? 'no missing-spells dump' : `${entry.missing} missing`
    lines.push(`${token}: ${learned}, ${missing}.`)
  }
  return record({
    kind: 'character',
    id: 'class-spells',
    title: 'Class spellbook and missing-spells dumps',
    text: lines.join('\n'),
    date: newestReadingDate(readings)
  })
}

function combatIniText(reading: DumpReading): string {
  const combat = reading.combat
  if (combat === undefined) return 'combat settings unreadable'
  const value = (v: number | null): string => (v === null ? 'not present' : String(v))
  return [
    'Combat settings (LO1 ini, allowed keys only):',
    `AttackOnAssist=${value(combat.AttackOnAssist)},`,
    `UseImpliedHealing=${value(combat.UseImpliedHealing)},`,
    `AutoAttackRangeAutoSwitch=${value(combat.AutoAttackRangeAutoSwitch)}.`
  ].join(' ')
}

function familyReadingRecords(inv: GameFileInventory): GameEvidenceRecord[] {
  const out: GameEvidenceRecord[] = []
  const classSpells = classSpellRecord(inv.readings)
  if (classSpells !== null) out.push(classSpells)
  const factions = readingRecord({
    readings: inv.readings,
    families: ['factionsDump'],
    id: 'factions',
    title: 'Faction standings dump',
    sentence: (r) => `Faction standings${tokenSuffix(r)}: ${r.rows ?? 0} row(s).`
  })
  if (factions !== null) out.push(factions)
  const recipes = readingRecord({
    readings: inv.readings,
    families: ['recipes'],
    id: 'recipes',
    title: 'Tradeskill recipe dumps',
    sentence: (r) => `Recipes${tokenSuffix(r)}: ${r.rows ?? 0} entr${(r.rows ?? 0) === 1 ? 'y' : 'ies'}.`
  })
  if (recipes !== null) out.push(recipes)
  const lootFilter = readingRecord({
    readings: inv.readings,
    families: ['lootFilter'],
    id: 'loot-filter',
    title: 'Loot filter dump',
    sentence: (r) => `Loot filter (userdata LF ini): ${r.rows ?? 0} item row(s).`
  })
  if (lootFilter !== null) out.push(lootFilter)
  const combat = readingRecord({
    readings: inv.readings,
    families: ['combatIni'],
    id: 'combat-ini',
    title: 'Combat settings (allowed keys only)',
    sentence: combatIniText
  })
  if (combat !== null) out.push(combat)
  return out
}

/** Walk-completeness gaps: budget, unreadable dirs, unverified identity. */
function walkGapLines(inv: GameFileInventory): string[] {
  const gaps: string[] = []
  if (inv.walk.truncated) gaps.push('The inventory walk hit its budget - counts are floors.')
  if (inv.walk.unreadableDirs > 0) {
    gaps.push(`${inv.walk.unreadableDirs} directories could not be inspected - absences inside them are unknown.`)
  }
  if (inv.identity === null && inv.dumps.some((d) => d.found)) {
    gaps.push('The active character identity is unverified - character-specific dump results are unavailable; a dump is attributed only when its name states the verified name AND server.')
  }
  return gaps
}

/** Reader gaps: unsupported registry kinds and readings that could not be parsed. */
function dumpGapLines(inv: GameFileInventory): string[] {
  const gaps: string[] = []
  for (const dump of inv.dumps) {
    if (!dump.supported && dump.origin === 'registry') {
      gaps.push(`${dump.fileKind} dump: awaiting a verified sample - dumps of this kind are counted and dated, never parsed.`)
    }
  }
  for (const reading of inv.readings) {
    if (reading.state !== 'read') {
      gaps.push(`${reading.label}${tokenSuffix(reading)}: could not be read (${reading.error ?? 'unknown'}) - counted, not parsed.`)
    }
  }
  return gaps
}

/** The gaps list, ONE source for both the gaps record and the coverage report. */
export function gapLines(inv: GameFileInventory): string[] {
  const gaps: string[] = []
  if (!inv.rootAvailable) gaps.push(rootRefusalText(inv.rootState))
  gaps.push(...walkGapLines(inv), ...dumpGapLines(inv))
  if (inv.achievements !== null && !inv.achievements.found && inv.identity !== null && walkComplete(inv)) {
    gaps.push('No achievements dump for the verified character - running /outputfile achievements in game would add one.')
  }
  gaps.push('Maps and every INI except the verified readers are counted and dated only; the loot-filter ini and the three allowed combat-setting keys are the only INI contents this lane parses.')
  return gaps
}

function gapsText(inv: GameFileInventory): string {
  return ['Game-file evidence gaps - what this lane does NOT cover:', ...gapLines(inv).map((g) => `- ${g}`)].join('\n')
}

function newestDumpDate(inv: GameFileInventory, id?: string): string | null {
  let newest: string | null = null
  for (const dump of inv.dumps) {
    if (id !== undefined && dump.id !== id) continue
    if (dump.updatedAt !== null && (newest === null || dump.updatedAt > newest)) newest = dump.updatedAt
  }
  return newest
}

export function evidenceRecords(input: {
  inventory: GameFileInventory
  nowIso: string
}): GameEvidenceRecord[] {
  const inv = input.inventory
  const personal: GameEvidenceRecord[] = []
  if (inv.achievements?.found) {
    personal.push(record({ kind: 'character', id: 'achievements', title: 'Achievements dump', text: achievementsText(inv.achievements), date: newestDumpDate(inv, 'achievements') }))
  }
  personal.push(...familyReadingRecords(inv))
  return [
    record({ kind: 'client', id: 'client-inventory', title: 'Local game-file inventory', text: clientInventoryText(inv), date: isoOf(overallNewestMs(inv)) }),
    record({ kind: 'history', id: 'character-logs', title: 'Character log files', text: characterLogText(inv), date: isoOf(newestMsOf(inv, 'characterLog')) }),
    record({ kind: 'character', id: 'output-dumps', title: 'Dump files on disk', text: outputDumpText(inv), date: newestDumpDate(inv) }),
    ...personal,
    record({ kind: 'client', id: 'gaps', title: 'Game-file evidence gaps', text: gapsText(inv), date: input.nowIso })
  ]
}

function formatSummaries(inv: GameFileInventory): FormatClassSummary[] {
  const summaries: FormatClassSummary[] = []
  for (const format of FORMAT_ORDER) {
    const count = inv.walk.counts[format]
    if (count === 0) continue
    summaries.push({ format, count, newest: isoOf(newestMsOf(inv, format)) })
  }
  return summaries.sort((a, b) => b.count - a.count)
}

function dumpCoverage(inv: GameFileInventory) {
  return inv.dumps.map((dump) => ({
    id: dump.id,
    origin: dump.origin,
    token: dump.token,
    fileKind: dump.fileKind,
    supported: dump.supported,
    found: dump.found,
    matchCount: dump.matchCount,
    ownership: dump.ownership,
    updatedAt: dump.updatedAt
  }))
}

export function coverageReport(input: {
  inventory: GameFileInventory
  nowIso: string
}): GameFileCoverage {
  const inv = input.inventory
  return {
    generatedAt: input.nowIso,
    root: { available: inv.rootAvailable, state: inv.rootState },
    identity: { verified: inv.identity !== null },
    logs: { available: inv.logsAvailable, characterLogCount: inv.walk.counts.characterLog },
    walk: {
      dirsVisited: inv.walk.dirsVisited,
      filesVisited: inv.walk.filesVisited,
      unreadableDirs: inv.walk.unreadableDirs,
      truncated: inv.walk.truncated,
      freshnessTruncated: inv.walk.freshnessTruncated
    },
    formats: formatSummaries(inv),
    dumps: dumpCoverage(inv),
    readings: inv.readings.map((r) => ({
      id: r.id,
      token: r.token,
      label: r.label,
      state: r.state,
      rows: r.rows,
      updatedAt: r.updatedAt,
      error: r.error
    })),
    achievements: inv.achievements,
    gaps: gapLines(inv)
  }
}