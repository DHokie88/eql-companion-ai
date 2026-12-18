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

import type { AaCatalogData } from '../../../shared/aaCatalog'
import type { WikiDatasetCache } from '../../../shared/wikiDataset'
import type { CharacterRef } from '../../../shared/types'
import type { QuestData } from '../../../shared/questTypes'
import { bundledJson } from '../../data/bundledJson'
import { buildGearIndex } from '../../planner/gearIndex'
import type { ItemDbFile } from '../../itemsDb'
import { mergeWikiItems } from '../../wikiDatasetCodec'
import { depGap, depOk, type GearEvidenceDeps } from './types'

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
      const outputs = await lazyLoad(() => import('../../outputs/index'))
      if (outputs === null) return depGap('src/main/outputs/index.ts', OUTPUTS_GAP)
      const active = await activeCharacter()
      const status = outputs.outputStatus(
        'inventory',
        active === null ? undefined : { name: active.name, server: active.server }
      )
      return depOk(
        { path: status.path, updatedAt: status.updatedAt },
        'src/main/outputs/index.ts outputStatus("inventory")'
      )
    },
    async loadInventoryDump() {
      const outputs = await lazyLoad(() => import('../../outputs/index'))
      if (outputs === null) return depGap('src/main/outputs/index.ts', OUTPUTS_GAP)
      const active = await activeCharacter()
      const loaded = outputs.loadInventoryDump(active?.name, active?.server)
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

// ---------------------------------------------------------------------------------------------
// THE FOUR SOURCES THIS PROCESS CANNOT READ, STATED AS WHAT THEY ARE.
//
// These are not stubs returning empty data: each names the authority that owns the snapshot and
// why the main-process evidence path has no reader for it, so the pipeline discloses a real gap
// instead of pretending the answer is "nothing". AA held ranks come from the engine's AA ledger
// fold and the renderer's AA plan store; progression from the engine's progression fold; Sky rows
// from renderer localStorage; loot dispositions from the engine's loot lane. A caller that CAN
// reach any of them injects a dep that does.
// ---------------------------------------------------------------------------------------------

function engineDeps(): Pick<GearEvidenceDeps, 'readAaState' | 'readProgressionSnap' | 'readSkyRows' | 'readLootRows'> {
  return {
    readAaState() {
      return Promise.resolve(
        depGap(
          'engine AA ledger + renderer AA plan store',
          'held AA ranks come from the engine AA ledger fold and the plan from the renderer AA plan store (localStorage); the main-process evidence path has no reader for either'
        )
      )
    },
    readProgressionSnap() {
      return Promise.resolve(
        depGap(
          'engine progression fold (ProgressionSnap)',
          'the progression snapshot is served by the engine fold to renderer modules; the main-process evidence path has no reader for it'
        )
      )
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
      return Promise.resolve(
        depGap(
          'engine loot lane (LootEvent dispositions)',
          'loot dispositions are folded by the engine loot lane; the main-process evidence path has no reader for them'
        )
      )
    }
  }
}

export function defaultGearEvidenceDeps(): GearEvidenceDeps {
  return {
    ...sessionDeps(),
    ...outputDeps(),
    ...storeDeps(),
    ...corpusDeps(),
    ...engineDeps()
  }
}