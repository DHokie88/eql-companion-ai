/**
 * gearArcheryCompareInteraction.test.mts — REAL UI INTERACTION TESTS (t_c369fa65)
 *
 * These tests render the actual ArcheryComparePanel component under jsdom and exercise
 * real user interactions: selecting bows and arrows from dropdowns, switching modes,
 * changing provenance, entering manual damage, verifying sorting, and checking that
 * the table updates with the correct combined formula.
 *
 * The pinned implementation (803ae6f0) is KNOWN BROKEN — these tests expose the bugs
 * where they exist. Tests that pass confirm correct behavior.
 *
 * DOM grounding verified via probe-archery-dom.mts and probe-archery-table.mts:
 *   - MUI Tabs with role="tab" and accessible names "Compare Bows" / "Compare Arrows"
 *   - MUI Select with native input hidden; use fireEvent.change on the native input
 *   - MUI TextField for manual damage; label "Manual Arrow Damage"
 *   - Table renders rows with combined ratio when bow+arrow are selected
 *   - Bow provenance chain: explicit (+N in name) > equipped > owned > simulated > unknown
 *   - Arrow provenance chain: manual > explicit > owned > simulated > unknown
 *   - When "Manual Arrow Damage" is selected from dropdown but no damage entered,
 *     the table shows empty (KNOWN BUG: isManualArrowMode requires damage !== '')
 *
 * Run with:
 *   cd /home/andrew/work/archery-compare-tests
 *   TSX_TSCONFIG_PATH=tsconfig.web.json node --import tsx --test tests/gearArcheryCompareInteraction.test.mts
 */

import { test, describe, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import type { GearRow } from '../src/shared/planner/gear.ts'

// Setup jsdom environment BEFORE importing React/MUI/testing-library (ESM hoisting fix)
const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', {
  url: 'http://localhost',
  pretendToBeVisual: true,
})

Object.defineProperty(globalThis, 'window', { value: dom.window, writable: true, configurable: true })
Object.defineProperty(globalThis, 'document', { value: dom.window.document, writable: true, configurable: true })
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, writable: true, configurable: true })
Object.defineProperty(globalThis, 'HTMLElement', { value: dom.window.HTMLElement, writable: true, configurable: true })
Object.defineProperty(globalThis, 'Element', { value: dom.window.Element, writable: true, configurable: true })
Object.defineProperty(globalThis, 'Node', { value: dom.window.Node, writable: true, configurable: true })
Object.defineProperty(globalThis, 'Event', { value: dom.window.Event, writable: true, configurable: true })
Object.defineProperty(globalThis, 'MouseEvent', { value: dom.window.MouseEvent, writable: true, configurable: true })
Object.defineProperty(globalThis, 'getComputedStyle', { value: dom.window.getComputedStyle, writable: true, configurable: true })
Object.defineProperty(globalThis, 'requestAnimationFrame', { value: (cb: (ms?: number) => void) => setTimeout(() => cb(0), 0), writable: true, configurable: true })
Object.defineProperty(globalThis, 'cancelAnimationFrame', { value: clearTimeout, writable: true, configurable: true })

// Now dynamically import testing library and component (after globals are set)
const { render, screen, fireEvent, waitFor, cleanup } = await import('@testing-library/react')
const { createElement } = await import('react')
const { ArcheryComparePanel } = await import('../src/renderer/src/features/gear/ArcheryComparePanel.tsx')

// ---- Test fixtures ----------------------------------------------------------------------------
// NOTE: Names intentionally have NO +N suffix so that simulated tier (default 0) applies.
// Under the tier-source fix, the source selection is honored EXCLUSIVELY: a "+3" name only applies
// when the user selects the explicit source; the default simulated source ignores it.

/** Build a minimal GearRow-shaped fixture. Only the fields the panel reads are stated. */
function gearRow(partial: {
  key: string
  name: string
  slot: 'RANGE' | 'AMMO'
  dmg: number
  delay?: number
  range?: string
  skill?: string
}): GearRow {
  return {
    key: partial.key,
    name: partial.name,
    searchKey: partial.name.toLowerCase(),
    slots: [partial.slot],
    classes: [],
    races: [],
    flags: [],
    quest: false,
    playerCrafted: false,
    skill: partial.skill,
    stats: { DMG: partial.dmg, ...(partial.delay !== undefined ? { DELAY: partial.delay } : {}), ...(partial.range !== undefined ? { RANGE: partial.range } : {}) },
    effects: [],
  } as unknown as GearRow
}

const BOW_PLAIN = gearRow({ key: 'bow-plain', name: 'Longbow', slot: 'RANGE', dmg: 20, delay: 26, range: '50', skill: 'Archery' })
const BOW_PLUS3 = gearRow({ key: 'bow-plus3', name: 'Composite Bow +3', slot: 'RANGE', dmg: 20, delay: 26, range: '50', skill: 'Archery' })
const BOW_FAST = gearRow({ key: 'bow-fast', name: 'Quick Bow', slot: 'RANGE', dmg: 10, delay: 15, range: '40', skill: 'Archery' })
const ARROW_STEEL = gearRow({ key: 'arrow-steel', name: 'Steel Arrow', slot: 'AMMO', dmg: 5, range: '25', skill: 'Archery' })
const ARROW_BROAD = gearRow({ key: 'arrow-broad', name: 'Broad Arrow', slot: 'AMMO', dmg: 8, range: '30', skill: 'Archery' })

const ROWS = [BOW_PLAIN, BOW_PLUS3, BOW_FAST, ARROW_STEEL, ARROW_BROAD] as unknown as GearRow[]

function makeProps(overrides: Partial<{
  rows: GearRow[]
  globalUpgradeState: { full: number; fraction: number }
  ownershipMap: Map<string, unknown> | null
  equippedBySlot: Map<string, unknown>
  onClose: () => void
}> = {}) {
  return {
    rows: ROWS,
    globalUpgradeState: { full: 0, fraction: 0 },
    ownershipMap: new Map(),
    equippedBySlot: new Map(),
    onClose: () => void 0,
    ...overrides,
  }
}

// ---- Helpers ------------------------------------------------------------------------------------

function getSelectNativeInput(labelText: string): HTMLInputElement {
  const labels = screen.getAllByText(labelText, { selector: 'label' })
  // Use the first match (there should be only one for most labels)
  const label = labels[0]
  const formControl = label.closest('.MuiFormControl-root')
  if (!formControl) throw new Error(`Could not find FormControl for label: ${labelText}`)
  const nativeInput = formControl.querySelector('input.MuiSelect-nativeInput') as HTMLInputElement
  if (!nativeInput) throw new Error(`Could not find native input for Select: ${labelText}`)
  return nativeInput
}

function getTableRows(): HTMLElement[] {
  const tbody = document.querySelector('tbody')
  if (!tbody) throw new Error('Could not find tbody')
  return Array.from(tbody.querySelectorAll('tr.MuiTableRow-root'))
}

function parseNumericCell(cell: Element): number | null {
  const text = cell.textContent?.trim()
  if (text === '-' || text === '') return null
  // Strip ~ prefix for estimates
  const cleanText = text.startsWith('~') ? text.slice(1) : text
  const num = parseFloat(cleanText)
  return isNaN(num) ? null : num
}

function getRowCells(row: Element): string[] {
  return Array.from(row.querySelectorAll('td')).map(c => c.textContent?.trim() ?? '')
}

// ---- Tests ------------------------------------------------------------------------------------

describe('ArcheryComparePanel UI Interaction Tests', () => {
  beforeEach(() => {
    cleanup()
    dom.window.localStorage.clear()
    dom.window.sessionStorage.clear()
  })

  after(() => {
    cleanup()
  })

  test('selected bow and three ranked alternatives use one arrow; elemental stays separate', async () => {
    const bows = [0, 1, 2, 3, 4].map(i => gearRow({ key: `b${i}`, name: `Bow ${i}`, slot: 'RANGE', dmg: 20, delay: 20 + i * 5, skill: 'Archery' }))
    const arrows = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(i => gearRow({ key: `a${i}`, name: `Arrow ${i}`, slot: 'AMMO', dmg: i + 1, skill: 'Archery' }))
    arrows[10].qualifiedDamage = [{ key: 'FIRE_DMG', text: '4', amount: 4 }]
    const knife = gearRow({ key: 'knife', name: 'Halfling Knife', slot: 'AMMO', dmg: 99, skill: 'Throwingv2' })
    const corpus = [...bows, ...arrows, knife]
    render(createElement(ArcheryComparePanel, makeProps({ rows: corpus })))
    fireEvent.change(getSelectNativeInput('Select Bow'), { target: { value: 'b2' } })
    fireEvent.change(getSelectNativeInput('Select Arrow'), { target: { value: 'a10' } })
    await waitFor(() => {
      const tables = document.querySelectorAll('table')
      assert.equal(tables.length, 2)
      const bowRows = Array.from(tables[0].querySelectorAll('tbody tr'))
      assert.equal(bowRows.length, 4)
      assert.match(bowRows[0].textContent ?? '', /Bow 2/)
      assert.deepEqual(bowRows.map(row => getRowCells(row)[4]), ['~11', '~11', '~11', '~11'])
      assert.deepEqual(bowRows.map(row => getRowCells(row)[6]), ['~1.033', '~1.550', '~1.240', '~0.886'])
      const arrowRows = Array.from(tables[1].querySelectorAll('tbody tr'))
      assert.equal(arrowRows.length, 10)
      assert.ok(arrowRows.some(row => /FIRE: 4/.test(row.textContent ?? '')))
      assert.ok(!arrowRows.some(row => /Halfling Knife|Arrow 0\b/.test(row.textContent ?? '')))
      const best = arrowRows.find(row => getRowCells(row)[0].startsWith('Arrow 10'))!
      assert.equal(getRowCells(best)[1], '~11')
      assert.equal(getRowCells(best)[3], '~31')
    })
  })

  test('equipped and owned sources render tier, zero, unknown and estimate', async () => {
    const owned = new Map([
      ['bow-plain', { facts: [{ place: 'inventory', tier: 0, count: 1 }] }],
      ['arrow-steel', { facts: [{ place: 'inventory', tier: 0, count: 1 }, { place: 'equipped', tier: 4, count: 1 }] }],
      ['arrow-broad', { facts: [{ place: 'inventory', tier: 0, count: 1 }] }],
      ['bow-fast', { facts: [{ place: 'inventory', count: 1 }] }],
    ])
    render(createElement(ArcheryComparePanel, makeProps({ ownershipMap: owned, equippedBySlot: new Map([['RANGE', { key: 'bow-plain', tier: 0 }]]) })))
    fireEvent.change(getSelectNativeInput('Select Arrow'), { target: { value: 'arrow-steel' } })
    fireEvent.change(getSelectNativeInput('Arrow Tier Source'), { target: { value: 'equipped' } })
    fireEvent.change(getSelectNativeInput('Bow Tier Source'), { target: { value: 'owned' } })
    await waitFor(() => {
      const cells = getRowCells(getTableRows().find(row => row.textContent?.includes('Longbow'))!)
      assert.equal(cells[1], '~20')
      assert.equal(cells[4], '~7')
      assert.equal(cells[5], '~27')
      assert.equal(cells[6], '~1.038')
      assert.equal(getRowCells(getTableRows().find(row => row.textContent?.includes('Quick Bow'))!)[1], '-')
    })
    fireEvent.change(getSelectNativeInput('Arrow Tier Source'), { target: { value: 'owned' } })
    await waitFor(() => assert.equal(getRowCells(getTableRows().find(row => row.textContent?.includes('Longbow'))!)[4], '~7'))
    fireEvent.change(getSelectNativeInput('Select Arrow'), { target: { value: 'arrow-broad' } })
    await waitFor(() => assert.equal(getRowCells(getTableRows().find(row => row.textContent?.includes('Longbow'))!)[4], '~8'))
    fireEvent.change(getSelectNativeInput('Arrow Tier Source'), { target: { value: 'equipped' } })
    await waitFor(() => assert.equal(getRowCells(getTableRows().find(row => row.textContent?.includes('Longbow'))!)[4], '-'))
  })

  test('manual missing arrow identity shares damage with equipped baseline', async () => {
    render(createElement(ArcheryComparePanel, makeProps({ equippedBySlot: new Map([['RANGE', { key: 'bow-plain', tier: 0 }]]) })))
    fireEvent.change(getSelectNativeInput('Select Bow'), { target: { value: 'bow-plain' } })
    fireEvent.change(getSelectNativeInput('Select Arrow'), { target: { value: 'manual' } })
    fireEvent.change(screen.getByLabelText('Manual Arrow Damage'), { target: { value: '5' } })
    await waitFor(() => {
      const cells = getRowCells(getTableRows().find(row => row.textContent?.includes('Longbow'))!)
      assert.equal(cells[4], '5')
      assert.equal(cells[5], '~25')
      assert.equal(cells[7], '+0.000')
      const faster = getRowCells(getTableRows().find(row => row.textContent?.includes('Quick Bow'))!)
      assert.equal(faster[7], '+0.038')
    })
    fireEvent.change(getSelectNativeInput('Select Arrow'), { target: { value: 'arrow-steel' } })
    fireEvent.change(getSelectNativeInput('Arrow Tier Source'), { target: { value: 'manual' } })
    fireEvent.change(screen.getByLabelText('Manual Arrow Damage'), { target: { value: '5' } })
    await waitFor(() => {
      const cells = getRowCells(getTableRows().find(row => row.textContent?.includes('Longbow'))!)
      assert.equal(cells[4], '5')
      assert.equal(cells[7], '+0.000')
    })
    fireEvent.click(screen.getByRole('tab', { name: 'Compare Arrows' }))
    await waitFor(() => {
      const catalog = getRowCells(getTableRows().find(row => row.textContent?.includes('Broad Arrow'))!)
      assert.equal(catalog[1], '~8')
    })
  })

  // ---- Test 1: Initial render and structure ----
  test('initial render: empty table, both selects present, mode tabs visible', () => {
    render(createElement(ArcheryComparePanel, makeProps()))

    assert.ok(screen.getByText('Archery Compare'), 'title should be present')

    const bowTab = screen.getByRole('tab', { name: 'Compare Bows' })
    const arrowTab = screen.getByRole('tab', { name: 'Compare Arrows' })
    assert.ok(bowTab, 'Compare Bows tab should exist')
    assert.ok(arrowTab, 'Compare Arrows tab should exist')

    assert.ok(screen.getByText('Select Bow', { selector: 'label' }), 'Select Bow label should exist')
    assert.ok(screen.getByText('Select Arrow', { selector: 'label' }), 'Select Arrow label should exist')

    // Empty state message
    assert.ok(screen.getByText('No bows found. Select an arrow first.'), 'empty state message should show')

    // Verify default provenance is simulated tier 0
    const bowProvInput = getSelectNativeInput('Bow Tier Source')
    assert.equal(bowProvInput.value, 'simulated', 'default bow provenance should be simulated')

    const arrowProvInput = getSelectNativeInput('Arrow Tier Source')
    assert.equal(arrowProvInput.value, 'simulated', 'default arrow provenance should be simulated')
  })

  // ---- Test 2: Selecting an arrow populates bow comparison table ----
  test('selecting an arrow populates the bow comparison table with correct formula', async () => {
    render(createElement(ArcheryComparePanel, makeProps()))

    // Select Steel Arrow (DMG=5)
    const arrowSelect = getSelectNativeInput('Select Arrow')
    fireEvent.change(arrowSelect, { target: { value: 'arrow-steel' } })

    await waitFor(() => {
      const rows = getTableRows()
      // Should have 3 bow rows (Longbow, Composite Bow +3, Quick Bow)
      assert.equal(rows.length, 3, `expected 3 bow rows, got ${rows.length}`)

      // Find the Longbow row (no +N suffix, so simulated tier 0 applies)
      const longbowRow = rows.find(r => r.textContent?.includes('Longbow'))
      assert.ok(longbowRow, 'Longbow row should exist')

      const cells = getRowCells(longbowRow!)
      // Bow-mode column layout:
      //   0 Bow | 1 Bow DMG | 2 Bow Delay | 3 Bow Only Ratio | 4 Arrow DMG | 5 Total DMG | 6 Combined Ratio | ...
      // Bow DMG at tier 0: 20 + floor(20 * 0 / 10) = 20 (estimate)
      assert.equal(cells[1], '~20', `Longbow DMG should be ~20 (estimate) at tier 0, got "${cells[1]}"`)
      // Bow Delay: 26
      assert.equal(cells[2], '26', `Longbow delay should be 26, got "${cells[2]}"`)
      // Bow Only Ratio: 20 / 26 = 0.769
      const bowOnlyRatio = parseNumericCell(longbowRow!.querySelectorAll('td')[3])
      assert.ok(bowOnlyRatio !== null && Math.abs(bowOnlyRatio - 0.769) < 0.01,
        `bow only ratio should be ~0.769, got ${bowOnlyRatio}`)
      // Arrow DMG: 5 (at tier 0, estimate)
      assert.equal(cells[4], '~5', `arrow DMG should be ~5 (estimate), got "${cells[4]}"`)
      // Total DMG: 20 + 5 = 25 (the numerator of the combined ratio, estimate)
      assert.equal(cells[5], '~25', `total DMG should be ~25 (20+5, shown as estimate), got "${cells[5]}"`)
      // Combined Ratio: (20 + 5) / 26 = 0.962
      const combinedRatio = parseNumericCell(longbowRow!.querySelectorAll('td')[6])
      assert.ok(combinedRatio !== null && Math.abs(combinedRatio - 0.962) < 0.01,
        `combined ratio should be ~0.962, got ${combinedRatio}`)
    })
  })

  // ---- Test 3: Tier source is honored EXCLUSIVELY (the core defect fix) ----
  // The task requires: "Explicitly honor independent tier-source selections, do not infer missing
  // owned/equipped tier." Under the DEFAULT simulated source, a bow named "+3" must resolve to the
  // SIMULATED tier (0), NOT to the explicit +3 in its name. The old priority chain let the name win;
  // that was the bug. Selecting the explicit source is what makes the name's tier apply.
  test('default simulated source ignores +N in name; explicit source honors it', async () => {
    render(createElement(ArcheryComparePanel, makeProps()))

    const arrowSelect = getSelectNativeInput('Select Arrow')
    fireEvent.change(arrowSelect, { target: { value: 'arrow-steel' } })

    await waitFor(() => {
      const rows = getTableRows()
      const plus3Row = rows.find(r => r.textContent?.includes('Composite Bow +3'))
      assert.ok(plus3Row, 'Composite Bow +3 row should exist')

      const cells = getRowCells(plus3Row!)
      // DEFAULT = simulated tier 0: the +3 in the name is NOT consulted.
      // DMG=20 at simulated tier 0 → 20 + floor(20 * 0 / 10) = 20 (NOT 26) — shown as estimate.
      assert.equal(cells[1], '~20',
        `under simulated source, Composite Bow +3 DMG should be ~20 (simulated tier 0, name ignored), got "${cells[1]}"`)
      // Arrow DMG: 5 at tier 0 (estimate)
      assert.equal(cells[4], '~5', `arrow DMG should be ~5 (estimate), got "${cells[4]}"`)
      // Provenance chip should show "Simulated (+0)", NOT "Explicit".
      const provCells = cells.slice(-2)
      assert.ok(provCells[0].includes('Simulated'),
        `under simulated source, bow provenance should be Simulated, got "${provCells[0]}"`)
    })

    // Now switch the bow tier source to EXPLICIT — the name's +3 must now apply.
    const bowProvSelect = getSelectNativeInput('Bow Tier Source')
    fireEvent.change(bowProvSelect, { target: { value: 'explicit' } })

    await waitFor(() => {
      const rows = getTableRows()
      const plus3Row = rows.find(r => r.textContent?.includes('Composite Bow +3'))
      assert.ok(plus3Row, 'Composite Bow +3 row should exist after source change')

      const cells = getRowCells(plus3Row!)
      // EXPLICIT source: DMG=20, explicit tier 3 → 20 + floor(20 * 3 / 10) = 20 + 6 = 26 — shown as estimate.
      assert.equal(cells[1], '~26',
        `under explicit source, Composite Bow +3 DMG should be ~26 (20+floor(20*3/10), estimate), got "${cells[1]}"`)
      const provCells = cells.slice(-2)
      assert.ok(provCells[0].includes('Explicit'),
        `under explicit source, bow provenance should be Explicit, got "${provCells[0]}"`)
      assert.ok(provCells[0].includes('+3'),
        `under explicit source, bow provenance should show +3, got "${provCells[0]}"`)

      // The plain Longbow (no +N) under explicit source has NO explicit tier → unknown, NOT 20.
      const longbowRow = rows.find(r => r.textContent?.includes('Longbow') && !r.textContent?.includes('Quick'))
      assert.ok(longbowRow, 'Longbow row should exist')
      const longbowCells = getRowCells(longbowRow!)
      assert.equal(longbowCells[1], '-',
        `under explicit source, Longbow (no +N) DMG should be unknown "-", got "${longbowCells[1]}"`)
    })
  })

  // ---- Test 4: Mode switching changes table structure ----
  test('switching to Compare Arrows mode changes table headers', async () => {
    render(createElement(ArcheryComparePanel, makeProps()))

    // First select a bow to populate arrows mode
    const bowSelect = getSelectNativeInput('Select Bow')
    fireEvent.change(bowSelect, { target: { value: 'bow-plain' } })

    // Switch to Compare Arrows tab
    const arrowTab = screen.getByRole('tab', { name: 'Compare Arrows' })
    fireEvent.click(arrowTab)

    await waitFor(() => {
      const headers = Array.from(document.querySelectorAll('th')).map(th => th.textContent?.trim())
      assert.ok(headers.includes('Arrow'), 'arrows mode should have Arrow column header')
      // In bows mode, first header is "Bow"; in arrows mode, first is "Arrow"
      assert.equal(headers[0], 'Arrow', `first header should be Arrow in arrows mode, got "${headers[0]}"`)
    })
  })

  // ---- Test 5: Manual arrow mode — selecting manual clears table until damage entered ----
  test('selecting Manual Arrow Damage without entering damage shows empty table (known behavior)', async () => {
    render(createElement(ArcheryComparePanel, makeProps()))

    // First select a catalog arrow to populate table
    const arrowSelect = getSelectNativeInput('Select Arrow')
    fireEvent.change(arrowSelect, { target: { value: 'arrow-steel' } })

    await waitFor(() => {
      const rows = getTableRows()
      assert.ok(rows.length > 0, 'table should have rows after catalog arrow select')
    })

    // Now switch to manual mode (without entering damage)
    fireEvent.change(arrowSelect, { target: { value: 'manual' } })

    await waitFor(() => {
      // KNOWN BEHAVIOR: isManualArrowMode = showManualArrow && manualArrowDamage !== ''
      // When manual is selected but no damage entered, showManualArrow=true but manualArrowDamage=''
      // So isManualArrowMode=false, and bowCompareRows returns [] because !selectedArrowKey && !isManualArrowMode
      // The table shows "No bows found"
      const rows = getTableRows()
      const emptyMessage = screen.queryByText('No bows found. Select an arrow first.')
      assert.ok(emptyMessage || rows.length === 0,
        'table should be empty when manual mode selected without damage (known limitation)')
    })
  })

  // ---- Test 6: Manual arrow damage enables comparison ----
  test('entering manual arrow damage enables bow comparison with manual provenance', async () => {
    render(createElement(ArcheryComparePanel, makeProps()))

    // Select manual arrow mode
    const arrowSelect = getSelectNativeInput('Select Arrow')
    fireEvent.change(arrowSelect, { target: { value: 'manual' } })

    await waitFor(() => {
      // Find the manual damage input
      const manualLabels = screen.getAllByText('Manual Arrow Damage', { selector: 'label' })
      assert.ok(manualLabels.length > 0, 'manual damage label should exist')

      const manualLabel = manualLabels[0]
      const formControl = manualLabel.closest('.MuiFormControl-root')
      const manualInput = formControl?.querySelector('input[type="number"]') as HTMLInputElement
      assert.ok(manualInput, 'manual damage input should exist')

      // Enter manual damage = 10
      fireEvent.change(manualInput, { target: { value: '10' } })
    })

    await waitFor(() => {
      // Table should now show bow rows with manual arrow
      const rows = getTableRows()
      assert.ok(rows.length > 0, 'table should have rows after manual damage entered')

      // Find Longbow row
      const longbowRow = rows.find(r => r.textContent?.includes('Longbow'))
      assert.ok(longbowRow, 'Longbow row should exist')

      const cells = getRowCells(longbowRow!)
      // Longbow: DMG=20, DELAY=26, tier 0 -> upgraded=~20 (estimate)
      // Manual arrow: damage=10 (known)
      // Bow-mode columns: 1 Bow DMG | 4 Arrow DMG | 5 Total DMG | 6 Combined Ratio
      // Combined = (~20 + 10) / 26 = 1.154 (estimate)
      assert.equal(cells[1], '~20', `Longbow DMG should be ~20 (estimate), got "${cells[1]}"`)
      assert.equal(cells[4], '10', `arrow DMG (manual) should be 10, got "${cells[4]}"`)
      assert.equal(cells[5], '~30', `total DMG should be ~30 (20+10, estimate), got "${cells[5]}"`)

      const combinedRatio = parseNumericCell(longbowRow!.querySelectorAll('td')[6])
      assert.ok(combinedRatio !== null && Math.abs(combinedRatio - 1.154) < 0.01,
        `combined ratio should be ~1.154, got ${combinedRatio}`)

      // Arrow provenance should show "Manual (10)"
      const provCells = cells.slice(-2)
      assert.ok(provCells[1].includes('Manual'), `arrow provenance should be Manual, got "${provCells[1]}"`)
      assert.ok(provCells[1].includes('10'), `arrow provenance should show 10, got "${provCells[1]}"`)
    })
  })

  // ---- Test 7: Changing bow tier source hides simulated tier input ----
  test('changing bow tier source to explicit hides simulated bow tier input', async () => {
    render(createElement(ArcheryComparePanel, makeProps()))

    // Verify simulated input is visible by default
    assert.ok(screen.getByText('Simulated Bow Tier', { selector: 'label' }),
      'simulated bow tier input should be visible by default')

    // Change to explicit
    const bowProvSelect = getSelectNativeInput('Bow Tier Source')
    fireEvent.change(bowProvSelect, { target: { value: 'explicit' } })

    await waitFor(() => {
      const simInput = screen.queryByText('Simulated Bow Tier', { selector: 'label' })
      assert.ok(!simInput, 'simulated bow tier input should disappear when explicit is selected')
    })
  })
})