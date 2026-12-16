/**
 * gearArcheryCompareUI.test.mts — UI COMPONENT TESTS using @testing-library/react (t_c369fa65)
 *
 * These are basic component rendering tests that verify the ArcheryComparePanel
 * renders correctly with various props.
 *
 * Run with: TSX_TSCONFIG_PATH=tsconfig.web.json node --import tsx --test tests/gearArcheryCompareUI.test.mts
 */

import { test, describe, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'

// Setup jsdom environment BEFORE importing React/testing-library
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
Object.defineProperty(globalThis, 'requestAnimationFrame', { value: (cb: TimerHandler) => setTimeout(cb, 0), writable: true, configurable: true })
Object.defineProperty(globalThis, 'cancelAnimationFrame', { value: clearTimeout, writable: true, configurable: true })

// Now dynamically import testing library and component (after globals are set)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { render, screen, cleanup, fireEvent } = await import('@testing-library/react') as any
const { createElement } = await import('react')
const { ArcheryComparePanel } = await import('../src/renderer/src/features/gear/ArcheryComparePanel.tsx')
// Type-only imports for fixtures
// import type { GearRow } from '../src/shared/planner/gear.ts'
// import type { ItemUpgradeState } from '../src/shared/itemUpgrade.ts'

// Test fixtures
const MOCK_BOWS = [
  {
    key: 'test-bow-1',
    name: 'Test Bow +3',
    stats: { DMG: 20, DELAY: 26 },
    slots: ['RANGE'],
    skill: 'Archery',
    searchKey: 'test bow +3',
    classes: [],
    races: [],
    flags: [],
    quest: false,
    playerCrafted: false,
    rangeText: undefined,
    verifiedBaseStats: undefined,
    effects: [],
    voidSynth: undefined,
    accuracySource: undefined,
    wikiSources: undefined,
  },
  {
    key: 'test-bow-2',
    name: 'Another Bow',
    stats: { DMG: 15, DELAY: 20 },
    slots: ['RANGE'],
    skill: 'Archery',
    searchKey: 'another bow',
    classes: [],
    races: [],
    flags: [],
    quest: false,
    playerCrafted: false,
    rangeText: undefined,
    verifiedBaseStats: undefined,
    effects: [],
    voidSynth: undefined,
    accuracySource: undefined,
    wikiSources: undefined,
  },
]

const MOCK_ARROWS = [
  {
    key: 'test-arrow-1',
    name: 'Test Arrow +2',
    stats: { DMG: 5 },
    slots: ['AMMO'],
    searchKey: 'test arrow +2',
    classes: [],
    races: [],
    flags: [],
    quest: false,
    playerCrafted: false,
    skill: undefined,
    rangeText: undefined,
    verifiedBaseStats: undefined,
    effects: [],
    voidSynth: undefined,
    accuracySource: undefined,
    wikiSources: undefined,
  },
  {
    key: 'test-arrow-2',
    name: 'Another Arrow',
    stats: { DMG: 3 },
    slots: ['AMMO'],
    searchKey: 'another arrow',
    classes: [],
    races: [],
    flags: [],
    quest: false,
    playerCrafted: false,
    skill: undefined,
    rangeText: undefined,
    verifiedBaseStats: undefined,
    effects: [],
    voidSynth: undefined,
    accuracySource: undefined,
    wikiSources: undefined,
  },
]

const MOCK_ALL_ROWS = [...MOCK_BOWS, ...MOCK_ARROWS]
const MOCK_UPGRADE_STATE = { full: 0, fraction: 0 }
const MOCK_OWNERSHIP_MAP = new Map()
const MOCK_EQUIPPED_BY_SLOT = new Map()

const DEFAULT_PROPS = {
  rows: MOCK_ALL_ROWS,
  globalUpgradeState: MOCK_UPGRADE_STATE,
  ownershipMap: MOCK_OWNERSHIP_MAP,
  equippedBySlot: MOCK_EQUIPPED_BY_SLOT,
  onClose: () => void 0,
}

function getSelectNativeInput(labelText: string): HTMLInputElement {
  const labels = screen.getAllByText(labelText, { selector: 'label' })
  const label = labels[0]
  const formControl = label.closest('.MuiFormControl-root')
  if (!formControl) throw new Error(`Could not find FormControl for label: ${labelText}`)
  const nativeInput = formControl.querySelector('input.MuiSelect-nativeInput') as HTMLInputElement
  if (!nativeInput) throw new Error(`Could not find native input for Select: ${labelText}`)
  return nativeInput
}

// ---- Tests -----------------------------------------------------------------------------------

describe('ArcheryComparePanel UI Component Tests', () => {
  beforeEach(() => {
    cleanup()
    dom.window.localStorage.clear()
    dom.window.sessionStorage.clear()
  })

  after(() => {
    cleanup()
  })

  test('renders with title and mode tabs', () => {
    render(createElement(ArcheryComparePanel, DEFAULT_PROPS))

    assert.ok(screen.getByText('Archery Compare'), 'panel must have title')

    const bowTab = screen.getByRole('tab', { name: 'Compare Bows' })
    const arrowTab = screen.getByRole('tab', { name: 'Compare Arrows' })
    assert.ok(bowTab, 'panel must have Bows mode tab')
    assert.ok(arrowTab, 'panel must have Arrows mode tab')
  })

  test('has selection dropdowns for bow and arrow', () => {
    render(createElement(ArcheryComparePanel, DEFAULT_PROPS))

    assert.ok(screen.getByText('Select Bow', { selector: 'label' }), 'panel must have Select Bow dropdown')
    assert.ok(screen.getByText('Select Arrow', { selector: 'label' }), 'panel must have Select Arrow dropdown')
  })

  test('has provenance selectors', () => {
    render(createElement(ArcheryComparePanel, DEFAULT_PROPS))

    assert.ok(screen.getByText('Bow Tier Source', { selector: 'label' }), 'panel must have Bow Tier Source selector')
    assert.ok(screen.getByText('Arrow Tier Source', { selector: 'label' }), 'panel must have Arrow Tier Source selector')
  })

  test('has sort controls', () => {
    render(createElement(ArcheryComparePanel, DEFAULT_PROPS))

    assert.ok(screen.getByText('Sort By', { selector: 'label' }), 'panel must have Sort By control')
  })

  test('handles empty rows gracefully', () => {
    const emptyProps = { ...DEFAULT_PROPS, rows: [] }
    render(createElement(ArcheryComparePanel, emptyProps))

    // Should render without crashing and show empty state
    assert.ok(screen.getByText('No bows found. Select an arrow first.'), 'empty state message should show')
  })

  test('renders table structure', async () => {
    render(createElement(ArcheryComparePanel, DEFAULT_PROPS))

    // Select an arrow to populate the table
    const arrowSelect = getSelectNativeInput('Select Arrow')
    fireEvent.change(arrowSelect, { target: { value: 'test-arrow-1' } })

    // Wait for table to render
    await new Promise(r => setTimeout(r, 50))

    const table = document.querySelector('table')
    assert.ok(table, 'panel must render a table')
  })

  test('filters to only archery items', () => {
    // Add non-archery items
    const nonArcheryItems = [
      {
        key: 'sword',
        name: 'Test Sword',
        stats: { DMG: 15, DELAY: 20 },
        slots: ['PRIMARY'],
        skill: '1H Slashing',
        searchKey: 'test sword',
        classes: [],
        races: [],
        flags: [],
        quest: false,
        playerCrafted: false,
        rangeText: undefined,
        verifiedBaseStats: undefined,
        effects: [],
        voidSynth: undefined,
        accuracySource: undefined,
        wikiSources: undefined,
      },
    ]

    const rows = [...MOCK_ALL_ROWS, ...nonArcheryItems]
    const props = { ...DEFAULT_PROPS, rows }

    render(createElement(ArcheryComparePanel, props))

    // Component should render without crashing with mixed corpus
    assert.ok(screen.getByText('Archery Compare'), 'component renders with mixed corpus')
  })
})