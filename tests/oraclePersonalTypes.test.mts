// ============================================================================
// tests/oraclePersonal/types.test.mts — Types shape tests
// ============================================================================

import { describe, it } from 'node:test'
import { strictEqual, ok, deepStrictEqual } from 'assert'
import type {
  EvidenceRecord,
  EvidenceKind,
  EvidenceOptions,
} from '../src/main/oracle/personal/types.ts'

describe('personal/types.ts — EvidenceRecord shape', () => {
  it('allows all five kinds', () => {
    const kinds: EvidenceKind[] = ['character', 'client', 'history', 'web', 'notes']
    for (const kind of kinds) {
      const record: EvidenceRecord = {
        kind,
        title: 'Test',
        text: 'Test evidence',
        attribution: 'test',
        date: new Date().toISOString(),
        url: null,
        id: `${kind}:test`,
      }
      strictEqual(record.kind, kind)
    }
  })

  it('requires stable ID unique by kind', () => {
    const record: EvidenceRecord = {
      kind: 'character',
      title: 'Level',
      text: 'Level 50',
      attribution: 'character module',
      date: '2026-01-15T10:30:00.000Z',
      url: null,
      id: 'character:level',
    }
    strictEqual(record.id, 'character:level')
  })

  it('allows null date for timeless evidence', () => {
    const record: EvidenceRecord = {
      kind: 'notes',
      title: 'Note',
      text: 'This is a note',
      attribution: 'user',
      date: null,
      url: null,
      id: 'notes:1',
    }
    strictEqual(record.date, null)
  })
})

describe('personal/types.ts — EvidenceOptions shape', () => {
  it('accepts abort signal', () => {
    const controller = new AbortController()
    const options: EvidenceOptions = {
      signal: controller.signal,
      maxRecords: 10,
      kinds: ['character', 'history'],
    }
    ok(options.signal instanceof AbortSignal)
    strictEqual(options.maxRecords, 10)
    deepStrictEqual(options.kinds, ['character', 'history'])
  })

  it('works with partial options', () => {
    const options: EvidenceOptions = {}
    strictEqual(options.maxRecords, undefined)
    strictEqual(options.kinds, undefined)
  })
})