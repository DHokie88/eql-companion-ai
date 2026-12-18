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
import { emptyLoadoutBook } from '../src/shared/loadouts'
import { EPIC_FACTS } from '../src/shared/epics'
import type { ExaltPlan } from '../src/shared/planner/types'
import type { AaCatalogData } from '../src/shared/aaCatalog'
import type { ProgressionSnap } from '../src/shared/progressionTypes'
import type { SkyOverlayPayload } from '../src/shared/skyQuestOverlay'
import { defaultGearEvidenceDeps, gearEvidence } from '../src/main/oracle/gearAdvice/index'
import { depGap, depOk } from '../src/main/oracle/gearAdvice/types'
import { MAX_TEXT } from '../src/main/oracle/gearAdvice/records'
import {
  combo, EMPTY_PROGRESS, epicDeps, findByTitle, gapDeps, gearIndex, gearRow,
  OFF_CLASS_HEAD, STRONG_HEAD, upgradesDeps, WEAK_HEAD
} from './oracleGearAdviceFixtures.mjs'

test('no selected character cannot read or publish another export, focus or saved plan', async () => {
  const deps = upgradesDeps()
  deps.getActiveCharacter = async () => depOk(null, 'session')
  const calls: string[] = []
  for (const name of ['loadInventoryDump', 'outputStatus', 'currentWornFocus', 'getPlans', 'getProgress'] as const) {
    deps[name] = async () => { calls.push(name); return depGap('runtime', 'unexpected read') }
  }
  const rows = await gearEvidence('what am I wearing and what gear upgrades should I get', new AbortController().signal, deps)
  assert.deepEqual(calls, [])
  assert.ok(!rows.some(row => ['character', 'notes'].includes(row.kind) && /Val[or]|Equipped items|Saved/.test(row.text)))
  assert.ok(rows.every(row => row.kind === 'notes' && /no active character/i.test(row.text)))
})
test('find fights against a named mob is not an equipment or progression query', async () => {
  const deps = gapDeps()
  assert.deepEqual(await gearEvidence('Find fights against Lord Nagafen', new AbortController().signal, deps), [])
  assert.deepEqual(deps.calls, [])
})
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
  for (const source of ['session', 'storePlans', 'gearIndex']) {
    assert.ok(disclosure.text.includes(source), `the disclosure must name ${source}`)
  }
  assert.match(disclosure.text, /synthetic gap for session/)
})

// ---------------------------------------------------------------------------------------------
// THE RANKED UPGRADES RUN THE REAL OPTIMIZER
// ---------------------------------------------------------------------------------------------

test('the active combo overrides saved plans for ranking, eligibility and epics', async () => {
  const deps = upgradesDeps()
  deps.loadQuestCatalog = epicDeps().loadQuestCatalog
  const calls: unknown[] = []
  deps.readActiveCombo = defaultGearEvidenceDeps(async (id, only) => {
    calls.push([id, only])
    return { state: { current: combo(['CLR'], ['WAR', 'BRD']) } }
  }).readActiveCombo
  const records = await gearEvidence('my gear upgrades and epic', new AbortController().signal, deps)
  const ranked = findByTitle(records, 'Ranked gear upgrades')
  assert.ok(ranked)
  assert.match(ranked.text, /Classes: CLR .*active combo/)
  assert.match(ranked.text, /Weights: heal/)
  assert.match(ranked.text, /Holy Hat/)
  assert.doesNotMatch(ranked.text, /Plate Skullcap/)
  assert.ok(findByTitle(records, 'Cleric epic'))
  assert.equal(findByTitle(records, 'Warrior epic'), undefined)
  assert.match(findByTitle(records, 'Active character')!.text, /inferred.*1 of 2/)
  assert.deepEqual(calls, [['combo', ['current']]])
})

test('without resolved active classes neither saved plans nor the loadout book authorize upgrades', async () => {
  const deps = epicDeps()
  const loadoutBook = emptyLoadoutBook()
  loadoutBook.loadouts[0].classes = ['WAR']
  deps.getProgress = async () => depOk({ ...EMPTY_PROGRESS, loadoutBook }, 'store')
  for (const current of [null, combo(['CLR', 'WAR'], ['WIZ', 'BRD'])]) {
    deps.readActiveCombo = async () => depOk(current, 'engine combo.current')
    const records = await gearEvidence('my gear upgrades and epic', new AbortController().signal, deps)
    assert.equal(findByTitle(records, 'Ranked gear upgrades'), undefined)
    assert.equal(findByTitle(records, 'Cleric epic'), undefined)
    assert.match(findByTitle(records, 'Active character')!.text, /unknown/)
    assert.match(findByTitle(records, 'Evidence sources and gaps')!.text, /active combo/)
    assert.ok(findByTitle(records, 'Saved plans and wish list'))
  }
})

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

test('the engine loot array preserves item names and dispositions without inventing ownership', async () => {
  const state = [{ ts: 1, item: 'Fire Beetle Eye' }, { ts: 2, item: 'Dust', disposition: 'destroyed' }]
  const engine = defaultGearEvidenceDeps(async id => id === 'loot' ? { state } : null)
  const loot = await engine.readLootRows()
  assert.equal(loot.status, 'ok')
  assert.deepEqual(loot.value, [{ name: 'Fire Beetle Eye' }, { name: 'Dust', disposition: 'destroyed' }])
  const deps = epicDeps()
  deps.readLootRows = engine.readLootRows
  const records = await gearEvidence('which quest items should I keep', new AbortController().signal, deps)
  assert.match(findByTitle(records, 'Quest items: keep and duplicates')!.text, /Loot-lane rows: 2; still held \(isKept\): 1/)
})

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

test('the served progression window starts at retained evidence and includes the last instant', async () => {
  const deps = upgradesDeps()
  const first = 1_700_000_000_000
  const last = first + 3_600_000
  const state = { ...snap(), zoneStart: [first], killTs: [first, last], levelTs: [last], aaGainTs: [last], lastTs: last }
  deps.readProgressionSnap = defaultGearEvidenceDeps(async id => id === 'progression' ? { state } : null).readProgressionSnap
  const records = await gearEvidence('my progression', new AbortController().signal, deps)
  const prog = findByTitle(records, 'Progression over the retained log')
  assert.ok(prog)
  assert.match(prog.text, /Window: 1\.0h/)
  assert.match(prog.text, /Credited kills: 2/)
  assert.match(prog.text, /Level dings: 1/)
  assert.match(prog.text, /AA points gained: 3/)
})

test('without a character the gear pipeline never consults engine snapshots', async () => {
  const deps = gapDeps()
  deps.getActiveCharacter = async () => depOk(null, 'session')
  await gearEvidence('my gear upgrades, quest items, AA and progression', new AbortController().signal, deps)
  assert.deepEqual(deps.calls.filter(id => ['combo', 'progression', 'loot', 'aaState'].includes(id)), [])
})

test('incompatible progression columns and unknown loot dispositions cannot become facts', async () => {
  const progression = { ...snap(), aaGainAmount: [] }
  const loot = [{ ts: 1, item: 'Dust', disposition: 'unrecognized' }]
  const deps = defaultGearEvidenceDeps(async id => ({ state: id === 'progression' ? progression : loot }))
  assert.equal((await deps.readProgressionSnap()).status, 'unavailable')
  assert.equal((await deps.readLootRows()).status, 'unavailable')
})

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

test('served AA purchases and bank balance do not imply a saved plan or current held ranks', async () => {
  const deps = upgradesDeps()
  const calls: unknown[] = []
  deps.readAaState = defaultGearEvidenceDeps(async (id, only) => {
    calls.push([id, only])
    return { state: {
      aaGains: [{ ts: 2, amount: 4, nowHave: 8 }],
      aaSpends: [
        { ts: 1, ability: 'Firefist', cost: 1 },
        { ts: 3, ability: 'Firefist', cost: 1 },
        { ts: 4, ability: 'Firefist 2', rank: 2, cost: 3 }
      ]
    } }
  }).readAaState
  const records = await gearEvidence('my AA points', new AbortController().signal, deps)
  const aa = findByTitle(records, 'Logged AA purchases and balance')
  assert.ok(aa)
  assert.deepEqual(calls, [['leveling', ['aaGains', 'aaSpends']]])
  assert.match(aa.text, /4 unspent/)
  assert.match(aa.text, /Firefist: highest logged rank 2/)
  assert.equal(findByTitle(records, 'Alternative advancement plan'), undefined)
  assert.match(findByTitle(records, 'Evidence sources and gaps')!.text, /AA plan.*stated.*respec/)
})

test('purchases without a logged AA balance leave it unknown, not zero', async () => {
  const deps = upgradesDeps()
  const state = { aaGains: [], aaSpends: [{ ts: 1, ability: 'Firefist', cost: 1 }] }
  deps.readAaState = defaultGearEvidenceDeps(async () => ({ state })).readAaState
  const records = await gearEvidence('my AA points', new AbortController().signal, deps)
  const aa = findByTitle(records, 'Logged AA purchases and balance')
  assert.ok(aa)
  assert.match(aa.text, /balance unknown/)
  assert.doesNotMatch(aa.text, /0 unspent/)
})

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

test('a mixed farm and patch question puts ranked items, drop locations and worn gear before secondary details', async () => {
  const deps = upgradesDeps()
  const helm = { ...STRONG_HEAD, wikiSources: [{ mob: 'Test Drake', zone: 'Test Peak' }] }
  deps.readGearIndex = async () => depOk(gearIndex([WEAK_HEAD, helm]), 'gearIndex')
  const rows = await gearEvidence('Which usable upgrade should I farm, where does it drop, and did the latest patch change it?', new AbortController().signal, deps)
  assert.match(rows[0].text, /Plate Skullcap - .*score/)
  assert.match(rows[1].text, /Test Peak: Plate Skullcap .*Test Drake/)
  assert.match(rows[2].text, /Leather Cap/)
  assert.ok(rows[2].date)
})