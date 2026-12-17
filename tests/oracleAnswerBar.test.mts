// The per-answer action bar's pure edits (owner, 2026-12-17 - "after each answer you have this -
// I want a similar bar with similar options"): regenerate re-answers one answer in place, branch
// forks a new thread at one answer. Both are pure functions over the thread's messages, so the
// rules are pinned here without Electron - the IPC handlers only wire them to the store.
import test from 'node:test'
import assert from 'node:assert/strict'
import { branchSlice, branchTitle, oracleTurnPointRequest, regenerationTarget, threadTranscript, type OracleChatMessage } from '../src/shared/oracleChat.ts'

const msg = (role: 'user' | 'assistant', text: string): OracleChatMessage => ({ id: `${role}-${text}`, role, text, citations: [], createdAt: 0 })
const thread = (): OracleChatMessage[] => [msg('user', 'q1'), msg('assistant', 'a1'), msg('user', 'q2'), msg('assistant', 'a2')]

// --- regenerationTarget -----------------------------------------------------------------------
test('regenerationTarget: the question, the history before it, and the replaced prefix', () => {
  const target = regenerationTarget(thread(), 3)
  assert.ok(target)
  assert.equal(target.question, 'q2')
  assert.deepEqual(target.history.map(m => m.text), ['q1', 'a1'])
  assert.deepEqual(target.prefix.map(m => m.text), ['q1', 'a1', 'q2'])
  const first = regenerationTarget(thread(), 1)
  assert.ok(first)
  assert.equal(first.question, 'q1')
  assert.deepEqual(first.history, [])
  assert.deepEqual(first.prefix.map(m => m.text), ['q1'])
})
test('regenerationTarget: null for user turns, orphan answers, and out-of-range indexes', () => {
  assert.equal(regenerationTarget(thread(), 0), null)
  assert.equal(regenerationTarget(thread(), -1), null)
  assert.equal(regenerationTarget(thread(), 4), null)
  assert.equal(regenerationTarget([msg('assistant', 'a1'), msg('assistant', 'a2')], 1), null)
})

// --- branchSlice ------------------------------------------------------------------------------
test('branchSlice: the thread up to and including the answer; null for any other point', () => {
  const atFirst = branchSlice(thread(), 1)
  const atLast = branchSlice(thread(), 3)
  assert.ok(atFirst)
  assert.ok(atLast)
  assert.deepEqual(atFirst.map(m => m.text), ['q1', 'a1'])
  assert.deepEqual(atLast.map(m => m.text), ['q1', 'a1', 'q2', 'a2'])
  assert.equal(branchSlice(thread(), 2), null)
  assert.equal(branchSlice(thread(), 4), null)
  assert.equal(branchSlice(thread(), -1), null)
  assert.equal(branchSlice([msg('user', 'q1')], 0), null)
})

// --- threadTranscript (the action bar's copy-full-thread) ----------------------------------------
test('threadTranscript: a You/Oracle transcript with a blank line between turns', () => {
  assert.equal(threadTranscript(thread()), 'You: q1\n\nOracle: a1\n\nYou: q2\n\nOracle: a2')
  assert.equal(threadTranscript([]), '')
  assert.equal(threadTranscript([msg('user', 'q1')]), 'You: q1')
})

// --- branchTitle (a fork is never mistaken for its parent) ---------------------------------------
test('branchTitle: marks the fork and never stacks the marker', () => {
  assert.equal(branchTitle('Identifying the Hardest Epic'), 'Identifying the Hardest Epic (branch)')
  assert.equal(branchTitle('Identifying the Hardest Epic (branch)'), 'Identifying the Hardest Epic (branch)')
  assert.equal(branchTitle('  Spaced title  '), 'Spaced title (branch)')
})

// --- oracleTurnPointRequest --------------------------------------------------------------------
test('oracleTurnPointRequest: a thread id and a non-negative integer index, nothing else', () => {
  assert.deepEqual(oracleTurnPointRequest({ id: 'abc-123', upTo: 3 }), { id: 'abc-123', upTo: 3 })
  assert.throws(() => oracleTurnPointRequest({ id: 'abc', upTo: 1.5 }))
  assert.throws(() => oracleTurnPointRequest({ id: 'abc', upTo: -1 }))
  assert.throws(() => oracleTurnPointRequest({ id: 'abc', upTo: '1' }))
  assert.throws(() => oracleTurnPointRequest({ id: '../escape', upTo: 1 }))
  assert.throws(() => oracleTurnPointRequest(null))
  assert.throws(() => oracleTurnPointRequest({ upTo: 1 }))
})
