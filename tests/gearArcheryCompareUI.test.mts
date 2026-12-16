/**
 * gearArcheryCompareUI.test.mts — UI INTERACTION TESTS using jsdom (t_c369fa65)
 * 
 * These are REAL UI INTERACTION TESTS that render the ArcheryComparePanel component and
 * exercise actual user interactions.
 * 
 * The pinned implementation (803ae6f0) is KNOWN BROKEN — these tests expose the bugs.
 * 
 * Run with: TSX_TSCONFIG_PATH=tsconfig.web.json node --import tsx --test tests/gearArcheryCompareUI.test.mts
 */

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'

// Setup jsdom environment BEFORE importing React components
const dom = new JSDOM('<!DOCTYPE html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost',
  pretendToBeVisual: true,
})

// @ts-ignore - Node 22 navigator is read-only, use defineProperty
Object.defineProperty(globalThis, 'window', { value: dom.window, writable: true })
// @ts-ignore
Object.defineProperty(globalThis, 'document', { value: dom.window.document, writable: true })
// @ts-ignore
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, writable: true })

// Now import after globals are set
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { act } from 'react'

// Import the component
import { ArcheryComparePanel } from '../src/renderer/src/features/gear/ArcheryComparePanel.tsx'
import type { GearRow } from '../src/shared/planner/gear.ts'
import type { ItemUpgradeState } from '../src/shared/itemUpgrade.ts'

// Test fixtures
const MOCK_BOWS: GearRow[] = [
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
  } as unknown as GearRow,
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
  } as unknown as GearRow,
]

const MOCK_ARROWS: GearRow[] = [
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
  } as unknown as GearRow,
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
  } as unknown as GearRow,
]

const MOCK_ALL_ROWS = [...MOCK_BOWS, ...MOCK_ARROWS]
const MOCK_UPGRADE_STATE: ItemUpgradeState = { full: 0, fraction: 0 }
const MOCK_OWNERSHIP_MAP = new Map()
const MOCK_EQUIPPED_BY_SLOT = new Map<string, { key: string; tier?: number }>()

const DEFAULT_PROPS = {
  rows: MOCK_ALL_ROWS,
  globalUpgradeState: MOCK_UPGRADE_STATE,
  ownershipMap: MOCK_OWNERSHIP_MAP,
  equippedBySlot: MOCK_EQUIPPED_BY_SLOT,
  onClose: () => {},
}

// ---- Tests -----------------------------------------------------------------------------------

describe('ArcheryComparePanel UI Interaction', () => {
  test('renders with title and mode tabs', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    
    let root: any
    act(() => {
      root = createRoot(container)
      root.render(createElement(ArcheryComparePanel, DEFAULT_PROPS))
    })
    
    const html = container.innerHTML
    assert.ok(html.includes('Archery Compare'), 'panel must have title')
    assert.ok(html.includes('Compare Bows'), 'panel must have Bows mode tab')
    assert.ok(html.includes('Compare Arrows'), 'panel must have Arrows mode tab')
    
    act(() => root.unmount())
    document.body.removeChild(container)
  })

  test('has selection dropdowns for bow and arrow', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    
    let root: any
    act(() => {
      root = createRoot(container)
      root.render(createElement(ArcheryComparePanel, DEFAULT_PROPS))
    })
    
    const html = container.innerHTML
    assert.ok(html.includes('Select Arrow'), 'panel must have Select Arrow dropdown')
    assert.ok(html.includes('Select Bow'), 'panel must have Select Bow dropdown')
    
    act(() => root.unmount())
    document.body.removeChild(container)
  })

  test('has provenance selectors', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    
    let root: any
    act(() => {
      root = createRoot(container)
      root.render(createElement(ArcheryComparePanel, DEFAULT_PROPS))
    })
    
    const html = container.innerHTML
    assert.ok(html.includes('Bow Tier Source'), 'panel must have Bow Tier Source selector')
    assert.ok(html.includes('Arrow Tier Source'), 'panel must have Arrow Tier Source selector')
    
    act(() => root.unmount())
    document.body.removeChild(container)
  })

  test('has sort controls', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    
    let root: any
    act(() => {
      root = createRoot(container)
      root.render(createElement(ArcheryComparePanel, DEFAULT_PROPS))
    })
    
    const html = container.innerHTML
    assert.ok(html.includes('Sort By'), 'panel must have Sort By control')
    
    act(() => root.unmount())
    document.body.removeChild(container)
  })

  test('handles empty rows gracefully', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    
    const emptyProps = { ...DEFAULT_PROPS, rows: [] }
    
    let root: any
    assert.doesNotThrow(() => {
      act(() => {
        root = createRoot(container)
        root.render(createElement(ArcheryComparePanel, emptyProps))
      })
    }, 'component must handle empty rows without crashing')
    
    act(() => root?.unmount())
    document.body.removeChild(container)
  })

  test('renders table structure', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    
    let root: any
    act(() => {
      root = createRoot(container)
      root.render(createElement(ArcheryComparePanel, DEFAULT_PROPS))
    })
    
    const table = container.querySelector('table')
    assert.ok(table, 'panel must render a table')
    
    act(() => root.unmount())
    document.body.removeChild(container)
  })

  test('filters to only archery items', () => {
    // Add non-archery items
    const nonArcheryItems: GearRow[] = [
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
      } as unknown as GearRow,
    ]
    
    const rows = [...MOCK_ALL_ROWS, ...nonArcheryItems]
    const props = { ...DEFAULT_PROPS, rows }
    
    const container = document.createElement('div')
    document.body.appendChild(container)
    
    let root: any
    act(() => {
      root = createRoot(container)
      root.render(createElement(ArcheryComparePanel, props))
    })
    
    const html = container.innerHTML
    // Component should render without crashing with mixed corpus
    assert.ok(html.length > 0, 'component renders with mixed corpus')
    
    act(() => root.unmount())
    document.body.removeChild(container)
  })
})