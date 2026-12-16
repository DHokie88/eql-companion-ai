// gearIndexSerialization.test.mts — IPC BOUNDARY SERIALIZATION REGRESSION
//
// The Gear planner's `IPC.gearIndex` returns a `GearIndexPayload` that crosses Electron's
// `ipcMain.handle` boundary. Electron uses `structuredClone` for this, which CANNOT clone
// functions. The `ItemTypeIndex` used to be an interface with a method (`itemTypesFor()`) and
// that caused a `DataCloneError` at the IPC boundary (coordinator comment #1246).
//
// This test proves that the served payload is fully serializable by `structuredClone` — the same
// mechanism Electron uses. If a future change accidentally adds a non-serializable value (a
// function, a symbol, a class instance, etc.) to `GearIndexPayload` or any nested type, this
// test will fail immediately rather than at runtime in the app.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import itemsJson from '../src/main/data/items.json'
import type { ItemDbFile } from '../src/main/itemsDb'
import { buildGearIndex } from '../src/main/planner/gearIndex'
import type { GearIndexPayload } from '../src/shared/planner/gear'

const file = itemsJson as unknown as ItemDbFile

test('GearIndexPayload is fully serializable by structuredClone (IPC boundary regression)', () => {
  const payload = buildGearIndex(file)

  // This is what Electron does internally when crossing the ipcMain.handle boundary.
  // If ANY value in the payload is not serializable (functions, symbols, class instances,
  // DOM nodes, etc.), this will throw a DataCloneError.
  let cloned: GearIndexPayload
  assert.doesNotThrow(() => {
    cloned = structuredClone(payload)
  }, 'structuredClone must not throw — payload must be pure data')

  // Verify the clone is structurally intact: version, scrapedAt, rows, stats, itemTypeIndex.
  assert.equal(cloned!.version, payload.version)
  assert.equal(cloned!.scrapedAt, payload.scrapedAt)
  assert.equal(cloned!.rows.length, payload.rows.length)
  assert.equal(cloned!.stats.pages, payload.stats.pages)
  assert.equal(cloned!.stats.weaponRows, payload.stats.weaponRows)
  assert.equal(cloned!.stats.effectRows, payload.stats.effectRows)

  // itemTypeIndex: must be a Map (serializable) and survive the clone.
  assert.ok(payload.itemTypeIndex !== null, 'itemTypeIndex must be present for the real corpus')
  assert.ok(cloned!.itemTypeIndex !== null, 'cloned itemTypeIndex must be present')
  assert.ok(cloned!.itemTypeIndex instanceof Map, 'cloned itemTypeIndex must be a Map')
  assert.equal(cloned!.itemTypeIndex.size, payload.itemTypeIndex!.size)

  // Spot-check a known arrow entry survives the clone with correct types.
  const originalArrowTypes = payload.itemTypeIndex!.get('shardwing arrow')
  const clonedArrowTypes = cloned!.itemTypeIndex!.get('shardwing arrow')
  assert.deepEqual(clonedArrowTypes, originalArrowTypes)
  assert.ok(Array.isArray(clonedArrowTypes), 'cloned value must be an array')
  assert.ok(clonedArrowTypes!.every((n) => typeof n === 'number'), 'cloned values must be numbers')

  // Verify NO functions anywhere in the payload (defense in depth).
  function assertNoFunctions(obj: unknown, path = 'root'): void {
    if (obj === null || obj === undefined) return
    if (typeof obj === 'function') {
      throw new Error(`Function found at ${path} — not serializable`)
    }
    if (typeof obj === 'object') {
      if (obj instanceof Map) {
        for (const [k, v] of obj) {
          assertNoFunctions(k, `${path}.Map.key`)
          assertNoFunctions(v, `${path}.Map.value`)
        }
      } else if (obj instanceof Set) {
        for (const v of obj) {
          assertNoFunctions(v, `${path}.Set.value`)
        }
      } else if (Array.isArray(obj)) {
        obj.forEach((v, i) => assertNoFunctions(v, `${path}[${i}]`))
      } else {
        for (const [k, v] of Object.entries(obj)) {
          assertNoFunctions(v, `${path}.${k}`)
        }
      }
    }
  }

  assert.doesNotThrow(() => assertNoFunctions(payload), 'payload must contain no functions')
})

test('itemTypeIndex round-trips through JSON (defense in depth for other transports)', () => {
  const payload = buildGearIndex(file)
  assert.ok(payload.itemTypeIndex !== null)

  // JSON.stringify does not handle Map natively, but we can convert to array and back.
  // This is a sanity check that the VALUES are JSON-serializable (arrays of numbers).
  const entries = [...payload.itemTypeIndex!.entries()]
  const json = JSON.stringify(entries)
  const parsed = JSON.parse(json) as [string, number[]][]
  const rebuilt = new Map<string, readonly number[]>(parsed.map(([k, v]) => [k, v]))

  assert.equal(rebuilt.size, payload.itemTypeIndex!.size)
  const arrowTypes = rebuilt.get('shardwing arrow')
  assert.deepEqual(arrowTypes, payload.itemTypeIndex!.get('shardwing arrow'))
})
