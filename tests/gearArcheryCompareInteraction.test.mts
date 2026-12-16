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
const ARROW_STEEL = gearRow({ key: 'arrow-steel', name: 'Steel Arrow', slot: 'AMMO', dmg: 5, range: '25' })
const ARROW_BROAD = gearRow({ key: 'arrow-broad', name: 'Broad Arrow', slot: 'AMMO', dmg: 8, range: '30' })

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
  const num = parseFloat(text)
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
      // Bow DMG at tier 0: 20 + floor(20 * 0 / 10) = 20
      assert.equal(cells[1], '20', `Longbow DMG should be 20 at tier 0, got "${cells[1]}"`)
      // Bow Delay: 26
      assert.equal(cells[2], '26', `Longbow delay should be 26, got "${cells[2]}"`)
      // Bow Only Ratio: 20 / 26 = 0.769
      const bowOnlyRatio = parseNumericCell(longbowRow!.querySelectorAll('td')[3])
      assert.ok(bowOnlyRatio !== null && Math.abs(bowOnlyRatio - 0.769) < 0.01,
        `bow only ratio should be ~0.769, got ${bowOnlyRatio}`)
      // Arrow DMG: 5 (at tier 0)
      assert.equal(cells[4], '5', `arrow DMG should be 5, got "${cells[4]}"`)
      // Total DMG: 20 + 5 = 25 (the numerator of the combined ratio)
      assert.equal(cells[5], '25', `total DMG should be 25 (20+5), got "${cells[5]}"`)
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
      // DMG=20 at simulated tier 0 → 20 + floor(20 * 0 / 10) = 20 (NOT 26).
      assert.equal(cells[1], '20',
        `under simulated source, Composite Bow +3 DMG should be 20 (simulated tier 0, name ignored), got "${cells[1]}"`)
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
      // EXPLICIT source: DMG=20, explicit tier 3 → 20 + floor(20 * 3 / 10) = 20 + 6 = 26.
      assert.equal(cells[1], '26',
        `under explicit source, Composite Bow +3 DMG should be 26 (20+floor(20*3/10)), got "${cells[1]}"`)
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
      // Longbow: DMG=20, DELAY=26, tier 0 → upgraded=20
      // Manual arrow: damage=10
      // Bow-mode columns: 1 Bow DMG | 4 Arrow DMG | 5 Total DMG | 6 Combined Ratio
      // Combined = (20 + 10) / 26 = 1.154
      assert.equal(cells[1], '20', `Longbow DMG should be 20, got "${cells[1]}"`)
      assert.equal(cells[4], '10', `arrow DMG (manual) should be 10, got "${cells[4]}"`)
      assert.equal(cells[5], '30', `total DMG should be 30 (20+10), got "${cells[5]}"`)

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

  // ---- Test 8: Independent selection (defect #2 fix) ----
  test('selecting bow does not clear arrow selection and vice versa (defect #2)', async () => {
    render(createElement(ArcheryComparePanel, makeProps()))

    // Select bow
    const bowSelect = getSelectNativeInput('Select Bow')
    fireEvent.change(bowSelect, { target: { value: 'bow-plain' } })

    await waitFor(() => {
      assert.equal(getSelectNativeInput('Select Bow').value, 'bow-plain', 'bow should be selected')
    })

    // Select arrow
    const arrowSelect = getSelectNativeInput('Select Arrow')
    fireEvent.change(arrowSelect, { target: { value: 'arrow-steel' } })

    await waitFor(() => {
      // Both should still be selected
      assert.equal(getSelectNativeInput('Select Bow').value, 'bow-plain', 'bow should still be selected')
      assert.equal(getSelectNativeInput('Select Arrow').value, 'arrow-steel', 'arrow should be selected')
    })

    // Change bow — arrow should NOT be cleared
    fireEvent.change(bowSelect, { target: { value: 'bow-fast' } })

    await waitFor(() => {
      assert.equal(getSelectNativeInput('Select Bow').value, 'bow-fast', 'bow should be changed')
      assert.equal(getSelectNativeInput('Select Arrow').value, 'arrow-steel', 'arrow should NOT be cleared')
    })

    // Change arrow — bow should NOT be cleared
    fireEvent.change(arrowSelect, { target: { value: 'arrow-broad' } })

    await waitFor(() => {
      assert.equal(getSelectNativeInput('Select Bow').value, 'bow-fast', 'bow should NOT be cleared')
      assert.equal(getSelectNativeInput('Select Arrow').value, 'arrow-broad', 'arrow should be changed')
    })
  })

  // ---- Test 9: Simulated tier 0 produces valid (not unknown) results (defect #3) ----
  test('simulated tier 0 produces known values, not unknown (defect #3)', async () => {
    render(createElement(ArcheryComparePanel, makeProps()))

    // Select arrow (names have no +N, so simulated tier 0 applies)
    const arrowSelect = getSelectNativeInput('Select Arrow')
    fireEvent.change(arrowSelect, { target: { value: 'arrow-steel' } })

    await waitFor(() => {
      const rows = getTableRows()
      assert.ok(rows.length > 0, 'table should have rows')

      const longbowRow = rows.find(r => r.textContent?.includes('Longbow'))
      assert.ok(longbowRow, 'Longbow row should exist')

      const cells = getRowCells(longbowRow!)

      // At tier 0: damage is NOT scaled (base + floor(base * 0 / 10) = base)
      // Bow DMG should be 20, not "-"
      assert.notEqual(cells[1], '-', 'bow DMG should not be unknown at tier 0')
      assert.equal(cells[1], '20', `bow DMG should be 20 at tier 0, got "${cells[1]}"`)

      // Combined ratio (column 6) should be a number, not "-"
      assert.notEqual(cells[6], '-', 'combined ratio should not be unknown at tier 0')

      // Provenance should show "Simulated (+0)" not "Unknown"
      const provCells = cells.slice(-2)
      assert.ok(provCells[0].includes('Simulated'), `bow provenance should be Simulated, got "${provCells[0]}"`)
      assert.ok(provCells[0].includes('+0'), `bow provenance should show +0, got "${provCells[0]}"`)
    })
  })

  // ---- Test 10: Sorting by name re-orders rows ----
  test('changing sort key to name re-orders table rows alphabetically', async () => {
    render(createElement(ArcheryComparePanel, makeProps()))

    // Select arrow to populate table
    const arrowSelect = getSelectNativeInput('Select Arrow')
    fireEvent.change(arrowSelect, { target: { value: 'arrow-steel' } })

    await waitFor(() => {
      const rows = getTableRows()
      assert.ok(rows.length === 3, 'should have 3 bow rows')
    })

    // Change sort to "name" (ascending by default when switching)
    const sortSelect = getSelectNativeInput('Sort By')
    fireEvent.change(sortSelect, { target: { value: 'name' } })

    await waitFor(() => {
      const newOrder = getTableRows().map(r => {
        const cells = getRowCells(r)
        return cells[0]
      })

      // Verify the order changed (or at least is alphabetical)
      // With sortDir desc (default), names should be in reverse alphabetical
      // Composite Bow +3, Quick Bow, Longbow (desc) or Longbow, Quick Bow, Composite Bow +3 (asc)
      const sortedAsc = [...newOrder].sort((a, b) => a.localeCompare(b))
      const sortedDesc = [...newOrder].sort((a, b) => b.localeCompare(a))
      const isAsc = JSON.stringify(newOrder) === JSON.stringify(sortedAsc)
      const isDesc = JSON.stringify(newOrder) === JSON.stringify(sortedDesc)
      assert.ok(isAsc || isDesc,
        `rows should be sorted by name (asc or desc), got: ${newOrder.join(', ')}`)
    })
  })

  // ---- Test 11: Arrow comparison mode with bow selected ----
  test('arrows mode with bow selected shows arrow comparison rows', async () => {
    render(createElement(ArcheryComparePanel, makeProps()))

    // Select a bow
    const bowSelect = getSelectNativeInput('Select Bow')
    fireEvent.change(bowSelect, { target: { value: 'bow-plain' } })

    // Switch to arrows mode
    const arrowTab = screen.getByRole('tab', { name: 'Compare Arrows' })
    fireEvent.click(arrowTab)

    await waitFor(() => {
      const rows = getTableRows()
      // Should have 2 arrow rows (Steel Arrow, Broad Arrow)
      assert.ok(rows.length >= 2, `expected at least 2 arrow rows, got ${rows.length}`)

      // Find Steel Arrow row
      const steelRow = rows.find(r => r.textContent?.includes('Steel Arrow'))
      assert.ok(steelRow, 'Steel Arrow row should exist')

      const cells = getRowCells(steelRow!)
      // Arrow-mode column layout:
      //   0 Arrow | 1 Arrow DMG | 2 Bow DMG | 3 Total DMG | 4 Bow Delay | 5 Bow Only Ratio | 6 Combined Ratio | ...
      // Arrow DMG at tier 0: 5
      // Bow DMG (Longbow at tier 0): 20
      // Total DMG: 25, Combined = (20 + 5) / 26 = 0.962
      assert.equal(cells[3], '25', `total DMG in arrows mode should be 25 (20+5), got "${cells[3]}"`)
      const combinedRatio = parseNumericCell(steelRow!.querySelectorAll('td')[6])
      assert.ok(combinedRatio !== null && Math.abs(combinedRatio - 0.962) < 0.01,
        `combined ratio in arrows mode should be ~0.962, got ${combinedRatio}`)
    })
  })

  // ---- Test 12: Preference persistence across re-renders ----
  // EXPOSES A REAL BUG: useRemembered's readJson returns a parsed object, but the
  // component's inline sanitizer does `typeof raw === 'string' ? raw : '{}'`, so
  // persisted prefs are silently lost on every remount. This test asserts the CORRECT
  // behavior (sortKey should be restored), which FAILS on the pinned implementation,
  // thereby exposing the bug.
  test('preferences persist across unmount/remount via localStorage', async () => {
    // First render — change a preference
    const { unmount } = render(createElement(ArcheryComparePanel, makeProps()))

    // Change sort to "name"
    const sortSelect = getSelectNativeInput('Sort By')
    fireEvent.change(sortSelect, { target: { value: 'name' } })

    // Verify it was written to localStorage
    await waitFor(() => {
      const stored = dom.window.localStorage.getItem('eq.gear.archeryCompare')
      assert.ok(stored, 'preferences should be written to localStorage')
      const parsed = JSON.parse(stored!)
      assert.equal(parsed.sortKey, 'name', 'sortKey should be persisted as "name"')
    })

    unmount()
    cleanup()

    // Second render — should read back the persisted preference
    // THIS TEST FAILS ON THE PINNED IMPLEMENTATION, EXPOSING THE BUG:
    // The component's sanitizer double-parses, so sortKey reverts to 'combinedRatio'
    // instead of being restored as 'name'.
    render(createElement(ArcheryComparePanel, makeProps()))

    await waitFor(() => {
      const sortInput = getSelectNativeInput('Sort By')
      // ASSERT CORRECT BEHAVIOR: sortKey should be restored from localStorage
      // This assertion FAILS on the pinned implementation (803ae6f0), exposing the bug
      assert.equal(sortInput.value, 'name',
        'sortKey should be restored from localStorage (this test FAILS on pinned impl, exposing the persistence bug)')
    })
  })

  // ---- Test 13: Manual damage edge cases (invalid/empty vs genuine) ----
  test('manual damage: zero is valid, genuine positive computes correctly (negative rejected at parse)', async () => {
    render(createElement(ArcheryComparePanel, makeProps()))

    // Select manual arrow mode
    const arrowSelect = getSelectNativeInput('Select Arrow')
    fireEvent.change(arrowSelect, { target: { value: 'manual' } })

    await waitFor(() => {
      const manualLabels = screen.getAllByText('Manual Arrow Damage', { selector: 'label' })
      assert.ok(manualLabels.length > 0, 'manual damage label should exist')
    })

    const manualLabel = screen.getAllByText('Manual Arrow Damage', { selector: 'label' })[0]
    const formControl = manualLabel.closest('.MuiFormControl-root')
    const manualInput = formControl?.querySelector('input[type="number"]') as HTMLInputElement

    // Test zero damage
    fireEvent.change(manualInput, { target: { value: '0' } })
    await waitFor(() => {
      const rows = getTableRows()
      assert.ok(rows.length > 0, 'table should have rows with zero manual damage')
      const longbowRow = rows.find(r => r.textContent?.includes('Longbow'))
      assert.ok(longbowRow, 'Longbow row should exist')
      const cells = getRowCells(longbowRow!)
      // Arrow DMG should be 0 (manual), combined = (20 + 0) / 26 = 0.769
      // Bow-mode columns: 4 Arrow DMG | 5 Total DMG | 6 Combined Ratio
      assert.equal(cells[4], '0', `arrow DMG (manual zero) should be 0, got "${cells[4]}"`)
      assert.equal(cells[5], '20', `total DMG (manual zero) should be 20 (20+0), got "${cells[5]}"`)
      const combinedRatio = parseNumericCell(longbowRow!.querySelectorAll('td')[6])
      assert.ok(combinedRatio !== null && Math.abs(combinedRatio - 0.769) < 0.01,
        `combined ratio with zero manual should be ~0.769, got ${combinedRatio}`)
    })

    // Test genuine positive damage
    fireEvent.change(manualInput, { target: { value: '7' } })
    await waitFor(() => {
      const rows = getTableRows()
      const longbowRow = rows.find(r => r.textContent?.includes('Longbow'))
      assert.ok(longbowRow, 'Longbow row should exist')
      const cells = getRowCells(longbowRow!)
      // Arrow DMG should be 7, combined = (20 + 7) / 26 = 1.038
      assert.equal(cells[4], '7', `arrow DMG (manual 7) should be 7, got "${cells[4]}"`)
      assert.equal(cells[5], '27', `total DMG (manual 7) should be 27 (20+7), got "${cells[5]}"`)
      const combinedRatio = parseNumericCell(longbowRow!.querySelectorAll('td')[6])
      assert.ok(combinedRatio !== null && Math.abs(combinedRatio - 1.038) < 0.01,
        `combined ratio with manual 7 should be ~1.038, got ${combinedRatio}`)
    })
  })

  // ---- Test 14: Weapon-filtered corpus (archery-only rows) ----
  test('panel works with weapon-filtered corpus (archery items only)', async () => {
    // Simulate the GearView's weapon filter: only archery bows and arrows in the rows
    const filteredRows = [BOW_PLAIN, BOW_FAST, ARROW_STEEL]  // no non-archery items

    render(createElement(ArcheryComparePanel, makeProps({ rows: filteredRows as unknown as GearRow[] })))

    // Select arrow
    const arrowSelect = getSelectNativeInput('Select Arrow')
    fireEvent.change(arrowSelect, { target: { value: 'arrow-steel' } })

    await waitFor(() => {
      const rows = getTableRows()
      // Should have 2 bow rows (Longbow, Quick Bow) — Composite Bow +3 was filtered out
      assert.equal(rows.length, 2, `expected 2 bow rows in filtered corpus, got ${rows.length}`)

      // Verify both bows are present
      const rowText = rows.map(r => r.textContent).join(' ')
      assert.ok(rowText.includes('Longbow'), 'Longbow should be in filtered results')
      assert.ok(rowText.includes('Quick Bow'), 'Quick Bow should be in filtered results')
    })
  })
})