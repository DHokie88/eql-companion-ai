// ============================================================================
// gearAdvice gear steps — the character anchor, the equipped read, and the
// ranked-upgrade computation. Every number here comes from a REAL in-app
// function run over REAL data: wornSet/unknownCells over the dump's hosts,
// archetypeOf/profileWeights over the classes on record, upgradesFor +
// rankUpgrades over the committed gear index, upgradeVerdict per top row,
// farmPlan over each row's own wikiSources, gearProcText for procs, and
// scaleGearRow for the tier a worn item states. Nothing is summarized prose
// and nothing is recomputed by hand.
//
// KIND LAW: every record below describes THIS character's gear, so all of them
// are kind 'character'. 'notes' is reserved for the meta/gap/sources disclosure
// the entrypoint adds, never for a gear fact.
// ============================================================================

import type { BuildWeights } from '../../../shared/build/profiles'
import type { GearRow } from '../../../shared/planner/gear'
import type { PlanSlotId } from '../../../shared/planner/types'
import type { InventoryHost } from '../../../shared/planner/inventorySlots'
import type { WornFocus } from '../../../shared/wornFocus'
import { archetypeOf, profileWeights } from '../../../shared/build/profiles'
import { BUILD_CELLS, unknownCells, wornSet, type WornHost } from '../../../shared/build/wornSet'
import { farmPlan, upgradeVerdict, type FarmSource, type FarmZone } from '../../../shared/build/upgradeFinder'
import { rankUpgrades, upgradesFor, type BuildContext, type CellUpgrade } from '../../../shared/build/optimizer'
import { gearProcText } from '../../../shared/planner/gearProc'
import { scaleGearRow } from '../../../shared/planner/gearScale'
import { upgradeStateForTier } from '../../../shared/itemUpgrade'
import { itemKey } from '../../itemsDb'
import { equippedEvidence, recordOutcome } from './equipped'
import { joinCapped, makeRecord } from './records'
import type { ClassEvidence, EquippedEvidence, GearRun } from './types'

const GEAR_ATTRIBUTION =
  'EQ Oracle gear planner: src/shared/build/optimizer.ts + upgradeFinder.ts + wornSet.ts over src/main/planner/gearIndex.ts'

export async function characterStep(run: GearRun): Promise<void> {
  const [character, charId] = await Promise.all([run.facts.character(), run.facts.charId()])
  recordOutcome(run, character)
  recordOutcome(run, charId)
  if (character.status !== 'ok') return
  if (character.value === null) {
    run.gap('src/main/session.ts', 'no character is being tailed right now (getActiveCharacter() returned null), so every character-scoped record is unavailable for this question')
    return
  }
  const cls = await run.facts.classEvidence()
  recordOutcome(run, cls)
  const lines = [`Character: ${character.value.name.trim()}@${character.value.server.trim()}`]
  if (charId.status === 'ok' && charId.value !== 'none') lines.push(`Store id: ${charId.value}`)
  lines.push(cls.status === 'ok'
    ? `Active classes: ${cls.value.classes.join(', ')} from the ${cls.value.provenance}`
    : 'Active classes: unknown (no resolved active combo)')
  run.add(makeRecord({
    kind: 'character',
    title: 'Active character',
    text: lines.join('\n'),
    attribution: 'EQ Oracle session state (src/main/session.ts)',
    date: null,
    url: null
  }))
}

export async function equippedStep(run: GearRun): Promise<void> {
  const evidence = await equippedEvidence(run)
  const status = await run.facts.dumpStatus()
  recordOutcome(run, status)
  if (evidence === null) {
    if (status.status === 'ok' && status.value.path === null) {
      run.gap('src/main/outputs/index.ts', 'no /outputfile inventory dump exists for this character yet; the equipped set, held counts and ownership are unknown until the client writes one')
    }
    return
  }
  const lines = evidence.hosts.map(hostLine)
  lines.push(`Cells filled: ${String(evidence.hosts.length)} of ${String(BUILD_CELLS.length)}`)
  lines.push(`Owned distinct item keys: ${String(evidence.ownedKeys)}`)
  if (evidence.uncountedRings.length > 0) {
    lines.push(`Keyring categories the ownership fold left uncounted: ${evidence.uncountedRings.join(', ')}`)
  }
  run.add(makeRecord({
    kind: 'character',
    title: 'Equipped items and ownership',
    text: joinCapped(lines, 26),
    attribution: 'EQ Oracle inventory dump (src/main/outputs/index.ts) folded by src/shared/planner/inventorySlots.ts equippedHosts() and src/shared/planner/ownership.ts ownershipPayload()',
    date: evidence.loadedAt,
    url: null
  }), 'front')
  await wornFocusRecord(run)
}

function hostLine(host: InventoryHost): string {
  return host.tier === undefined ? `${host.slot}: ${host.name}` : `${host.slot}: ${host.name} +${String(host.tier)}`
}

async function wornFocusRecord(run: GearRun): Promise<void> {
  const focus = await run.facts.wornFocus()
  recordOutcome(run, focus)
  if (focus.status !== 'ok') return
  const text = focus.value.length === 0
    ? 'Nothing worn carries a focus effect this app can read from the committed focus corpora.'
    : joinCapped(focus.value.slice(0, 8).map(focusLine), 8)
  run.add(makeRecord({
    kind: 'character',
    title: 'Worn focus effects',
    text,
    attribution: 'src/main/planner/wornFocusCurrent.ts over the committed item and focus corpora',
    date: null,
    url: null
  }))
}

function focusLine(f: WornFocus): string {
  const pct = f.minPct === f.maxPct ? `${String(f.minPct)}%` : `${String(f.minPct)}-${String(f.maxPct)}%`
  return `${f.effect} on ${f.item} (${pct})`
}

// ============================================================================
// The ranked upgrades
// ============================================================================

export async function upgradesStep(run: GearRun): Promise<void> {
  const index = await run.facts.gearIndex()
  recordOutcome(run, index)
  if (index.status !== 'ok') return
  const combo = await run.facts.classEvidence()
  if (combo.status !== 'ok') {
    run.gap('class evidence', 'no resolved active combo; ranked upgrades are withheld rather than guessed')
    return
  }
  const cls = combo.value
  const evidence = await equippedEvidence(run)
  const byKey = rowsByKey(index.value.rows)
  const hosts = wornHosts(evidence)
  const reading = wornSet(hosts, byKey)
  const unknown = unknownCells(reading.unknown)
  const weights = profileWeights(buildProfile(cls), cls.classes)
  const wornKeys = new Set(hosts.map((h) => h.key))
  const ctx: BuildContext = {
    classes: cls.classes,
    weights,
    wornKeys,
    unknownCells: unknown,
    perCell: 3
  }
  const ranked = rankUpgrades(upgradesFor(index.value.rows, reading.worn, BUILD_CELLS, ctx), 12)
  // Keep the ranking, farm locations and dated equipment together at the front.
  // A combined question may have room for only three gear citations.
  addFarmRecord(run, ranked, byKey)
  addRankedRecord({ run, ranked, cls, evidence, unknownCount: reading.unknown.length, hostCount: hosts.length })
  addVerdictRecord({
    run,
    ranked,
    classes: cls.classes,
    weights,
    worn: reading.worn,
    unknown,
    // THE WORN KEYS ARE ITEM KEYS, NOT CELL NAMES. `worn` is keyed by PlanSlotId, so
    // `new Set(worn.keys())` would hand upgradeVerdict a set of cells and every worn
    // item would read as "not worn" to the verdict's own comparison.
    wornKeys
  })
  addTierRecord(run, hosts, byKey)
  addProcRecord(run, ranked)
}

function rowsByKey(rows: readonly GearRow[]): Map<string, GearRow> {
  return new Map(rows.map((row) => [row.key, row]))
}

function wornHosts(evidence: EquippedEvidence | null): WornHost[] {
  if (evidence === null) return []
  return evidence.hosts.map((host) => {
    const out: WornHost = { slot: host.slot, key: itemKey(host.name), name: host.name }
    if (host.tier !== undefined) out.tier = host.tier
    return out
  })
}

/** The evidence path ranks under the archetype's honest default: healer for a pure priest, DPS otherwise. The app's Gear tab offers the third column; this record says which it used. */
function buildProfile(cls: ClassEvidence): 'tank' | 'dps' | 'heal' {
  const archetype = archetypeOf(cls.classes)
  return archetype.priest && !archetype.melee ? 'heal' : 'dps'
}

interface RankedRecordArgs {
  run: GearRun
  ranked: readonly CellUpgrade[]
  cls: ClassEvidence
  evidence: EquippedEvidence | null
  unknownCount: number
  hostCount: number
}

function addRankedRecord(a: RankedRecordArgs): void {
  const { run, ranked, cls, evidence } = a
  const header = [
    `Classes: ${cls.classes.join(', ')} from the ${cls.provenance}.`,
    `Weights: ${buildProfile(cls)} profile.`,
    evidence === null
      ? 'Worn set: UNKNOWN (no inventory dump); these rank against empty cells, which is a different and weaker claim.'
      : `Worn set: ${String(a.hostCount)} cells from the last dump${a.unknownCount === 0 ? '' : `; ${String(a.unknownCount)} worn item(s) the index could not score are excluded from verdicts`}.`
  ]
  const lines = ranked.length === 0
    ? ['No indexed item beats the worn set for these classes under these weights.']
    : ranked.map((up, i) => {
      const best = up.options[0]
      return `${String(i + 1)}. ${best.row.name} - ${up.cell} +${String(best.delta)} (score ${String(best.score)})`
    })
  const notes = 'Slot, class, Temporary-flag and two-hand restrictions are applied by the planner optimizer; worn rows are scaled to their stated +N tiers by src/shared/planner/gearScale.ts.'
  run.add(makeRecord({
    kind: 'character',
    title: 'Ranked gear upgrades',
    text: [...header, ...lines, notes].join('\n'),
    attribution: GEAR_ATTRIBUTION,
    date: null,
    url: null
  }), 'front')
}

interface VerdictRecordArgs {
  run: GearRun
  ranked: readonly CellUpgrade[]
  classes: ClassEvidence['classes']
  weights: BuildWeights
  worn: Map<PlanSlotId, GearRow | null>
  unknown: Set<PlanSlotId>
  wornKeys: ReadonlySet<string>
}

function addVerdictRecord(a: VerdictRecordArgs): void {
  if (a.ranked.length === 0) return
  const lines: string[] = []
  for (const up of a.ranked.slice(0, 3)) {
    const row = up.options[0].row
    const verdict = upgradeVerdict(row, {
      classes: a.classes,
      weights: a.weights,
      worn: a.worn,
      unknownCells: a.unknown,
      wornKeys: a.wornKeys
    })
    if (verdict === null) continue
    lines.push(`${row.name}: best cell ${verdict.cell}, gain ${String(verdict.delta)}, ${verdict.againstNothing ? 'against an empty cell' : 'replaces what is worn there'}`)
  }
  if (lines.length === 0) return
  a.run.add(makeRecord({
    kind: 'character',
    title: 'Upgrade verdicts, best cell',
    text: joinCapped(lines, 3),
    attribution: 'src/shared/build/upgradeFinder.ts upgradeVerdict()',
    date: null,
    url: null
  }))
}

function addFarmRecord(run: GearRun, ranked: readonly CellUpgrade[], byKey: Map<string, GearRow>): void {
  if (ranked.length === 0) return
  const zones = farmPlan(ranked, (key) => sourcesFor(byKey.get(key)), { maxZones: 6 })
  if (zones.length === 0) {
    run.gap('drop sources', 'the committed item pages for these upgrades state no drop sources (wikiSources), and the renderer mob-catalog inversion is not readable from the main evidence path')
    return
  }
  run.used('src/shared/build/upgradeFinder.ts farmPlan() over each row\'s own wikiSources')
  const lines = zones.map((zone: FarmZone) =>
    `${zone.zone}: ${zone.items.map((item) => `${item.row.name} (from ${item.mobs.join(', ')})`).join('; ')}`
  )
  run.add(makeRecord({
    kind: 'character',
    title: 'Where the upgrades drop',
    text: joinCapped(lines, 6),
    attribution: GEAR_ATTRIBUTION,
    date: null,
    url: null
  }), 'front')
}

function sourcesFor(row: GearRow | undefined): FarmSource[] {
  const sources = row?.wikiSources
  if (sources === undefined) return []
  return sources.map((source) => ({
    mob: source.mob,
    zones: source.zone === undefined ? [] : [source.zone]
  }))
}

function addTierRecord(run: GearRun, hosts: readonly WornHost[], byKey: Map<string, GearRow>): void {
  const lines: string[] = []
  for (const host of hosts) {
    if (host.tier === undefined || lines.length >= 4) continue
    const base = byKey.get(host.key)
    if (base === undefined) continue
    const scaled = scaleGearRow(base, upgradeStateForTier(host.tier))
    lines.push(`${host.name} +${String(host.tier)}: AC ${statText(base.stats.AC)} to ${statText(scaled.stats.AC)}, HP ${statText(base.stats.HP)} to ${statText(scaled.stats.HP)}`)
  }
  if (lines.length === 0) return
  run.add(makeRecord({
    kind: 'character',
    title: 'Worn items at their stated tier',
    text: lines.join('\n'),
    attribution: 'src/shared/planner/gearScale.ts scaleGearRow() + src/shared/itemUpgrade.ts upgradeStateForTier()',
    date: null,
    url: null
  }))
}

function statText(value: number | undefined): string {
  return value === undefined ? 'unstated' : String(value)
}

function addProcRecord(run: GearRun, ranked: readonly CellUpgrade[]): void {
  const lines: string[] = []
  for (const up of ranked) {
    if (lines.length >= 3) break
    const proc = gearProcText(up.options[0].row)
    if (proc.length > 0) lines.push(`${up.options[0].row.name}: ${proc}`)
  }
  if (lines.length === 0) return
  run.add(makeRecord({
    kind: 'character',
    title: 'Proc effects on top upgrades',
    text: joinCapped(lines, 3),
    attribution: 'src/shared/planner/gearProc.ts gearProcText()',
    date: null,
    url: null
  }))
}