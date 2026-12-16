/** Rendered regression: Gear filtering, unscaled base damage, and ammo visibility. */

import { test, describe, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import type { GearRow } from '../src/shared/planner/gear.ts'
import { DEFAULT_GEAR_FILTERS, filterGearRows } from '../src/renderer/src/features/gear/gearFilter.ts'
import { scaleGearRow } from '../src/shared/planner/gearScale.ts'
import { upgradeStateForTier } from '../src/shared/itemUpgrade.ts'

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

function getRowCells(row: Element): string[] {
  return Array.from(row.querySelectorAll('td')).map(c => c.textContent?.trim() ?? '')
}

describe('Gear integration: independent tiers and ammo filters', () => {
  beforeEach(() => { cleanup(); dom.window.localStorage.clear(); dom.window.sessionStorage.clear() })
  after(() => { cleanup() })

  test('Gear Archery filter retains eligible ammo and uses base damage independently of global tier', async () => {
    const gearFilters = { ...DEFAULT_GEAR_FILTERS, weaponTypes: ['ARCHERY' as const], slots: ['RANGE' as const], ownedOnly: true, eraOnly: true }
    const deps = {
      isOwned: (row: GearRow) => row.key === 'bow-plain' || row.key === 'arrow-steel',
      eraHidden: (row: GearRow) => row.key === 'arrow-broad',
    }
    const scaledRows = ROWS.map(row => scaleGearRow(row, upgradeStateForTier(5)))
    const tableRows = filterGearRows(scaledRows, gearFilters, deps)
    const ammoRows = filterGearRows(ROWS, { ...gearFilters, weaponTypes: [], slots: [] }, deps)
    assert.equal(tableRows.find(row => row.key === 'bow-plain')?.stats.DMG, 30)
    assert.equal(tableRows.some(row => row.key === 'arrow-steel'), false)
    render(createElement(ArcheryComparePanel, {
      ...makeProps({ rows: tableRows, globalUpgradeState: { full: 5, fraction: 0 } }),
      allRows: ROWS, baseRows: ROWS, arrowRows: ammoRows,
    }))
    fireEvent.change(getSelectNativeInput('Select Arrow'), { target: { value: 'arrow-steel' } })
    await waitFor(() => {
      const bow = getTableRows().find(row => row.textContent?.includes('Longbow'))
      assert.ok(bow)
      assert.equal(getRowCells(bow)[1], '~20', 'archery +0 uses unscaled damage despite global +5 (shown as estimate)')
    })
    fireEvent.change(getSelectNativeInput('Select Bow'), { target: { value: 'bow-plain' } })
    fireEvent.click(screen.getByRole('tab', { name: 'Compare Arrows' }))
    await waitFor(() => {
      const text = getTableRows().map(row => row.textContent).join(' ')
      assert.ok(text.includes('Steel Arrow'), 'owned, in-era ammo remains visible under Archery')
      assert.ok(!text.includes('Broad Arrow'), 'filtered-out ammo must not return')
    })
  })

  test('an empty eligible ammo set does not fall back to unfiltered arrows', async () => {
    render(createElement(ArcheryComparePanel, {
      ...makeProps({ rows: [BOW_PLAIN] }), allRows: ROWS, baseRows: ROWS, arrowRows: [],
    }))
    fireEvent.change(getSelectNativeInput('Select Bow'), { target: { value: 'bow-plain' } })
    fireEvent.click(screen.getByRole('tab', { name: 'Compare Arrows' }))
    await waitFor(() => {
      const text = getTableRows().map(row => row.textContent).join(' ')
      assert.ok(!text.includes('Steel Arrow') && !text.includes('Broad Arrow'))
    })
  })

})
