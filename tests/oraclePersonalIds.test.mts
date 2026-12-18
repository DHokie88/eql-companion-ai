// ============================================================================
// tests/oraclePersonal/ids.test.mts — Stable ID uniqueness tests
// ============================================================================

import { describe, it } from 'node:test'
import { ok } from 'assert'
import type { EvidenceRecord } from '../src/main/oracle/personal/types'

describe('EvidenceRecord — stable ID uniqueness', () => {
  const allIds = new Set<string>()

  function checkUnique(record: EvidenceRecord) {
    const key = `${record.kind}:${record.id}`
    ok(!allIds.has(key), `Duplicate ID: ${key}`)
    allIds.add(key)
  }

  it('character records have unique IDs', () => {
    const ids = ['character:level', 'character:combo', 'character:zone', 'character:server', 'character:race']
    for (const id of ids) {
      checkUnique({ kind: 'character', title: '', text: '', attribution: '', date: null, url: null, id })
    }
  })

  it('history records have unique IDs', () => {
    const ids = ['history:loot-1', 'history:kill-summary', 'history:combat-last-fight', 'history:fight-comparison']
    for (const id of ids) {
      checkUnique({ kind: 'history', title: '', text: '', attribution: '', date: null, url: null, id })
    }
  })

  it('client records have unique IDs', () => {
    const ids = ['client:buff-1', 'client:timer-1', 'client:proc-summary']
    for (const id of ids) {
      checkUnique({ kind: 'client', title: '', text: '', attribution: '', date: null, url: null, id })
    }
  })
})