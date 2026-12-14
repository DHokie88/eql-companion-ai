import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { itemSources } from '../src/shared/itemSources'
import { wikiPageUrl } from '../src/shared/wiki'
import { oracleSourceUrl } from '../src/shared/oracle'
import { allowedExternalUrl } from '../src/main/security'
import { knowledgeFromDb, type ItemDbFile } from '../src/main/itemsDb'
import { mergeWikiItems } from '../src/main/wikiDatasetCodec'
import { estimatedMana } from '../src/shared/build/manaEstimate'
import { canExchange, combatSkillPoints } from '../src/shared/build/gearChoices'
import { epicRoute } from '../src/shared/questProgress'
import { scaleStatBlock } from '../src/shared/itemUpgrade'
import { dpsText } from '../src/renderer/src/features/combat/dpsClock'
import type { GearRow } from '../src/shared/planner/gear'

const db: ItemDbFile = JSON.parse(readFileSync('src/main/data/items.json','utf8'))

test('EQLWiki article citations and independent Ruby comparisons are exact-host links', () => {
  const url = wikiPageUrl('Robe of the Foci')
  assert.equal(oracleSourceUrl(url), 'https://eqlwiki.com/Robe_of_the_Foci')
  assert.equal(oracleSourceUrl('https://eqlwiki.com/wiki/Missing'), null)
  assert.equal(oracleSourceUrl(wikiPageUrl('Clay/water mixture')), 'https://eqlwiki.com/Clay%2Fwater_mixture')
  assert.equal(oracleSourceUrl('https://eqlwiki.com/?x=1'), null)
  assert.equal(itemSources('Robe of the Foci', ['WIZ','ENC']).note, 'Ruby agrees on classes')
  assert.match(itemSources('Robe of the Foci', ['ENC']).note, /mismatch/)
  const ruby = itemSources('A & B').url
  assert.equal(allowedExternalUrl(ruby), ruby)
  assert.equal(allowedExternalUrl('https://eqlegendsruby.org/other'), null)
})

test('a morning EOZ dataset cannot undo later wiki eligibility changes', () => {
  const key = 'ancient seahorse hide cloak'
  const entry = db.items[key]
  assert.ok(entry.stats)
  const items = { [key]: { ...entry, stats: { ...entry.stats, classes: ['ALL'] } } }
  const cache = { schemaVersion: 1 as const, version: 'test', generatedAt: '2026-12-14T06:53:56Z', checkedAt: '', sha256: '', items, npcCount: 0, zoneCount: 0 }
  const old = mergeWikiItems(db, cache)
  assert.ok(!old.items[key].stats?.classes?.includes('BST'))
  assert.deepEqual(old.items[key].stats?.classes, entry.stats.classes)
  assert.deepEqual(mergeWikiItems(db, { ...cache, generatedAt: '2026-12-15T00:00:00Z' }).items[key].stats?.classes, ['ALL'])
  assert.ok(db.items['a weighted axe'].stats?.classes?.includes('BER'))
})

test('Bracer of the Witless preview agrees with the reported merge without changing other items', () => {
  const entry = db.items['bracer of the witless']
  const block = knowledgeFromDb(entry).stats!
  const state = { full: 1, fraction: 1 }
  const stats = scaleStatBlock(block, state)
  assert.equal(stats.stats.find((s) => s.key === 'MANA')?.value, '-52')
  assert.equal(stats.stats.find((s) => s.key === 'INT')?.value, '-17')
  assert.equal(stats.saves.find((s) => s.key === 'SV FIRE')?.value, '-11')
  assert.equal(scaleStatBlock(entry.stats!, state).stats.find((s) => s.key === 'MANA')?.value, '-38')
})

test('either Monk robe path counts once and saved step indexes survive', () => {
  const quests = JSON.parse(readFileSync('src/renderer/src/data/eqlegends/quests.json','utf8')).quests
  const q = quests.find((r: { page: string }) => r.page === 'Monk Epic Quest')
  const direct = epicRoute(q, new Set([0,2,3]))
  assert.equal(direct.done, 1)
  assert.equal(direct.total, q.steps.length - 9)
  assert.ok(direct.skipped?.has(9))
  assert.equal(epicRoute(q, new Set([2,3])).done, 0)
  const crafted = epicRoute(q, new Set([2,3,4,5,6,7,8,9]))
  assert.equal(crafted.done, 1)
  assert.ok(crafted.skipped?.has(0))
  assert.equal(epicRoute({ ...q, steps: ['new', ...q.steps] }, new Set()).total, q.steps.length + 1)
})

test('mana scenario applies only to points above 200 and the largest two pools', () => {
  const m = { classes: ['WIZ','ENC','NEC'] as const, intelligence: 200, wisdom: 150, manaWeight: 1 }
  assert.equal(estimatedMana(m), estimatedMana({ ...m, reducedAbove200: true }))
  const gain = estimatedMana({ ...m, intelligence: 210, reducedAbove200: true }) - estimatedMana(m)
  assert.ok(Math.abs(gain - 188 * 0.2616) < 1e-8)
})

test('equipment exchanges check both directions and skill scores ignore tradeskills', () => {
  const chest = { slots: ['CHEST'] } as GearRow
  const head = { slots: ['HEAD'] } as GearRow
  assert.ok(canExchange(new Map([['CHEST', chest], ['ANY1', chest]]), 'CHEST', 'ANY1'))
  assert.ok(!canExchange(new Map([['CHEST', chest], ['ANY1', head]]), 'CHEST', 'ANY1'))
  assert.equal(combatSkillPoints(['Skill Mod: Fishing 5%','Skill Mod Block: 3%','Skill Mod: Offense +5%']), 8)
})

test('DPS clocks use segment active seconds and handle zero time', () => {
  const row = { total: 100, dps: 5 }
  assert.match(dpsText({ mode: 'Both', activeSec: 5 }, row), /5.*act 20/)
  assert.equal(dpsText({ mode: 'Active', activeSec: 0 }, row), dpsText(null, row))
})
