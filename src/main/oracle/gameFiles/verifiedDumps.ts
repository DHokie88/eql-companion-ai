// verifiedDumps.ts — the VERIFIED dump families and their strict readers.
//
// THE SCHEMAS ARE EQO'S SANITIZED VERIFIED SAMPLES (board comment, 2026-12-17), spelled out
// here so the knowledge lives in one place:
//   * `<name>_<server>-<CLASS>-Spellbook.txt` / `-<CLASS>-MissingSpells.txt`: TAB-separated
//     level and spell name, NO header.
//   * `<name>_<server>-<CLASS>-Factions.txt`: header `ID TAB Name TAB StandingValue TAB
//     PointsToMax`, then rows of integer, text, signed integer, integer.
//   * `<name>_<server>-<SKILL>-Recipes.txt`: integer TAB item name, NO header.
//   * `userdata/LF_<name>_<server>.ini`: header `#ITEM_ID^FILTER_ID^ICON_ID^ITEM_NAME`, then
//     rows of numeric^numeric^numeric^name.
//   * `<name>_<server>_LO1.ini`, EXACT name and never a backup: only the three [Combat] integer
//     keys the owner allowed are ever read out of it (types.ts CombatIniSettings).
//
// The shared registry (src/shared/outputs/kinds.ts) still lists the BARE Spellbook/Factions
// forms as awaiting-sample; this file is not edited by that and does not edit it. The TOKENIZED
// forms verified above are this lane's own knowledge, read only under a verified identity.
//
// EVERY PARSER REFUSES WHAT IT DOES NOT KNOW: a wrong field count, a non-integer where the
// schema says integer, or a missing header is a parse error, never a half-read row — the same
// law the achievements reader states and the registry's no-guessing rule is made of.

import type {
  ActiveIdentity,
  CombatIniSettings,
  FactionRow,
  LevelSpellRow,
  LootFilterRow,
  RecipeRow
} from './types'
import { ownerVerdict, type OwnerVerdict } from './identity'

export type DumpFamilyId =
  | 'classSpellbook'
  | 'classMissing'
  | 'factionsDump'
  | 'recipes'
  | 'lootFilter'
  | 'combatIni'

export interface DumpFamilyDef {
  id: DumpFamilyId
  /** Human label; a tokenized sighting renders it as `<label> (<token>)`. */
  label: string
  /** Where the family's files live. The LO1 ini is looked for in BOTH places on purpose: the
   *  verified sample states the exact name and never a backup, and the board comment lists it
   *  without a directory — root and userdata are the two candidate homes, exact-name matching
   *  is what keeps a backup or another character's file out. */
  locations: readonly ('root' | 'userdata')[]
}

export const DUMP_FAMILIES: readonly DumpFamilyDef[] = [
  { id: 'classSpellbook', label: 'class spellbook', locations: ['root'] },
  { id: 'classMissing', label: 'class missing-spells', locations: ['root'] },
  { id: 'factionsDump', label: 'factions standings', locations: ['root'] },
  { id: 'recipes', label: 'tradeskill recipes', locations: ['root'] },
  { id: 'lootFilter', label: 'loot filter (LF ini)', locations: ['userdata'] },
  { id: 'combatIni', label: 'combat settings (LO1 ini)', locations: ['root', 'userdata'] }
]

/** The userdata directory name the loot-filter family lives under (corroborated in-repo). */
const USERDATA_DIR = 'userdata'

// ---------------------------------------------------------------------------
// Shape matchers. Identity-free by design: the SHAPE is what a file is, the identity is what
// makes it SOMEONE'S. Ownership is decided separately (ownerVerdict), so an unverified machine
// can still honestly report that files of a family exist.
// ---------------------------------------------------------------------------

const CLASS_SPELLBOOK_RE = /^(.+)-([A-Za-z]+)-Spellbook\.txt$/i
const CLASS_MISSING_RE = /^(.+)-([A-Za-z]+)-MissingSpells\.txt$/i
const FACTIONS_RE = /^(.+)-([A-Za-z]+)-Factions\.txt$/i
const RECIPES_RE = /^(.+)-([A-Za-z]+)-Recipes\.txt$/i
// `LF_<owner>.ini`, and `<owner>_LO1.ini` — the `_LO1.ini` anchor is what makes a backup
// (`..._LO1_backup.ini`, `..._LO1.ini.bak`) NOT match: the name must end exactly there.
const LOOT_FILTER_RE = /^LF_(.+)\.ini$/i
const COMBAT_INI_RE = /^(.+)_LO1\.ini$/i

export interface FamilyShapeMatch {
  family: DumpFamilyId
  /** The class/skill token the file name carries; null where the family has none. */
  token: string | null
  /** The owner token the file name states, lowercased (`<name>_<server>` when it states both). */
  owner: string
}

export function matchFamilyShape(base: string): FamilyShapeMatch | null {
  const m = CLASS_SPELLBOOK_RE.exec(base)
  if (m !== null) return { family: 'classSpellbook', token: m[2], owner: m[1].toLowerCase() }
  const miss = CLASS_MISSING_RE.exec(base)
  if (miss !== null) return { family: 'classMissing', token: miss[2], owner: miss[1].toLowerCase() }
  const fac = FACTIONS_RE.exec(base)
  if (fac !== null) return { family: 'factionsDump', token: fac[2], owner: fac[1].toLowerCase() }
  const rec = RECIPES_RE.exec(base)
  if (rec !== null) return { family: 'recipes', token: rec[2], owner: rec[1].toLowerCase() }
  const lf = LOOT_FILTER_RE.exec(base)
  if (lf !== null) return { family: 'lootFilter', token: null, owner: lf[1].toLowerCase() }
  const lo1 = COMBAT_INI_RE.exec(base)
  if (lo1 !== null) return { family: 'combatIni', token: null, owner: lo1[1].toLowerCase() }
  return null
}

/** True when the base name matches ANY verified family shape — registry sightings skip these,
 *  so one file is never reported under two sightings. */
export function matchesFamilyShape(base: string): boolean {
  return matchFamilyShape(base) !== null
}

/** Does the file sit in one of the family's verified locations? Top-level directories only. */
export function familyLocationOk(family: DumpFamilyId, relPath: string): boolean {
  const def = DUMP_FAMILIES.find((d) => d.id === family)
  if (def === undefined) return false
  const segs = relPath.split('/')
  const where: 'root' | 'userdata' =
    segs.length > 1 && segs[0].toLowerCase() === USERDATA_DIR ? 'userdata' : 'root'
  return def.locations.includes(where)
}

/** The identity verdict for one family match's owner token. */
export function familyOwnerVerdict(match: FamilyShapeMatch, identity: ActiveIdentity): OwnerVerdict {
  return ownerVerdict(match.owner, identity)
}

// ---------------------------------------------------------------------------
// The strict readers. Each returns { ok, rows } or { ok: false, error } — a refusal is a state,
// never an empty success and never a guessed row.
// ---------------------------------------------------------------------------

export type ParseResult<T> = { ok: true; rows: T } | { ok: false; error: string }

const UNSIGNED_RE = /^\d+$/
const SIGNED_RE = /^[+-]?\d+$/

/** Blank-line-free lines, CR stripped (a dump that lost its CRLFs still reads). */
function dataLines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line))
    .filter((line) => line !== '')
}

/** Level + spell name, TAB-separated, no header: the Spellbook and MissingSpells shape. */
export function parseLevelSpellDump(text: string): ParseResult<LevelSpellRow[]> {
  const rows: LevelSpellRow[] = []
  const lines = dataLines(text)
  for (let i = 0; i < lines.length; i += 1) {
    const fields = lines[i].split('\t')
    if (fields.length !== 2) return { ok: false, error: `line ${i + 1}: expected level<TAB>spell` }
    if (!UNSIGNED_RE.test(fields[0])) {
      return { ok: false, error: `line ${i + 1}: level is not an unsigned integer` }
    }
    const spell = fields[1].trim()
    if (spell === '') return { ok: false, error: `line ${i + 1}: empty spell name` }
    rows.push({ level: Number(fields[0]), spell })
  }
  return { ok: true, rows }
}

const FACTIONS_HEADER = ['ID', 'Name', 'StandingValue', 'PointsToMax']

/** The factions table: the verified header, then integer/text/signed-integer/integer rows. */
export function parseFactionsDump(text: string): ParseResult<FactionRow[]> {
  const lines = dataLines(text)
  if (lines.length === 0) return { ok: false, error: 'empty file: the factions header is missing' }
  const header = lines[0].split('\t')
  const headerOk =
    header.length === FACTIONS_HEADER.length && header.every((h, i) => h === FACTIONS_HEADER[i])
  if (!headerOk) return { ok: false, error: 'first line is not the verified factions header' }
  const rows: FactionRow[] = []
  for (let i = 1; i < lines.length; i += 1) {
    const row = factionRow(lines[i])
    if (row === null) return { ok: false, error: `line ${i + 1}: not a factions row` }
    rows.push(row)
  }
  return { ok: true, rows }
}

function factionRow(line: string): FactionRow | null {
  const fields = line.split('\t')
  if (fields.length !== 4) return null
  if (!UNSIGNED_RE.test(fields[0])) return null
  if (fields[1].trim() === '') return null
  if (!SIGNED_RE.test(fields[2])) return null
  if (!UNSIGNED_RE.test(fields[3])) return null
  return {
    id: Number(fields[0]),
    name: fields[1].trim(),
    standing: Number(fields[2]),
    pointsToMax: Number(fields[3])
  }
}

/** Integer TAB item name, no header: the tradeskill recipes shape. */
export function parseRecipesDump(text: string): ParseResult<RecipeRow[]> {
  const rows: RecipeRow[] = []
  const lines = dataLines(text)
  for (let i = 0; i < lines.length; i += 1) {
    const fields = lines[i].split('\t')
    if (fields.length !== 2) return { ok: false, error: `line ${i + 1}: expected id<TAB>item` }
    if (!UNSIGNED_RE.test(fields[0])) {
      return { ok: false, error: `line ${i + 1}: id is not an unsigned integer` }
    }
    const item = fields[1].trim()
    if (item === '') return { ok: false, error: `line ${i + 1}: empty item name` }
    rows.push({ id: Number(fields[0]), item })
  }
  return { ok: true, rows }
}

const LOOT_HEADER = '#ITEM_ID^FILTER_ID^ICON_ID^ITEM_NAME'

/** The userdata loot-filter ini: the verified caret header, then numeric^numeric^numeric^name. */
export function parseLootFilterIni(text: string): ParseResult<LootFilterRow[]> {
  const lines = dataLines(text)
  if (lines.length === 0) return { ok: false, error: 'empty file: the loot-filter header is missing' }
  if (lines[0] !== LOOT_HEADER) return { ok: false, error: 'first line is not the verified loot-filter header' }
  const rows: LootFilterRow[] = []
  for (let i = 1; i < lines.length; i += 1) {
    const row = lootRow(lines[i])
    if (row === null) return { ok: false, error: `line ${i + 1}: not a loot-filter row` }
    rows.push(row)
  }
  return { ok: true, rows }
}

function lootRow(line: string): LootFilterRow | null {
  const fields = line.split('^')
  if (fields.length !== 4) return null
  for (let i = 0; i < 3; i += 1) {
    if (!UNSIGNED_RE.test(fields[i])) return null
  }
  if (fields[3].trim() === '') return null
  return {
    itemId: Number(fields[0]),
    filterId: Number(fields[1]),
    iconId: Number(fields[2]),
    itemName: fields[3].trim()
  }
}

/**
 * The LO1 ini's combat settings — the THREE allowed keys and nothing else. The owner's
 * restriction is structural here: the function's return type IS CombatIniSettings, so no other
 * key and no raw text can leave it. A non-integer value for an allowed key leaves that key
 * null (a value the schema does not state is not reported as one); any other key is ignored.
 */
export function parseCombatIni(text: string): CombatIniSettings {
  const out: CombatIniSettings = {
    AttackOnAssist: null,
    UseImpliedHealing: null,
    AutoAttackRangeAutoSwitch: null
  }
  let inCombat = false
  for (const line of dataLines(text)) {
    const t = line.trim()
    if (t.startsWith('[') && t.endsWith(']')) {
      inCombat = t === '[Combat]'
      continue
    }
    if (!inCombat) continue
    const eq = t.indexOf('=')
    if (eq <= 0) continue
    const key = t.slice(0, eq).trim()
    const value = t.slice(eq + 1).trim()
    if (!SIGNED_RE.test(value)) continue
    if (key === 'AttackOnAssist') out.AttackOnAssist = Number(value)
    else if (key === 'UseImpliedHealing') out.UseImpliedHealing = Number(value)
    else if (key === 'AutoAttackRangeAutoSwitch') out.AutoAttackRangeAutoSwitch = Number(value)
    // Every other key: ignored, never returned.
  }
  return out
}