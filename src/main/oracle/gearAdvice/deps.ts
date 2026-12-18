// ============================================================================
// gearAdvice default deps — every runtime source wired to the REAL in-app
// module the task names, loaded lazily behind try/catch.
//
// WHY LAZY: session.ts, outputs/index.ts, storePlans.ts, store.ts and
// wornFocusCurrent.ts all reach the Electron layer (channel.ts reads
// `app.isPackaged` at module scope), so their module graphs cannot be
// evaluated outside the running app. A static import here would take the
// whole evidence pipeline down with them. Lazy import + catch means: inside
// the app the real modules load and their real functions run; anywhere else
// the dep answers `unavailable` with the EXACT reason, which the pipeline
// discloses as a gap. That is the contract's missing-source behaviour, not a
// stub: no dep below fabricates data or short-circuits to a constant.
//
// The pure modules (gearIndex, bundledJson, epics, optimizer, ...) are
// imported by the step modules directly; only runtime sources live here.
//
// THE FIVE GROUPS BELOW ARE ONE DEPS OBJECT SPLIT FOR READABILITY: each
// group owns the deps that share a module graph, so a group's loading rule is
// stated once instead of repeated per method.
// ============================================================================

import { isClassAbbr, MAX_COMBO_SLOTS, type ComboSnap } from '../../../shared/classCombo'
import type { AaCatalogData } from '../../../shared/aaCatalog'
import type { WikiDatasetCache } from '../../../shared/wikiDataset'
import type { CharacterRef, LootSnap } from '../../../shared/types'
import type { LootDisposition } from '../../../shared/logEvents'
import type { ProgressionSnap } from '../../../shared/progressionTypes'
import type { QuestData } from '../../../shared/questTypes'
import { bundledJson } from '../../data/bundledJson'
import { buildGearIndex } from '../../planner/gearIndex'
import type { ItemDbFile } from '../../itemsDb'
import { mergeWikiItems } from '../../wikiDatasetCodec'
import { depGap, depOk, type DepOutcome, type GearEvidenceDeps, type LoggedAa, type LootRowFact } from './types'

const SESSION_GAP =
  'src/main/session.ts cannot load outside the running app (its module graph reaches the Electron window/channel layer)'
const OUTPUTS_GAP =
  'src/main/outputs/index.ts cannot load outside the running app (its registry reaches the Electron channel layer)'
const STORE_GAP =
  'src/main/store.ts / storePlans.ts cannot load outside the running app (electron-store reads app.getPath at module scope)'

async function lazyLoad<T>(load: () => Promise<T>): Promise<T | null> {
  try {
    return await load()
  } catch {
    return null
  }
}

function describe(err: unknown): string {
  return err instanceof Error ? err.name : 'Unavailable'
}

/** The bundled corpus, wiki-merged exactly when a cache is loaded (ipc/planner.ts's shape). */
async function sessionCorpus(): Promise<{ file: ItemDbFile; source: string }> {
  const base = bundledJson('items') as ItemDbFile
  const wiki = await lazyLoad(() => import('../../wikiDataset'))
  const cache: WikiDatasetCache | null = wiki === null ? null : wiki.activeWikiCache()
  const file = mergeWikiItems(base, cache)
  const source = cache === null
    ? 'the bundled items.json corpus via src/main/data/bundledJson.ts'
    : 'the bundled items.json corpus merged with the loaded wiki dataset cache (src/main/wikiDatasetCodec.ts mergeWikiItems)'
  return { file, source }
}

async function activeCharacter(): Promise<CharacterRef | null> {
  const session = await lazyLoad(() => import('../../session'))
  return session === null ? null : session.getActiveCharacter()
}

/** src/main/session.ts — who is being tailed, and the store id they are filed under. */
function sessionDeps(): Pick<GearEvidenceDeps, 'getActiveCharacter' | 'activeCharId'> {
  return {
    async getActiveCharacter() {
      const session = await lazyLoad(() => import('../../session'))
      if (session === null) return depGap('src/main/session.ts', SESSION_GAP)
      return depOk(session.getActiveCharacter(), 'src/main/session.ts getActiveCharacter()')
    },
    async activeCharId() {
      const session = await lazyLoad(() => import('../../session'))
      if (session === null) return depGap('src/main/session.ts', SESSION_GAP)
      return depOk(session.activeCharId(), 'src/main/session.ts activeCharId()')
    }
  }
}

/** src/main/outputs/index.ts — the /outputfile inventory dump and its status. */
function outputDeps(): Pick<GearEvidenceDeps, 'outputStatus' | 'loadInventoryDump'> {
  return {
    async outputStatus() {
      const who = await activeCharacter()
      if (!who?.name?.trim() || !who.server?.trim()) {
        return depGap('src/main/session.ts', 'no validated active character for inventory status')
      }
      const outputs = await lazyLoad(() => import('../../outputs/index'))
      if (outputs === null) return depGap('src/main/outputs/index.ts', OUTPUTS_GAP)
      const status = outputs.outputStatus(
        'inventory',
        { name: who.name, server: who.server }
      )
      return depOk(
        { path: status.path, updatedAt: status.updatedAt },
        'src/main/outputs/index.ts outputStatus("inventory")'
      )
    },
    async loadInventoryDump() {
      const who = await activeCharacter()
      if (!who?.name?.trim() || !who.server?.trim()) {
        return depGap('src/main/session.ts', 'no validated active character for inventory')
      }
      const outputs = await lazyLoad(() => import('../../outputs/index'))
      if (outputs === null) return depGap('src/main/outputs/index.ts', OUTPUTS_GAP)
      const loaded = outputs.loadInventoryDump(who.name, who.server)
      return depOk(
        loaded,
        'src/main/outputs/index.ts loadInventoryDump() (the /outputfile inventory dump)'
      )
    }
  }
}

/** src/main/storePlans.ts + src/main/store.ts + wornFocusCurrent.ts — the saved documents. */
function storeDeps(): Pick<GearEvidenceDeps, 'getPlans' | 'getProgress' | 'currentWornFocus'> {
  return {
    async getPlans() {
      const [plans, session] = await Promise.all([
        lazyLoad(() => import('../../storePlans')),
        lazyLoad(() => import('../../session'))
      ])
      if (plans === null) return depGap('src/main/storePlans.ts', STORE_GAP)
      if (session === null) return depGap('src/main/session.ts', SESSION_GAP)
      const charId = session.activeCharId()
      return depOk(
        {
          gearSets: plans.getGearSets(charId),
          exaltPlans: plans.getExaltPlans(charId),
          wishlist: plans.getWishlist(charId)
        },
        'src/main/storePlans.ts getGearSets()/getExaltPlans()/getWishlist()'
      )
    },
    async getProgress() {
      const [store, session] = await Promise.all([
        lazyLoad(() => import('../../store')),
        lazyLoad(() => import('../../session'))
      ])
      if (store === null) return depGap('src/main/store.ts', STORE_GAP)
      if (session === null) return depGap('src/main/session.ts', SESSION_GAP)
      return depOk(store.getProgress(session.activeCharId()), 'src/main/store.ts getProgress()')
    },
    async currentWornFocus() {
      const worn = await lazyLoad(() => import('../../planner/wornFocusCurrent'))
      if (worn === null) return depGap('src/main/planner/wornFocusCurrent.ts', SESSION_GAP)
      return depOk(worn.currentWornFocus(), 'src/main/planner/wornFocusCurrent.ts currentWornFocus()')
    }
  }
}

/** The committed corpora: the gear index over the merged item corpus, the quest catalog, the AA catalog. */
function corpusDeps(): Pick<GearEvidenceDeps, 'readGearIndex' | 'loadQuestCatalog' | 'loadAaCatalog'> {
  return {
    async readGearIndex() {
      try {
        const corpus = await sessionCorpus()
        const index = buildGearIndex(corpus.file)
        return depOk(index, `src/main/planner/gearIndex.ts buildGearIndex over ${corpus.source}`)
      } catch (err) {
        return depGap(
          'src/main/planner/gearIndex.ts buildGearIndex',
          `the committed item corpus could not be loaded in this context: ${describe(err)}`
        )
      }
    },
    loadQuestCatalog() {
      try {
        const quests = bundledJson('quests') as QuestData
        return Promise.resolve(
          depOk(quests, 'the bundled quests.json catalog via src/main/data/bundledJson.ts')
        )
      } catch (err) {
        return Promise.resolve(
          depGap('bundled quests.json', `the quest catalog could not be loaded in this context: ${describe(err)}`)
        )
      }
    },
    async loadAaCatalog() {
      try {
        // The same committed-JSON read shape src/main/oracle/catalog.ts uses for the bundled
        // snapshots: the AA catalog ships in the box, it is never fetched. One assertion, not a
        // double one: the JSON's inferred `section: string` is wider than `AaSection`, so the
        // target is assignable to the source and a single `as` is the whole correction.
        const mod = await import('../../../renderer/src/data/eqlegends/aaCatalog.json')
        const catalog = mod.default as AaCatalogData
        return depOk(
          catalog,
          'the committed AA catalog snapshot (src/renderer/src/data/eqlegends/aaCatalog.json)'
        )
      } catch (err) {
        return depGap(
          'src/renderer/src/data/eqlegends/aaCatalog.json',
          `the AA catalog could not be loaded in this context: ${describe(err)}`
        )
      }
    }
  }
}

type SnapshotReader = (id: string, only?: readonly string[]) => Promise<{ state: unknown } | null>

async function readEngine(id: string, only?: readonly string[]) {
  const shim = await import('../../dataServer/serveShim')
  return only ? shim.serveModuleSnapshotOnly(id, only) : shim.serveModuleSnapshot(id)
}

async function snapshotFact<T>(read: SnapshotReader, id: string, project: (state: unknown) => T | undefined, only?: readonly string[]): Promise<DepOutcome<T>> {
  const source = `engine ${id}${only ? ` (${only.join(', ')})` : ''}`
  try {
    const snap = await read(id, only)
    if (snap === null) return depGap(source, 'the engine did not serve a snapshot')
    const value = project(snap.state)
    return value === undefined ? depGap(source, 'the snapshot lacks the required fields') : depOk(value, source)
  } catch (err) {
    return depGap(source, `the snapshot could not be read: ${describe(err)}`)
  }
}

function activeCombo(state: unknown): ComboSnap['current'] | undefined {
  const { current } = state as Pick<ComboSnap, 'current'>
  if (current === null) return null
  if (!Array.isArray(current.slots) || current.slots.length > MAX_COMBO_SLOTS) return undefined
  return current.slots.every(slot => Array.isArray(slot.candidates) && slot.candidates.every(isClassAbbr))
    ? current : undefined
}

function loggedAa(state: unknown): LoggedAa | undefined {
  const { aaGains, aaSpends } = state as LoggedAa
  if (!Array.isArray(aaGains) || !Array.isArray(aaSpends)) return undefined
  if (!aaGains.every(g => Number.isFinite(g.ts) && Number.isFinite(g.nowHave) && Number.isFinite(g.amount))) return undefined
  if (!aaSpends.every(s => typeof s.ability === 'string' && Number.isFinite(s.ts) && Number.isFinite(s.cost)
    && (s.rank === undefined || Number.isInteger(s.rank)))) return undefined
  return { aaGains, aaSpends }
}

function progressionSnapshot(state: unknown): ProgressionSnap | undefined {
  const snap = state as ProgressionSnap
  if (![snap.lastTs, snap.windowStart, snap.dropped].every(Number.isFinite)) return undefined
  const groups = [
    [snap.expTs, snap.expPct, snap.expFlag], [snap.killTs, snap.killZone, snap.killCredit],
    [snap.zoneStart, snap.zoneEnd, snap.zoneName], [snap.offlineStart, snap.offlineEnd, snap.offlineCamped],
    [snap.levelTs, snap.levelValue], [snap.aaGainTs, snap.aaGainAmount],
    [snap.witnessTs], [snap.recentKills], [snap.lootTs], [snap.doorTs], [snap.rebirthTs ?? []]
  ]
  return groups.every(group => group.every(col => Array.isArray(col) && col.length === group[0].length))
    ? snap : undefined
}

const DISPOSITIONS = new Set<LootDisposition>(['currency', 'sold', 'hoard', 'depot', 'combined', 'destroyed'])

function lootRows(state: unknown): LootRowFact[] | undefined {
  if (!Array.isArray(state)) return undefined
  const rows: LootRowFact[] = []
  for (const { item, disposition } of state as LootSnap) {
    if (typeof item !== 'string' || (disposition !== undefined && !DISPOSITIONS.has(disposition))) return undefined
    rows.push(disposition === undefined ? { name: item } : { name: item, disposition })
  }
  return rows
}

function engineDeps(read: SnapshotReader): Pick<GearEvidenceDeps, 'readActiveCombo' | 'readAaState' | 'readProgressionSnap' | 'readSkyRows' | 'readLootRows'> {
  return {
    readActiveCombo() {
      return snapshotFact(read, 'combo', activeCombo, ['current'])
    },
    readAaState() {
      return snapshotFact(read, 'leveling', loggedAa, ['aaGains', 'aaSpends'])
    },
    readProgressionSnap() {
      return snapshotFact(read, 'progression', progressionSnapshot)
    },
    readSkyRows() {
      return Promise.resolve(
        depGap(
          'renderer Sky overlay rows (eq.skyOverlay.rows)',
          'the Sky overlay rows live in renderer localStorage and are not readable from the main process'
        )
      )
    },
    readLootRows() {
      return snapshotFact(read, 'loot', lootRows)
    }
  }
}

export function defaultGearEvidenceDeps(read: SnapshotReader = readEngine): GearEvidenceDeps {
  return {
    ...sessionDeps(),
    ...outputDeps(),
    ...storeDeps(),
    ...corpusDeps(),
    ...engineDeps(read)
  }
}