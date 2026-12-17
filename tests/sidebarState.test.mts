import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SECTIONS, parseSidebar, toggleFavorite, toggleSection } from '../src/renderer/src/sidebarState'

test('sections retain the approved order and each opens independently', () => {
  assert.deepEqual(SECTIONS.map((s) => s.views), [
    ['alerts', 'buffs', 'combat', 'timers'],
    ['aa', 'levelguide', 'leveling', 'races', 'spells'],
    ['bazaar', 'gear', 'items', 'loot', 'motes', 'zoneloot'],
    ['quests', 'epics', 'posky'],
    ['maps', 'mobs', 'bosses', 'travel'],
  ])
  const initial = parseSidebar(null)
  const first = toggleSection(initial, 'live')
  const second = toggleSection(first, 'character')
  assert.equal(second.expanded.live, false)
  assert.equal(second.expanded.character, false)
  assert.equal(second.expanded.items, true)
  assert.deepEqual(parseSidebar(JSON.stringify(second)), second)
})

test('favorites preserve insertion order, reject a fourth, and allow unpinning', () => {
  let state = parseSidebar(null)
  for (const id of ['gear', 'mobs', 'alerts'] as const) state = toggleFavorite(state, id)
  assert.strictEqual(toggleFavorite(state, 'aa'), state)
  assert.deepEqual(parseSidebar(JSON.stringify(state)), state)
  state = toggleFavorite(state, 'mobs')
  state = toggleFavorite(state, 'aa')
  assert.deepEqual(state.favorites, ['gear', 'alerts', 'aa'])
  assert.strictEqual(toggleFavorite(state, 'oracle'), state)
})

test('outdated, malformed, duplicate and invalid stored settings are safe', () => {
  assert.deepEqual(parseSidebar('{oops'), parseSidebar(null))
  const result = parseSidebar(JSON.stringify({ favorites: ['gear', 'gear', 'oracle', null, 'mobs', 'combat', 'aa'], expanded: { live: false, quests: 'bad', world: true, old: false } }))
  assert.deepEqual(result.favorites, ['gear', 'mobs', 'combat'])
  assert.equal(result.expanded.live, false)
  assert.equal(result.expanded.quests, true)
  assert.equal(result.expanded.world, true)
})
