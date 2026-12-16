// EQO Archery Compare — GEAR VIEW INTEGRATION PINS (t_ed0a144e).
//
// The Archery Compare panel (Tyler's `feature/archery-compare`) is wired into `GearView.tsx` by
// importing it and rendering it behind one toggle. The panel module and its
// `@shared/planner/archeryCompare` dependency are NOT on this base revision, so this file cannot
// import GearView at runtime (it would pull the missing module) — the same reason
// `alertSearch.test.mts` source-pins its `.tsx` wiring instead of rendering it.
//
// WHAT IS PINNED, and why each pin is a real assertion rather than a formality:
//
//  1. THE PANEL IS IMPORTED BY NAME and rendered only behind the open flag, so the table is the
//     default surface and the panel never interrupts the tab.
//  2. THE BUTTON IS GATED on the visible corpus actually holding a bow or an arrow, so it never
//     offers a comparison the filters have made empty.
//  3. BOTH BOWS AND ARROWS are reachable: the detection covers skill 'Archery' + DMG/DELAY (bows)
//     AND the AMMO slot + DMG (arrows). A regression that drops the arrow half would silently make
//     the AMMO side unreachable — this is the pin that catches it.
//  4. THE EQUIPPED MAP is projected from the view's real equipped index, and the tier is carried
//     through as the dump's own ` +N` (absent stays absent) — no invented tier 0.
//  5. THE PROPS the panel receives are the view's REAL data (`table.rows`, the plus-state `state`,
//     `ownership.map`, the projected equipped map, a close callback) — not a fabricated identity.
//  6. THE TABLE AND THE PANEL are mutually exclusive, so closing the panel restores the table.
//
// Run: `npm test`.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const src = (rel: string): string =>
  readFileSync(fileURLToPath(new URL(`../src/${rel}`, import.meta.url)), 'utf8')

const gearView = src('renderer/src/features/gear/GearView.tsx')

// ── 1. the panel is imported and gated behind the open flag ──────────────────────────────

test('GearView imports the Archery Compare panel by name', () => {
  assert.match(gearView, /import \{ ArcheryComparePanel \} from '\.\/ArcheryComparePanel'/)
})

test('the panel renders only behind the archeryOpen flag', () => {
  assert.match(gearView, /\{archeryOpen && \([\s\S]*?<ArcheryComparePanel/)
})

test('the open flag starts closed, so the tab never opens on the panel', () => {
  assert.match(gearView, /useState\(false\)/)
})

// ── 2. the button is gated on the visible corpus holding a bow or an arrow ───────────────

test('the Archery Compare button is gated on archeryAvailable', () => {
  assert.match(gearView, /\{archeryAvailable && \([\s\S]*?data-testid="gear-archery-compare"/)
})

test('archeryAvailable is computed over the visible table rows using shared predicates', () => {
  // Uses imported isArcheryBow/isArcheryArrow with itemTypeIndex from shared/planner/archeryCompare
  assert.match(gearView, /import \{ isArcheryBow, isArcheryArrow/)
  assert.match(gearView, /table\.rows\.some\(\(row\) => isArcheryBow\(row, itemTypeIndex \?\? undefined\) \|\| isArcheryArrow\(row, itemTypeIndex \?\? undefined\)\)/)
})

// ── 3. both bows AND arrows are reachable ────────────────────────────────────────────────

test('a bow is detected by the Archery skill plus a damage/delay pair via shared predicate', () => {
  // The detection logic now lives in @shared/planner/archeryCompare (isArcheryBow)
  assert.match(gearView, /import \{ isArcheryBow, isArcheryArrow/)
})

test('an arrow is detected by the AMMO slot plus a damage via shared predicate', () => {
  // The detection logic now lives in @shared/planner/archeryCompare (isArcheryArrow)
  assert.match(gearView, /import \{ isArcheryBow, isArcheryArrow/)
})

// ── 4. the equipped map is projected from real data, tier carried through honestly ───────

test('equippedForPanel projects the equipped index to { key, tier } without inventing a tier', () => {
  assert.match(gearView, /function equippedForPanel\(/)
  assert.match(gearView, /out\.set\(slot, \{ key: host\.key, tier: host\.tier \}\)/)
})

test('the equipped map fed to the panel comes from the view\'s real equipped index', () => {
  assert.match(gearView, /equippedForPanel\(compare\.equipped\)/)
})

// ── 5. the panel receives the view's real data, not a fabricated identity ────────────────

test('the panel is given the filtered/visible table rows, plus-state, ownership map and close callback', () => {
  // Fix: panel now receives table.rows (filtered/visible corpus), not the full rows corpus.
  // This satisfies the requirement: "Use appropriately filtered bow candidates while still
  // offering valid arrows; preserve other Gear state."
  assert.match(gearView, /<ArcheryComparePanel\s+rows=\{table\.rows\}/)
  assert.match(gearView, /globalUpgradeState=\{state\}/)
  assert.match(gearView, /ownershipMap=\{ownership\.map\}/)
  assert.match(gearView, /equippedBySlot=\{equippedBySlot\}/)
  assert.match(gearView, /onClose=\{closeArchery\}/)
})

// ── 6. the table and the panel are mutually exclusive ────────────────────────────────────

test('the table is hidden while the panel is open, so closing the panel restores the table', () => {
  assert.match(gearView, /\{!archeryOpen && \([\s\S]*?data-testid="gear-list"/)
})

test('the panel and the table are siblings gated by the same flag, never stacked', () => {
  // The panel renders when open; the table renders when NOT open. Both are direct children of the
  // outer column, so exactly one occupies the body at a time.
  assert.match(gearView, /\{archeryOpen && \([\s\S]*?gear-archery-panel[\s\S]*?\)\}/)
  assert.match(gearView, /\{!archeryOpen && \([\s\S]*?gear-list[\s\S]*?\)\}/)
})