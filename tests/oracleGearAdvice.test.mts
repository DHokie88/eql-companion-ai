// oracleGearAdvice.test.mts — the gear and progression evidence pipeline, driven
// entirely through INJECTED deps over synthetic fixtures. Every assertion here is
// a red/green on a REAL in-app function the pipeline calls: the optimizer's
// ranking and class filter, upgradeFinder's verdict, epics' key pieces and step
// summary, questProgress' step walk, lootDisposition's keep/acquisition split,
// skyQuestOverlay's ordering, skyQuestRewards' correction, progressionStats'
// range query and aaPlanner's plan arithmetic. Nothing is a docstring and nothing
// reads a live user file or the network.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ClassAbbr } from '../src/shared/classCombo'
import { EPIC_FACTS } from '../src/shared/epics'
import type { GearRow } from '../src/shared/planner/gear'
import type { ExaltPlan } from '../src/shared/planner/types'
import { EMPTY_WISHLIST } from '../src/shared/planner/wishlist'
import type { AaCatalogData } from '../src/shared/aaCatalog'
import type { ProgressionSnap } from '../src/shared/progressionTypes'
import type { QuestData } from '../src/shared/questTypes'
import type { SkyOverlayPayload } from '../src/shared/skyQuestOverlay'
import type { ProgressState } from '../src/shared/progressState'
import {
  parseItemName,
  parsePlace,
  type InventoryDump,
  type InventoryEntry
} from '../src/shared/outputs/inventory'
import type { LoadedInventoryDump } from '../src/main/outputs/index'
import { gearEvidence } from '../src/main/oracle/gearAdvice/index'
import type { GearEvidenceDeps, GearEvidenceRecord } from '../src/main/oracle/gearAdvice/index'
import { depGap, depOk } from '../src/main/oracle/gearAdvice/types'
import { MAX_TEXT } from '../src/main/oracle/gearAdvice/records'

// ---------------------------------------------------------------------------------------------
// FIXTURES
// ---------------------------------------------------------------------------------------------

function gapDeps(): GearEvidenceDeps & { calls: string[] } {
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
    readGearIndex: gap('gearIndex'),
    loadQuestCatalog: gap('quests'),
    loadAaCatalog: gap('aaCatalog'),
    readAaState: gap('aaState'),
    readProgressionSnap: gap('progression'),
    readSkyRows: gap('sky'),
    readLootRows: gap('loot')
  }
}

function gearRow(name: string, slots: GearRow['slots'], stats: GearRow['stats'], classes: GearRow['classes'] = []): GearRow {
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

function gearIndex(rows: GearRow[]) {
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

const EMPTY_PROGRESS: ProgressState = {
  inventory: {},
  completedQuests: []
}

function findByTitle(records: readonly GearEvidenceRecord[], title: string): GearEvidenceRecord | undefined {
  return records.find((r) => r.title === title)
}

// ---------------------------------------------------------------------------------------------
// THE GATE
// ---------------------------------------------------------------------------------------------

test('an irrelevant question returns an empty list and touches no dependency', async () => {
  const deps = gapDeps()
  const records = await gearEvidence('hello there', new AbortController().signal, deps)
  assert.deepEqual(records, [])
  assert.deepEqual(deps.calls, [], 'the relevance gate must not load a single source')
})

test('a pre-aborted signal returns an empty list without touching a dependency', async () => {
  const deps = gapDeps()
  const controller = new AbortController()
  controller.abort()
  const records = await gearEvidence('what gear upgrades should I get', controller.signal, deps)
  assert.deepEqual(records, [])
  assert.deepEqual(deps.calls, [])
})

test('a relevant question is not swallowed by the gate', async () => {
  const deps = gapDeps()
  const records = await gearEvidence('what gear upgrades should I get', new AbortController().signal, deps)
  assert.ok(records.length > 0, 'a relevant question must produce records')
  assert.ok(deps.calls.length > 0, 'and must actually read sources')
})

test('an abort between steps stops the run and says so', async () => {
  const deps = gapDeps()
  const controller = new AbortController()
  deps.getActiveCharacter = async () => {
    controller.abort()
    return depOk(null, 'src/main/session.ts getActiveCharacter()')
  }
  const records = await gearEvidence('what gear upgrades should I get', controller.signal, deps)
  const disclosure = findByTitle(records, 'Evidence sources and gaps')
  assert.ok(disclosure !== undefined)
  assert.match(disclosure.text, /aborted/i)
})

// ---------------------------------------------------------------------------------------------
// MISSING DATA IS DISCLOSED, NEVER FABRICATED
// ---------------------------------------------------------------------------------------------

test('every source unavailable discloses each gap and invents no character fact', async () => {
  const deps = gapDeps()
  const records = await gearEvidence('what gear upgrades should I get', new AbortController().signal, deps)
  assert.ok(records.length > 0)
  for (const record of records) {
    assert.equal(record.kind, 'notes', 'with no source readable, the only record is the disclosure')
  }
  const disclosure = records[0]
  for (const source of ['session', 'outputs', 'storePlans', 'gearIndex']) {
    assert.ok(disclosure.text.includes(source), `the disclosure must name ${source}`)
  }
  assert.match(disclosure.text, /synthetic gap for session/)
})

// ---------------------------------------------------------------------------------------------
// THE RANKED UPGRADES RUN THE REAL OPTIMIZER
// ---------------------------------------------------------------------------------------------

const WEAK_HEAD = gearRow('Leather Cap', ['HEAD'], { AC: 3, HP: 2 })
const STRONG_HEAD = gearRow('Plate Skullcap', ['HEAD'], { AC: 30, HP: 20, STA: 5 }, ['WAR'])
const OFF_CLASS_HEAD = gearRow('Holy Hat', ['HEAD'], { WIS: 20 }, ['CLR'])

function upgradesDeps(): GearEvidenceDeps {
  const deps = gapDeps()
  deps.getActiveCharacter = async () => depOk({ name: 'Tester', server: 'freeport', logPath: '/x' }, 'session')
  deps.activeCharId = async () => depOk('tester', 'session')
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

test('the ranked upgrades record names the item the real optimizer ranks first', async () => {
  const records = await gearEvidence('what gear upgrades should I get', new AbortController().signal, upgradesDeps())
  const ranked = findByTitle(records, 'Ranked gear upgrades')
  assert.ok(ranked !== undefined, 'the upgrades step must produce a ranked record')
  assert.equal(ranked.kind, 'character')
  // The cell is the OPTIMIZER's choice, not a guess here: a HEAD item is also a candidate for the
  // two any-cells, and rankUpgrades keeps the largest delta per item, so which cell is reported is
  // whatever the real function ranked first. Assert the shape it actually produces.
  assert.match(ranked.text, /Plate Skullcap - (HEAD|ANY1|ANY2) \+\d+(\.\d+)?/)
  assert.match(ranked.text, /score \d+(\.\d+)?/)
})

test('a class-restricted item is filtered out by the real wearable check', async () => {
  const records = await gearEvidence('what gear upgrades should I get', new AbortController().signal, upgradesDeps())
  const ranked = findByTitle(records, 'Ranked gear upgrades')
  assert.ok(ranked !== undefined)
  assert.ok(!ranked.text.includes('Holy Hat'), 'a CLR-only head must not be offered to a WAR loadout')
})

test('an item already worn is never offered as its own upgrade', async () => {
  const records = await gearEvidence('what gear upgrades should I get', new AbortController().signal, upgradesDeps())
  const ranked = findByTitle(records, 'Ranked gear upgrades')
  assert.ok(ranked !== undefined)
  assert.ok(!ranked.text.includes('Leather Cap'), 'the worn head must not appear as an upgrade over itself')
  const verdicts = findByTitle(records, 'Upgrade verdicts, best cell')
  if (verdicts !== undefined) {
    assert.ok(!verdicts.text.includes('Leather Cap'), 'nor in the verdict lines')
  }
})

test('the equipped record is kind character and carries the dump date', async () => {
  const records = await gearEvidence('what am I wearing', new AbortController().signal, upgradesDeps())
  const equipped = findByTitle(records, 'Equipped items and ownership')
  assert.ok(equipped !== undefined)
  assert.equal(equipped.kind, 'character')
  assert.equal(equipped.date, '2026-12-17T00:00:00.000Z')
  assert.match(equipped.text, /HEAD: Leather Cap/)
})

// ---------------------------------------------------------------------------------------------
// EPICS
// ---------------------------------------------------------------------------------------------

function epicDeps(): GearEvidenceDeps {
  const deps = upgradesDeps()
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

test('the epic record reads the real epic facts, key pieces and step summary', async () => {
  const records = await gearEvidence('what is my next epic step', new AbortController().signal, epicDeps())
  const epic = findByTitle(records, 'Cleric epic')
  assert.ok(epic !== undefined, 'the epic step must produce a record for the class on record')
  assert.equal(epic.kind, 'character')
  assert.ok(epic.text.includes(EPIC_FACTS.Cleric.weapons[0]), 'the epic weapon comes from EPIC_FACTS')
  assert.equal(epic.url, EPIC_FACTS.Cleric.guideUrl, 'the guide link is the record url')
  assert.match(epic.text, /1 of 2 steps/, 'questProgress + epicStepSummary state the order')
  assert.match(epic.text, /50%/)
  assert.match(epic.text, /Key pieces held: 1 of 1/, 'the held key piece is read from the dump')
  assert.match(epic.text, /Next step \(2\): Return to your trainer\./)
})

// ---------------------------------------------------------------------------------------------
// QUEST ITEMS
// ---------------------------------------------------------------------------------------------

test('quest items apply the real keep/acquisition split and name duplicates', async () => {
  const deps = epicDeps()
  deps.readLootRows = async () => depOk(
    [{ name: 'Fire Beetle Eye' }, { name: 'Copper', disposition: 'sold' as const }],
    'loot'
  )
  const records = await gearEvidence('which quest items should I keep', new AbortController().signal, deps)
  const items = findByTitle(records, 'Quest items: keep and duplicates')
  assert.ok(items !== undefined)
  assert.equal(items.kind, 'character')
  assert.match(items.text, /Loot-lane rows: 2; still held \(isKept\): 1; acquisitions \(isAcquisition\): 2/)
  assert.match(items.text, /Quest-required keys held: 1/)
  assert.match(items.text, /fire beetle eye x2: duplicate/)
})

// ---------------------------------------------------------------------------------------------
// SKY
// ---------------------------------------------------------------------------------------------

test('the sky record orders ready rows first and applies the real reward correction', async () => {
  const deps = upgradesDeps()
  const payload: SkyOverlayPayload = {
    loaded: true,
    rows: [
      { key: 'Beastlord::Beastlord Test of Harpy', className: 'Beastlord', name: 'Beastlord Test of Harpy', reward: 'Griffon-Hide Armguards', items: [], ready: false },
      { key: 'Cleric::Test of Water', className: 'Cleric', name: 'Test of Water', items: [{ name: 'Water Orb', have: 1, need: 1 }], ready: true }
    ]
  }
  deps.readSkyRows = async () => depOk(payload, 'sky')
  const records = await gearEvidence('how is my plane of sky progress', new AbortController().signal, deps)
  const sky = findByTitle(records, 'Plane of Sky progress')
  assert.ok(sky !== undefined)
  assert.equal(sky.kind, 'character')
  assert.match(sky.text, /READY: Cleric Test of Water/, 'orderSkyOverlayRows puts the ready row first')
  assert.match(sky.text, /Griffin-Hide Armguards/, 'correctSkyQuestReward rewrites the stale reward')
  assert.ok(!sky.text.includes('Griffon-Hide Armguards'), 'the stale spelling is gone')
})

// ---------------------------------------------------------------------------------------------
// PROGRESSION
// ---------------------------------------------------------------------------------------------

function snap(): ProgressionSnap {
  return {
    expTs: [], expPct: [], expFlag: [],
    killTs: [1000, 2000], killZone: [0, 0], killCredit: [0, 0],
    witnessTs: [], recentKills: [], lootTs: [], doorTs: [],
    zoneStart: [0], zoneEnd: [0], zoneName: ['Testzone'],
    offlineStart: [], offlineEnd: [], offlineCamped: [],
    levelTs: [1500], levelValue: [5],
    aaGainTs: [1200], aaGainAmount: [3],
    lastTs: 3000, windowStart: 0, dropped: 0
  }
}

test('the progression record reports the real rangeStats numbers', async () => {
  const deps = upgradesDeps()
  deps.readProgressionSnap = async () => depOk(snap(), 'progression')
  const records = await gearEvidence('how is my progression and leveling', new AbortController().signal, deps)
  const prog = findByTitle(records, 'Progression over the retained log')
  assert.ok(prog !== undefined)
  assert.equal(prog.kind, 'character')
  assert.match(prog.text, /Credited kills: 2/)
  assert.match(prog.text, /Level dings: 1/)
  assert.match(prog.text, /AA points gained: 3 over 1 gains/)
})

// ---------------------------------------------------------------------------------------------
// AA
// ---------------------------------------------------------------------------------------------

test('the AA record reports the real heldRanks and evaluatePlan arithmetic', async () => {
  const deps = upgradesDeps()
  const catalog: AaCatalogData = {
    source: 'synthetic',
    revision: 1,
    entries: [{
      name: 'Firefist',
      section: 'general',
      maxRank: 3,
      costs: [1, 2, 3],
      description: '',
      req: { levels: [50], prereqs: [], pointsSpent: null, raw: 'Level 50', unparsed: [] }
    }]
  }
  deps.loadAaCatalog = async () => depOk(catalog, 'aaCatalog')
  deps.readAaState = async () => depOk({
    ledger: [{ name: 'Firefist', topRank: 1 }],
    stated: {},
    planSteps: [{ name: 'Firefist', target: 3 }],
    ctx: { level: 50, banked: 10, allocated: 100, pointsPerHour: null, classes: ['WAR'], slots: 1 }
  }, 'aaState')
  const records = await gearEvidence('what should I spend my aa points on', new AbortController().signal, deps)
  const aa = findByTitle(records, 'Alternative advancement plan')
  assert.ok(aa !== undefined)
  assert.equal(aa.kind, 'character')
  assert.match(aa.text, /Firefist: rank 1 to 3, 5 points/)
  assert.match(aa.text, /5 points needed, 10 banked/)
  assert.match(aa.text, /Shortfall: 0 points/)
})

// ---------------------------------------------------------------------------------------------
// PLANS
// ---------------------------------------------------------------------------------------------

test('the plans record reports the saved documents with the real planner vocabulary', async () => {
  const deps = upgradesDeps()
  const plan: ExaltPlan = {
    id: 'p2',
    name: 'Focus plan',
    classes: ['WAR'],
    createdAt: 0,
    updatedAt: 1797553880000,
    slots: { HEAD: { hostKey: 'plate skullcap', hostName: 'Plate Skullcap', sockets: { focus: { effect: 'Improved Damage II', donorKey: 'donor' } } } }
  }
  deps.getPlans = async () => depOk({
    gearSets: [{ id: 'g1', name: 'Raid set', createdAt: 0, updatedAt: 0, slots: { HEAD: { key: 'plate skullcap', name: 'Plate Skullcap', state: { full: 0, fraction: 0 } } } }],
    exaltPlans: [plan],
    wishlist: { entries: [{ itemKey: 'plate skullcap', name: 'Plate Skullcap', kind: 'gear', addedAt: 0, source: 'user' }], clearedDone: [] }
  }, 'storePlans')
  const records = await gearEvidence('what is in my saved plans and wishlist', new AbortController().signal, deps)
  const plans = findByTitle(records, 'Saved plans and wish list')
  assert.ok(plans !== undefined)
  assert.equal(plans.kind, 'character')
  assert.match(plans.text, /Gear sets saved: 1/)
  assert.match(plans.text, /Raid set: 1 cells assigned/)
  assert.match(plans.text, /Focus plan: WAR; 1 cells with a host, 1 sockets planned/)
  assert.match(plans.text, /Plate Skullcap: gear/)
})

// ---------------------------------------------------------------------------------------------
// THE RECORD CONTRACT
// ---------------------------------------------------------------------------------------------

test('record ids are deterministic, content-keyed and unique by kind', async () => {
  const signal = new AbortController().signal
  // The SAME deps, run twice: content is identical, so every id must be identical. No counter, no
  // clock and no randomness is involved, which is the whole point of the content hash.
  const first = await gearEvidence('what gear upgrades should I get', signal, upgradesDeps())
  const second = await gearEvidence('what gear upgrades should I get', signal, upgradesDeps())
  assert.deepEqual(first.map((r) => r.id), second.map((r) => r.id))
  // Different content must produce a different id: the gap-only run discloses different text.
  const gapped = await gearEvidence('what gear upgrades should I get', signal, gapDeps())
  const firstIds = new Set(first.map((r) => r.id))
  assert.ok(gapped.every((r) => !firstIds.has(r.id)), 'different content carries a different id')
  const ids = new Set(first.map((r) => r.id))
  assert.equal(ids.size, first.length, 'ids are unique within a run')
  for (const record of first) {
    assert.match(record.id, new RegExp(`^ge-${record.kind}-`), 'the kind is inside the id')
  }
})

test('no record carries an em or en dash, and every text is bounded', async () => {
  const deps = upgradesDeps()
  deps.readGearIndex = async () => depOk(gearIndex([WEAK_HEAD, STRONG_HEAD, OFF_CLASS_HEAD, gearRow('Huge ' + 'x'.repeat(3000), ['HEAD'], { AC: 9999 }, ['WAR'])]), 'gearIndex')
  const records = await gearEvidence('what gear upgrades should I get and where do they drop', new AbortController().signal, deps)
  assert.ok(records.length > 0)
  for (const record of records) {
    for (const field of [record.title, record.text, record.attribution]) {
      assert.ok(!field.includes('\u2014') && !field.includes('\u2013'), `no em/en dash in ${record.title}`)
    }
    assert.ok(record.text.length <= MAX_TEXT, `text bounded: ${record.text.length}`)
    assert.ok(record.title.length <= 160)
    assert.ok(record.attribution.length <= 240)
  }
})