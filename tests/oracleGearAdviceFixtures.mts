// Synthetic inputs shared by the gear evidence tests. No live session or files.
import type { ClassAbbr, ComboInterval } from '../src/shared/classCombo'
import type { GearRow } from '../src/shared/planner/gear'
import type { ExaltPlan } from '../src/shared/planner/types'
import { EMPTY_WISHLIST } from '../src/shared/planner/wishlist'
import type { QuestData } from '../src/shared/questTypes'
import type { ProgressState } from '../src/shared/progressState'
import {
  parseItemName,
  parsePlace,
  type InventoryDump,
  type InventoryEntry
} from '../src/shared/outputs/inventory'
import type { LoadedInventoryDump } from '../src/main/outputs/index'
import type { GearEvidenceDeps, GearEvidenceRecord } from '../src/main/oracle/gearAdvice/index'
import { depGap, depOk } from '../src/main/oracle/gearAdvice/types'

// ---------------------------------------------------------------------------------------------
// FIXTURES
// ---------------------------------------------------------------------------------------------

export function gapDeps(): GearEvidenceDeps & { calls: string[] } {
  const calls: string[] = []
  const gap = <T,>(source: string) => async (): Promise<ReturnType<typeof depGap<T>>> => {
    calls.push(source)
    return depGap<T>(source, `synthetic gap for ${source}`)
  }
  return {
    calls,
    getActiveCharacter: gap('session'),
    activeCharId: gap('session'),
    outputStatus: gap('outputs'),
    loadInventoryDump: gap('outputs'),
    getPlans: gap('storePlans'),
    getProgress: gap('store'),
    currentWornFocus: gap('wornFocus'),
    readActiveCombo: gap('combo'),
    readGearIndex: gap('gearIndex'),
    loadQuestCatalog: gap('quests'),
    loadAaCatalog: gap('aaCatalog'),
    readAaState: gap('aaState'),
    readProgressionSnap: gap('progression'),
    readSkyRows: gap('sky'),
    readLootRows: gap('loot')
  }
}

export function gearRow(name: string, slots: GearRow['slots'], stats: GearRow['stats'], classes: GearRow['classes'] = []): GearRow {
  return {
    key: name.toLowerCase(),
    name,
    searchKey: name.toLowerCase(),
    slots,
    classes,
    races: ['ALL'],
    flags: [],
    quest: false,
    playerCrafted: false,
    stats,
    effects: []
  }
}

export function gearIndex(rows: GearRow[]) {
  return {
    version: 1,
    scrapedAt: '2026-12-01',
    rows,
    stats: {
      pages: rows.length,
      aliasKeys: 0,
      slotless: 0,
      duplicatePages: 0,
      weaponRows: 0,
      effectRows: 0,
      spellJoined: 0,
      socketless: 0,
      voidSynthRows: 0,
      statValues: 0,
      percentValues: 0,
      rangeTexts: 0,
      eraDerivedRows: 0,
      qualifiedDamageRows: 0,
      qualifiedDamageLines: {},
      unindexedStatKeys: {},
      unreadableStatKeys: {},
      unknownSlotTokens: []
    },
    itemTypeIndex: null
  }
}

function entry(location: string, name: string, count = 1): InventoryEntry {
  return {
    section: 'Location',
    location,
    place: parsePlace(location),
    path: [],
    name,
    parsedName: parseItemName(name),
    itemId: 0,
    count,
    slots: 0,
    empty: false,
    children: [],
    orphan: false,
    line: 0
  }
}

function loadedDump(entries: InventoryEntry[]): LoadedInventoryDump {
  const dump: InventoryDump = {
    items: entries,
    keyRing: [],
    unknownSections: [],
    malformed: [],
    sections: ['Location'],
    sectionShapes: { Location: 'items' }
  }
  return { path: '/synthetic/inventory.txt', loadedAt: '2026-12-17T00:00:00.000Z', dump }
}

function exaltPlan(classes: ClassAbbr[], name = 'War plan'): ExaltPlan {
  return { id: 'p1', name, classes, createdAt: 0, updatedAt: 0, slots: {} }
}

export const EMPTY_PROGRESS: ProgressState = {
  inventory: {},
  completedQuests: []
}

export function findByTitle(records: readonly GearEvidenceRecord[], title: string): GearEvidenceRecord | undefined {
  return records.find((r) => r.title === title)
}

export const WEAK_HEAD = gearRow('Leather Cap', ['HEAD'], { AC: 3, HP: 2 })
export const STRONG_HEAD = gearRow('Plate Skullcap', ['HEAD'], { AC: 30, HP: 20, STA: 5 }, ['WAR'])
export const OFF_CLASS_HEAD = gearRow('Holy Hat', ['HEAD'], { WIS: 20 }, ['CLR'])

export function combo(...slots: ClassAbbr[][]): ComboInterval {
  return {
    id: 'ci1', startTs: 1, startLo: 1, startHi: 1, endTs: null, endLo: null, endHi: null,
    startReason: 'logStart', expectedSlots: 2, levelLo: null, levelHi: null, evidenceCount: 1, userLocked: false,
    slots: slots.map(candidates => ({ candidates, confidence: 0.8, provenance: 'inferred', because: [] }))
  }
}

export function upgradesDeps(): GearEvidenceDeps {
  const deps = gapDeps()
  deps.getActiveCharacter = async () => depOk({ name: 'Tester', server: 'freeport', logPath: '/x' }, 'session')
  deps.activeCharId = async () => depOk('tester', 'session')
  deps.readActiveCombo = async () => depOk(combo(['WAR'], ['CLR', 'BRD']), 'engine combo.current')
  deps.getPlans = async () => depOk(
    { gearSets: [], exaltPlans: [exaltPlan(['WAR'])], wishlist: EMPTY_WISHLIST },
    'storePlans'
  )
  deps.getProgress = async () => depOk(EMPTY_PROGRESS, 'store')
  deps.loadInventoryDump = async () => depOk(loadedDump([entry('Head', 'Leather Cap')]), 'outputs')
  deps.outputStatus = async () => depOk({ path: '/synthetic/inventory.txt', updatedAt: '2026-12-17T00:00:00.000Z' }, 'outputs')
  deps.readGearIndex = async () => depOk(gearIndex([WEAK_HEAD, STRONG_HEAD, OFF_CLASS_HEAD]), 'gearIndex')
  return deps
}

export function epicDeps(): GearEvidenceDeps {
  const deps = upgradesDeps()
  deps.readActiveCombo = async () => depOk(combo(['CLR'], ['WAR', 'BRD']), 'engine combo.current')
  const catalog: QuestData = {
    scrapedAt: '2026-12-01',
    source: 'synthetic',
    quests: [{
      name: 'Cleric Epic Quest',
      page: 'Cleric Epic Quest',
      requiredItems: ['Fire Beetle Eye'],
      steps: ['Hand in three Fire Beetle Eyes.', 'Return to your trainer.']
    }]
  }
  deps.loadQuestCatalog = async () => depOk(catalog, 'quests')
  deps.getPlans = async () => depOk(
    { gearSets: [], exaltPlans: [exaltPlan(['CLR'])], wishlist: EMPTY_WISHLIST },
    'storePlans'
  )
  deps.getProgress = async () => depOk(
    { ...EMPTY_PROGRESS, questPins: [{ page: 'Cleric Epic Quest', pinnedAt: 0, ticks: [0] }] },
    'store'
  )
  deps.loadInventoryDump = async () => depOk(
    loadedDump([entry('Head', 'Leather Cap'), entry('General 1', 'Fire Beetle Eye', 2)]),
    'outputs'
  )
  return deps
}
