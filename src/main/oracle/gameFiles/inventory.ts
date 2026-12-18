// inventory.ts — the pure orchestration: one bounded walk + dump sightings WITH OWNERSHIP +
// the verified reads. No fs of its own: everything comes through the injected deps, so the
// whole pipeline is testable against a synthetic tree.
//
// THE THREE REWORK LAWS THIS MODULE IS MADE OF:
//   1. OWNERSHIP (item 1): a dump is read and attributed only when its file name states BOTH
//      the character name AND the server and both equal the verified active identity. Without
//      an identity the lane returns NO character-specific results — the sighting says
//      'unverified', and a name-only (serverless legacy) match says 'ambiguous'. Another
//      character's dump is never the current character's, however newer it is.
//   2. EXISTENCE IS INDEPENDENT OF FRESHNESS (item 2): a file the stat budget never reached is
//      still found and still choosable, with a null date meaning UNKNOWN — never absent, and
//      never "the command was never run".
//   3. READ SAFETY (item 3): every read passes an lstat gate first — a path swapped for a
//      symlink between the walk and the read is refused ('unsafe'), never followed. The live
//      binding's readDumpText hardens the same door a second time (O_NOFOLLOW + fstat-on-handle).
//
// WHY THE ACHIEVEMENTS READ LIVES HERE: shared/outputs/achievements.ts already IS the verified
// reader for that dump (format measured from a real fixture, strict parser, refuses what it does
// not know). The verified family readers (verifiedDumps.ts) are this lane's own, built from
// EQO's sanitized verified samples; the shared registry is not edited and still lists the BARE
// Spellbook/Factions forms as awaiting-sample.

import {
  classUnlockClaims,
  parseAchievementsDump
} from '../../../shared/outputs/achievements'
import { OUTPUT_KINDS, isOutputFileName, type OutputKindDef } from '../../../shared/outputs/kinds'
import { ownerVerdict } from './identity'
import {
  DUMP_FAMILIES,
  familyLocationOk,
  matchFamilyShape,
  matchesFamilyShape,
  parseCombatIni,
  parseFactionsDump,
  parseLevelSpellDump,
  parseLootFilterIni,
  parseRecipesDump,
  type DumpFamilyId
} from './verifiedDumps'
import type {
  ActiveIdentity,
  AchievementsReading,
  DumpReading,
  DumpSighting,
  GameFileInventory,
  WalkResult,
  WalkedFile
} from './types'
import { DEFAULT_WALK_BUDGET, boundedWalk, type FsDeps, type WalkBudget } from './walk'

export interface InventoryDeps extends FsDeps {
  /** Read a dump's text, or null when it is missing/unreadable/too large. Bounded by the caller. */
  readDumpText(path: string): Promise<string | null>
}

export interface InventoryOptions {
  root: string
  logsDirName: string
  mapsDirName: string
  deps: InventoryDeps
  /** The verified active identity, or null when none could be verified. REQUIRED: the lane
   *  must never guess one (rework item 1). */
  identity: ActiveIdentity | null
  signal: AbortSignal
  budget?: WalkBudget
}

function baseName(relPath: string): string {
  const segs = relPath.split('/')
  return segs[segs.length - 1] ?? relPath
}

function isoOf(ms: number | null | undefined): string | null {
  return ms === null || ms === undefined ? null : new Date(ms).toISOString()
}

function codeOf(err: unknown): string {
  return (err as NodeJS.ErrnoException | null)?.code ?? 'read-error'
}

// ---------------------------------------------------------------------------
// Sightings: candidates in, one DumpSighting out.
// ---------------------------------------------------------------------------

/** One candidate file plus the owner token its name states (never guessed, always parsed). */
interface SightingCandidate {
  file: WalkedFile
  owner: string
}

interface SightingInput {
  id: string
  origin: 'registry' | 'family'
  token: string | null
  fileKind: string
  supported: boolean
  candidates: SightingCandidate[]
  identity: ActiveIdentity | null
}

/**
 * Pick the file to read among OWNED candidates: newest known mtime first, null-mtime files LAST
 * but still choosable (existence is independent of freshness — item 2), ties broken by relPath so
 * the choice is deterministic across runs.
 */
function chooseOwned(candidates: SightingCandidate[]): SightingCandidate {
  const sorted = [...candidates].sort((a, b) => {
    const am = a.file.mtimeMs ?? Number.NEGATIVE_INFINITY
    const bm = b.file.mtimeMs ?? Number.NEGATIVE_INFINITY
    if (am !== bm) return bm - am
    if (a.file.relPath !== b.file.relPath) return a.file.relPath < b.file.relPath ? -1 : 1
    return 0
  })
  return sorted[0] ?? candidates[0]
}

function sightingOf(input: SightingInput): DumpSighting {
  const shell = {
    id: input.id,
    origin: input.origin,
    token: input.token,
    fileKind: input.fileKind,
    supported: input.supported
  }
  const { candidates, identity } = input
  if (candidates.length === 0) {
    return { ...shell, found: false, matchCount: 0, ownership: 'none', updatedAt: null, chosenRel: null }
  }
  if (identity === null) {
    // No verified identity: the files exist (machine fact) but nothing is attributable.
    return { ...shell, found: true, matchCount: candidates.length, ownership: 'unverified', updatedAt: null, chosenRel: null }
  }
  const owned = candidates.filter((c) => ownerVerdict(c.owner, identity) === 'owned')
  if (owned.length === 0) {
    const legacy = candidates.some((c) => ownerVerdict(c.owner, identity) === 'legacy')
    return {
      ...shell,
      found: true,
      matchCount: candidates.length,
      ownership: legacy ? 'ambiguous' : 'none',
      updatedAt: null,
      chosenRel: null
    }
  }
  const chosen = chooseOwned(owned)
  return {
    ...shell,
    found: true,
    matchCount: candidates.length,
    ownership: 'owned',
    updatedAt: isoOf(chosen.file.mtimeMs),
    chosenRel: chosen.file.relPath
  }
}

/** The owner token a registry dump name states: everything before the `-<Kind>.txt` suffix. */
function registryOwner(base: string, def: OutputKindDef): string {
  const suffix = `-${def.fileKind}.txt`
  return base.slice(0, base.length - suffix.length)
}

function registrySightings(walk: WalkResult, identity: ActiveIdentity | null): DumpSighting[] {
  return OUTPUT_KINDS.map((def) => {
    const candidates: SightingCandidate[] = []
    for (const file of walk.files) {
      if (file.format !== 'outputDump') continue
      const base = baseName(file.relPath)
      if (!isOutputFileName(def, base)) continue
      // Tokenized forms belong to the verified families; one file is never two sightings.
      if (matchesFamilyShape(base)) continue
      candidates.push({ file, owner: registryOwner(base, def) })
    }
    return sightingOf({
      id: def.id,
      origin: 'registry',
      token: null,
      fileKind: def.fileKind,
      supported: def.status === 'supported',
      candidates,
      identity
    })
  })
}

/** Group one family's walked files by their name token ('' for the tokenless forms). */
function familyGroups(walk: WalkResult, family: DumpFamilyId): Map<string, SightingCandidate[]> {
  const groups = new Map<string, SightingCandidate[]>()
  for (const file of walk.files) {
    const shape = matchFamilyShape(baseName(file.relPath))
    if (shape?.family !== family) continue
    if (!familyLocationOk(family, file.relPath)) continue
    const key = shape.token ?? ''
    const list = groups.get(key)
    const candidate = { file, owner: shape.owner }
    if (list === undefined) groups.set(key, [candidate])
    else list.push(candidate)
  }
  return groups
}

function familySightings(walk: WalkResult, identity: ActiveIdentity | null): DumpSighting[] {
  const out: DumpSighting[] = []
  for (const def of DUMP_FAMILIES) {
    const groups = familyGroups(walk, def.id)
    if (groups.size === 0) {
      // The baseline sighting: the reader exists, nothing of this family was seen.
      out.push(sightingOf({ id: def.id, origin: 'family', token: null, fileKind: def.label, supported: true, candidates: [], identity }))
      continue
    }
    for (const token of [...groups.keys()].sort()) {
      out.push(sightingOf({
        id: def.id,
        origin: 'family',
        token: token === '' ? null : token,
        fileKind: token === '' ? def.label : `${def.label} (${token})`,
        supported: true,
        candidates: groups.get(token) ?? [],
        identity
      }))
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Reads: only OWNED sightings are ever read, and every read passes the lstat gate.
// ---------------------------------------------------------------------------

type GateResult = { ok: true; text: string } | { ok: false; error: 'unsafe' | 'unreadable' }

/**
 * The injected read gate (item 3): lstat the exact path first — a non-file (a symlink swapped
 * in after the walk, a vanished file) is refused here, so the testable half of the boundary is
 * this function. The live binding hardens readDumpText itself a second time.
 */
async function readGate(opts: InventoryOptions, relPath: string): Promise<GateResult> {
  const path = `${opts.root}/${relPath}`
  const probe = await opts.deps.lstat(path)
  if (probe === null) return { ok: false, error: 'unreadable' }
  if (probe.kind !== 'file') return { ok: false, error: 'unsafe' }
  const text = await opts.deps.readDumpText(path)
  return text === null ? { ok: false, error: 'unreadable' } : { ok: true, text }
}

async function readAchievements(opts: InventoryOptions, dumps: DumpSighting[]): Promise<AchievementsReading> {
  const sighting = dumps.find((d) => d.id === 'achievements' && d.ownership === 'owned')
  const chosenRel = sighting?.chosenRel ?? null
  if (chosenRel === null) {
    return { found: false, rows: null, earnedClassUnlocks: null, error: null }
  }
  try {
    const gate = await readGate(opts, chosenRel)
    if (!gate.ok) return { found: true, rows: null, earnedClassUnlocks: null, error: gate.error }
    const dump = parseAchievementsDump(gate.text)
    return {
      found: true,
      rows: dump.rows.length,
      earnedClassUnlocks: classUnlockClaims(dump).length,
      error: null
    }
  } catch (err) {
    return { found: true, rows: null, earnedClassUnlocks: null, error: codeOf(err) }
  }
}

interface ReadingShell {
  id: string
  token: string | null
  label: string
  updatedAt: string | null
}

function spellListReading(shell: ReadingShell, text: string): DumpReading {
  const parsed = parseLevelSpellDump(text)
  if (!parsed.ok) return { ...shell, state: 'parse-error', error: parsed.error, rows: null }
  return { ...shell, state: 'read', error: null, rows: parsed.rows.length, spellRows: parsed.rows }
}

function factionsReading(shell: ReadingShell, text: string): DumpReading {
  const parsed = parseFactionsDump(text)
  if (!parsed.ok) return { ...shell, state: 'parse-error', error: parsed.error, rows: null }
  return { ...shell, state: 'read', error: null, rows: parsed.rows.length, factionRows: parsed.rows }
}

function recipesReading(shell: ReadingShell, text: string): DumpReading {
  const parsed = parseRecipesDump(text)
  if (!parsed.ok) return { ...shell, state: 'parse-error', error: parsed.error, rows: null }
  return { ...shell, state: 'read', error: null, rows: parsed.rows.length, recipeRows: parsed.rows }
}

function lootFilterReading(shell: ReadingShell, text: string): DumpReading {
  const parsed = parseLootFilterIni(text)
  if (!parsed.ok) return { ...shell, state: 'parse-error', error: parsed.error, rows: null }
  return { ...shell, state: 'read', error: null, rows: parsed.rows.length, lootRows: parsed.rows }
}

function combatIniReading(shell: ReadingShell, text: string): DumpReading {
  const combat = parseCombatIni(text)
  const rows = [combat.AttackOnAssist, combat.UseImpliedHealing, combat.AutoAttackRangeAutoSwitch]
    .filter((v) => v !== null).length
  return { ...shell, state: 'read', error: null, rows, combat }
}

function applyReader(shell: ReadingShell, id: string, text: string): DumpReading {
  switch (id) {
    case 'classSpellbook':
    case 'classMissing':
      return spellListReading(shell, text)
    case 'factionsDump':
      return factionsReading(shell, text)
    case 'recipes':
      return recipesReading(shell, text)
    case 'lootFilter':
      return lootFilterReading(shell, text)
    case 'combatIni':
      return combatIniReading(shell, text)
    default:
      return { ...shell, state: 'unreadable', error: 'unknown-family', rows: null }
  }
}

async function readFamilySighting(opts: InventoryOptions, sighting: DumpSighting): Promise<DumpReading> {
  const shell: ReadingShell = {
    id: sighting.id,
    token: sighting.token,
    label: sighting.fileKind,
    updatedAt: sighting.updatedAt
  }
  if (sighting.chosenRel === null) {
    return { ...shell, state: 'unreadable', error: 'not-chosen', rows: null }
  }
  try {
    const gate = await readGate(opts, sighting.chosenRel)
    if (!gate.ok) return { ...shell, state: 'unreadable', error: gate.error, rows: null }
    return applyReader(shell, sighting.id, gate.text)
  } catch (err) {
    return { ...shell, state: 'unreadable', error: codeOf(err), rows: null }
  }
}

async function readFamilySightings(opts: InventoryOptions, dumps: DumpSighting[]): Promise<DumpReading[]> {
  const out: DumpReading[] = []
  for (const sighting of dumps) {
    if (sighting.origin !== 'family' || sighting.ownership !== 'owned') continue
    opts.signal.throwIfAborted()
    out.push(await readFamilySighting(opts, sighting))
  }
  return out
}

export async function collectGameFileInventory(opts: InventoryOptions): Promise<GameFileInventory> {
  opts.signal.throwIfAborted()
  const walk = await boundedWalk({
    root: opts.root,
    logsDirName: opts.logsDirName,
    mapsDirName: opts.mapsDirName,
    deps: opts.deps,
    budget: opts.budget ?? DEFAULT_WALK_BUDGET,
    signal: opts.signal
  })
  const dumps = [...registrySightings(walk, opts.identity), ...familySightings(walk, opts.identity)]
  const achievements = await readAchievements(opts, dumps)
  const readings = await readFamilySightings(opts, dumps)
  return {
    root: opts.root,
    rootAvailable: walk.rootAvailable,
    rootState: walk.rootState,
    identity: opts.identity,
    logsAvailable: walk.logsDirSeen,
    walk,
    dumps,
    achievements,
    readings
  }
}