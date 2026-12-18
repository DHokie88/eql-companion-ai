// oracleArchiveQuery.test.mts — question parsing, overlap collapse and record shaping
// (Ask-data F). PURE half: a temp-dir store is seeded directly, no fs walk involved.

import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  answerQuestion, answerTopic, coverageOf, parseArchiveQuestion
} from '../src/main/oracle/archive/query'
import { archiveEvidenceRecords, noCharacterRecord } from '../src/main/oracle/archive/records'
import { ArchiveStore } from '../src/main/oracle/archive/store'
import type { ArchiveFact } from '../src/main/oracle/archive/types'

// Fixed "now": Tue Dec 15 2026 12:00:00 LOCAL — every expected bound below is computed with
// the same local Date arithmetic the parser uses, so the suite is timezone-independent.
const scope = { installId: 'inst', charId: 'char' }
const NOW = new Date(2026, 11, 15, 12, 0, 0).getTime()

function seedStore(): { store: ArchiveStore; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'oracle-archive-query-'))
  const store = new ArchiveStore(join(dir, 'archive.sqlite'))
  return { store, cleanup: () => { store.close(); rmSync(dir, { recursive: true, force: true }) } }
}

const sep = (day: number, h = 12, m = 0): number => new Date(2026, 8, day, h, m, 0).getTime()

test('the relevance gate: gameplay chatter gets nothing, history questions get the lane', () => {
  assert.equal(parseArchiveQuestion('how do I play a monk', NOW).relevant, false)
  assert.equal(parseArchiveQuestion('what spell should I train', NOW).relevant, false)
  assert.equal(parseArchiveQuestion('what did I loot last month', NOW).relevant, true)
  assert.equal(parseArchiveQuestion('how many kills in august 2026', NOW).relevant, true)
  assert.equal(parseArchiveQuestion('which zones did I enter', NOW).relevant, true)
})

test('topics are detected independently of windows', () => {
  const loot = parseArchiveQuestion('what did I loot last month', NOW)
  assert.deepEqual(loot.topics, ['loot'])
  assert.equal(loot.window?.key, 'last-month')
  const kills = parseArchiveQuestion('how many kills did I get in august 2026', NOW)
  assert.deepEqual(kills.topics, ['kills'])
  assert.equal(kills.window?.key, '2026-08')
  const zones = parseArchiveQuestion('which zones did I enter before september', NOW)
  assert.deepEqual(zones.topics, ['zones'])
})

test('windows: month name, YYYY-MM, day-level, last-N, this/last month', () => {
  const cases: [string, string, number, number][] = [
    ['kills in august 2026', '2026-08', new Date(2026, 7, 1).getTime(), new Date(2026, 8, 1).getTime() - 1],
    ['kills in 2026-09', '2026-09', new Date(2026, 8, 1).getTime(), new Date(2026, 9, 1).getTime() - 1],
    ['what happened september 10 2026', '2026-09-10', new Date(2026, 8, 10).getTime(), new Date(2026, 8, 11).getTime() - 1],
    ['loot this month', 'this-month', new Date(2026, 11, 1).getTime(), new Date(2027, 0, 1).getTime() - 1],
    ['loot last month', 'last-month', new Date(2026, 10, 1).getTime(), new Date(2026, 11, 1).getTime() - 1]
  ]
  for (const [question, key, from, to] of cases) {
    const parsed = parseArchiveQuestion(question, NOW)
    assert.equal(parsed.window?.key, key, question)
    assert.equal(parsed.window?.from, from, question)
    assert.equal(parsed.window?.to, to, question)
  }
  const last7 = parseArchiveQuestion('loot in the last 7 days', NOW)
  assert.equal(last7.window?.key, 'last-7-days')
  const lastWeek = parseArchiveQuestion('kills last week', NOW)
  assert.equal(lastWeek.window?.key, 'last-1-week')
})

test('an unreadable time bound means NO window, not a guessed one', () => {
  const parsed = parseArchiveQuestion('what did I loot', NOW)
  assert.equal(parsed.window, null)
  assert.equal(parsed.relevant, true)
})

test('aggregation counts kinds, stacks loot, and ranks zones and items', () => {
  const { store, cleanup } = seedStore()
  try {
    store.insertFacts('inst', 'char', 'live', [
      { lineNo: 1, fact: { kind: 'zone', ts: sep(1), name: 'Befallen' } },
      { lineNo: 2, fact: { kind: 'kill', ts: sep(2), name: 'skeleton', zone: 'Befallen' } },
      { lineNo: 3, fact: { kind: 'kill', ts: sep(3), name: 'bat', zone: 'Befallen' } },
      { lineNo: 4, fact: { kind: 'loot', ts: sep(4), name: 'Bone Chips', amount: 2, zone: 'Befallen' } },
      { lineNo: 5, fact: { kind: 'loot', ts: sep(5), name: 'Bone Chips', amount: 3, zone: 'Nether' } }
    ])
    const answer = answerTopic(store, scope, 'all', null)
    assert.equal(answer.counts.zone, 1)
    assert.equal(answer.counts.kill, 2)
    assert.equal(answer.counts.loot, 2)
    assert.equal(answer.lootStacks, 5)
    assert.equal(answer.topZones[0].name, 'Befallen')
    assert.equal(answer.topItems[0].name, 'Bone Chips')
    assert.equal(answer.topItems[0].amount, 5)
    assert.equal(answer.firstTs, sep(1))
    assert.equal(answer.lastTs, sep(5))
    assert.equal(answer.truncated, false)
  } finally {
    cleanup()
  }
})

test('window filters the aggregation', () => {
  const { store, cleanup } = seedStore()
  try {
    store.insertFacts('inst', 'char', 'live', [
      { lineNo: 1, fact: { kind: 'kill', ts: sep(2), name: 'in-window' } },
      { lineNo: 2, fact: { kind: 'kill', ts: sep(20), name: 'out-of-window' } }
    ])
    const window = { from: sep(1), to: sep(10), label: 'early september', key: '2026-09-early' }
    const answer = answerTopic(store, scope, 'kills', window)
    assert.equal(answer.counts.kill, 1)
    assert.equal(answer.firstTs, sep(2))
  } finally {
    cleanup()
  }
})

test('OVERLAP: the same fact from two sources counts once; a same-source repeat counts twice', () => {
  const { store, cleanup } = seedStore()
  try {
    const ts = sep(10)
    const shared: ArchiveFact = { kind: 'kill', ts, name: 'a cracked skeleton', zone: 'Befallen' }
    // Live log and a sealed archive copy both hold the same event:
    store.insertFacts('inst', 'char', 'live', [{ lineNo: 5, fact: shared }])
    store.insertFacts('inst', 'char', 'arc:eqlog_char_freeport_2026-09.txt', [{ lineNo: 5, fact: shared }])
    // A genuine same-second repeat inside ONE source is two events, not an overlap:
    store.insertFacts('inst', 'char', 'live', [{ lineNo: 9, fact: shared }])
    // The live source holds 2 rows for the key, the archive 1 — the RICHER source owns the
    // key, so both live rows count and the archive's copy is overlap.
    const answer = answerTopic(store, scope, 'kills', null)
    assert.equal(answer.counts.kill, 2)
  } finally {
    cleanup()
  }
})

test('answerQuestion returns one answer per topic, or a single all-answer', () => {
  const { store, cleanup } = seedStore()
  try {
    store.insertFacts('inst', 'char', 'live', [
      { lineNo: 1, fact: { kind: 'kill', ts: sep(1), name: 'x' } },
      { lineNo: 2, fact: { kind: 'loot', ts: sep(2), name: 'y', amount: 1 } }
    ])
    const multi = answerQuestion(store, { relevant: true, topics: ['kills', 'loot'], window: null }, scope)
    assert.deepEqual(multi.map((a) => a.topic), ['kills', 'loot'])
    const single = answerQuestion(store, { relevant: true, topics: [], window: null }, scope)
    assert.deepEqual(single.map((a) => a.topic), ['all'])
  } finally {
    cleanup()
  }
})

test('coverage states exact sources, gaps and the indexed range', () => {
  const { store, cleanup } = seedStore()
  try {
    store.insertFacts('inst', 'char', 'live', [{ lineNo: 1, fact: { kind: 'kill', ts: sep(1), name: 'x' } }])
    const run = {
      outcomes: [
        { scannedBytes: 100, missing: false },
        { scannedBytes: 0, missing: true }
      ],
      aborted: false,
      skipped: 2
    }
    const coverage = coverageOf(run, store, scope)
    assert.equal(coverage.sourceCount, 2)
    assert.equal(coverage.missingSources, 1)
    assert.equal(coverage.skipped, 2)
    assert.equal(coverage.firstTs, sep(1))
    assert.equal(coverage.aborted, false)
  } finally {
    cleanup()
  }
})

test('records: common plain shape, stable ids, caps, ISO dates, no paths or character names', () => {
  const { store, cleanup } = seedStore()
  try {
    store.insertFacts('inst', 'char', 'live', [
      { lineNo: 1, fact: { kind: 'kill', ts: sep(10, 23, 4), name: 'a cracked skeleton', zone: 'Befallen' } },
      { lineNo: 2, fact: { kind: 'loot', ts: sep(11), name: 'Bone Chips', amount: 2, zone: 'Befallen' } }
    ])
    const parsed = parseArchiveQuestion('what did I loot in september 2026', NOW)
    const answers = answerQuestion(store, parsed, scope)
    const coverage = coverageOf({ outcomes: [{ scannedBytes: 10, missing: false }], aborted: false, skipped: 0 }, store, scope)
    const records = archiveEvidenceRecords({
      parsed, answers, coverage, nowIso: new Date(NOW).toISOString()
    })
    assert.ok(records.length >= 2)
    for (const record of records) {
      assert.ok(['character', 'client', 'history', 'web', 'notes'].includes(record.kind))
      assert.equal(typeof record.title, 'string')
      assert.equal(typeof record.text, 'string')
      assert.equal(typeof record.attribution, 'string')
      assert.ok(record.attribution.length > 0)
      assert.equal(record.url, null)
      assert.ok(record.date === null || !Number.isNaN(Date.parse(record.date)))
      assert.ok(record.title.length <= 120)
      assert.ok(record.text.length <= 1200)
      assert.ok(record.id.startsWith('oracle-archive:'))
      // SAFE FIELDS ONLY: no filesystem path, no character identity in any record string.
      for (const value of [record.title, record.text, record.id]) {
        assert.equal(value.includes('/'), false, `path separator in ${value}`)
        assert.equal(value.includes('\\'), false, `path separator in ${value}`)
        assert.equal(value.toLowerCase().includes('char_freeport'), false)
      }
    }
    const history = records.find((r) => r.kind === 'history')
    assert.ok(history !== undefined)
    assert.equal(history!.id, 'oracle-archive:history:loot:2026-09')
    assert.ok(history!.text.includes('2'))
    const notes = records.find((r) => r.kind === 'notes')
    assert.ok(notes !== undefined)
    assert.equal(notes!.id, 'oracle-archive:notes:limits')
  } finally {
    cleanup()
  }
})

test('record ids are stable per (topic, window) — a re-ask replaces, never accumulates', () => {
  const { store, cleanup } = seedStore()
  try {
    const parsed = parseArchiveQuestion('what did I loot in september 2026', NOW)
    const answers = answerQuestion(store, parsed, scope)
    const coverage = coverageOf({ outcomes: [], aborted: false, skipped: 0 }, store, scope)
    const input = { parsed, answers, coverage, nowIso: new Date(NOW).toISOString() }
    const first = archiveEvidenceRecords(input).map((r) => r.id)
    const second = archiveEvidenceRecords(input).map((r) => r.id)
    assert.deepEqual(first, second)
    assert.equal(new Set(first).size, first.length)
  } finally {
    cleanup()
  }
})

test('no active character is a quiet notes record, not an error', () => {
  const record = noCharacterRecord(new Date(NOW).toISOString())
  assert.equal(record.kind, 'notes')
  assert.equal(record.id, 'oracle-archive:notes:no-character')
  assert.equal(record.url, null)
})
