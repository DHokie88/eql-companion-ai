import test from 'node:test'
import assert from 'node:assert/strict'
import {
  followupCandidates, oracleChatRequest, oracleChatScope, oracleConversationId, oracleConversationTitle,
  orderedEvictions, ORACLE_MAX_CONVERSATIONS, sanitizeTitle,
  type OracleChatMessage
} from '../src/shared/oracleChat.ts'
import { oracleChatMessages, oracleMessages } from '../src/main/oracle/prompt.ts'
import { cleanGeneratedTitle } from '../src/main/oracle/titleNaming.ts'
import type { OracleCitation } from '../src/shared/oracle.ts'

// --- fixtures ---------------------------------------------------------------------------
const cite = (n: number): OracleCitation => ({
  id: `c${n}`, kind: 'spells', title: `Source ${n}`, text: 'Excerpt text', url: null, date: '2026-01-01', attribution: 'EQL Wiki', number: n
})
const msg = (role: 'user' | 'assistant', text: string): OracleChatMessage => ({ id: `${role}-${text}`, role, text, citations: [], createdAt: 0 })

// --- sanitizeTitle (borrowed from Hermes' sanitize_title) --------------------------------
test('sanitizeTitle collapses whitespace, trims, and keeps whitespace controls as spaces', () => {
  assert.equal(sanitizeTitle('  hello   world  '), 'hello world')
  assert.equal(sanitizeTitle('a\tb\nc'), 'a b c')
  assert.equal(sanitizeTitle('   '), '')
  assert.equal(sanitizeTitle(''), '')
})
test('sanitizeTitle drops control and zero-width / bidi code points', () => {
  assert.equal(sanitizeTitle('a\u0000b\u0001c'), 'abc')
  assert.equal(sanitizeTitle('a\u200bb\u202ec\u2060d'), 'abcd')
  assert.equal(sanitizeTitle('x\u007fy'), 'xy')
})
test('sanitizeTitle caps the length at the title limit', () => {
  assert.equal(sanitizeTitle('a'.repeat(200)).length, 80)
})

// --- oracleChatScope --------------------------------------------------------------------
test('oracleChatScope defaults to all and validates the kind', () => {
  assert.equal(oracleChatScope(undefined), 'all')
  assert.equal(oracleChatScope('spells'), 'spells')
  assert.throws(() => oracleChatScope('bogus'), /Unknown reference source/)
})

// --- oracleChatRequest ------------------------------------------------------------------
test('oracleChatRequest accepts a valid turn and trims / defaults', () => {
  assert.deepEqual(oracleChatRequest({ text: '  what does X do?  ' }), { conversationId: null, text: 'what does X do?', scope: 'all' })
  assert.deepEqual(oracleChatRequest({ conversationId: 'abc-123', text: 'hi', scope: 'spells' }), { conversationId: 'abc-123', text: 'hi', scope: 'spells' })
})
test('oracleChatRequest rejects empty, oversized, malformed, or wrong-scope input', () => {
  assert.throws(() => oracleChatRequest({ text: '   ' }), /up to 4000/)
  assert.throws(() => oracleChatRequest({ text: 'a'.repeat(4001) }), /up to 4000/)
  assert.throws(() => oracleChatRequest(null), /Enter a message/)
  assert.throws(() => oracleChatRequest({ conversationId: 'bad id', text: 'hi' }), /Invalid conversation/)
  assert.throws(() => oracleChatRequest({ text: 'hi', scope: 'nonsense' }), /Unknown reference source/)
})

// --- conversation id / title validation -------------------------------------------------
test('oracleConversationId validates the id shape', () => {
  assert.equal(oracleConversationId('abc-123'), 'abc-123')
  assert.throws(() => oracleConversationId(''), /Invalid conversation/)
  assert.throws(() => oracleConversationId('has space'), /Invalid conversation/)
  assert.throws(() => oracleConversationId('a'.repeat(81)), /Invalid conversation/)
  assert.throws(() => oracleConversationId(42 as unknown), /Invalid conversation/)
})
test('oracleConversationTitle trims, and rejects empty or oversized', () => {
  assert.equal(oracleConversationTitle('  My Thread  '), 'My Thread')
  assert.throws(() => oracleConversationTitle('   '), /limited to 80/)
  assert.throws(() => oracleConversationTitle('a'.repeat(81)), /limited to 80/)
  assert.throws(() => oracleConversationTitle(42 as unknown), /limited to 80/)
})

// --- multi-turn prompt ------------------------------------------------------------------
test('oracleChatMessages: system, then history as context, then the question with its citations', () => {
  const history = [msg('user', 'first question'), msg('assistant', 'first answer')]
  const messages = oracleChatMessages(history, 'follow up', [cite(1), cite(2)])
  assert.equal(messages[0].role, 'system')
  assert.match(messages[0].content, /EQ Oracle/)
  assert.deepEqual(messages.slice(1, 3), [
    { role: 'user', content: 'first question' },
    { role: 'assistant', content: 'first answer' }
  ])
  const last = messages[messages.length - 1]
  assert.equal(last.role, 'user')
  assert.match(last.content, /Question: follow up/)
  assert.match(last.content, /Reference excerpts/)
  assert.match(last.content, /"number":1/)
  assert.match(last.content, /"number":2/)
})
test('oracleChatMessages caps the history it carries so a long thread cannot overflow context', () => {
  const history = Array.from({ length: 30 }, (_, i) => msg('user', `q${i}`))
  const messages = oracleChatMessages(history, 'now', [cite(1)])
  assert.equal(messages.length, 1 + 12 + 1)
  assert.equal(messages[1].content, 'q18')
})
test('oracleChatMessages with no history is just system + question', () => {
  const messages = oracleChatMessages([], 'solo', [cite(1)])
  assert.equal(messages.length, 2)
  assert.equal(messages[0].role, 'system')
  assert.equal(messages[1].role, 'user')
})

// --- one-shot regression: the chat refactor must not have changed oracleMessages ---------
test('oracleMessages (one-shot) is unchanged: system + question with citations', () => {
  const messages = oracleMessages('what is X', [cite(1)])
  assert.equal(messages.length, 2)
  assert.equal(messages[0].role, 'system')
  assert.equal(messages[1].role, 'user')
  assert.match(messages[1].content, /Question: what is X/)
  assert.match(messages[1].content, /"number":1/)
})

// --- follow-up retrieval resolution (critic, 2026-12-17) --------------------------------------
test('followupCandidates rides the thread\'s recent user questions, newest first', () => {
  const history = [msg('user', 'What does Pillar of Fire do?'), msg('assistant', 'It deals fire damage.'), msg('user', 'And what about it?'), msg('assistant', 'b')]
  assert.deepEqual(followupCandidates('And what about that?', history), [
    'And what about it? And what about that?',
    'What does Pillar of Fire do? And what about that?'
  ])
})
test('followupCandidates ignores assistant-only history and is empty without user turns', () => {
  assert.deepEqual(followupCandidates('why?', [msg('assistant', 'answer only')]), [])
  assert.deepEqual(followupCandidates('what about it?', []), [])
})
test('followupCandidates is bounded', () => {
  const history = Array.from({ length: 10 }, (_, i) => msg('user', `q${i}`))
  assert.equal(followupCandidates('now', history).length, 3)
  assert.equal(followupCandidates('now', history)[0], 'q9 now')
})

// --- retention with a declared order (critic, 2026-12-17) ---------------------------------------
const thread = (id: string, archived: boolean, updatedAt: number): { id: string; archived: boolean; updatedAt: number } => ({ id, archived, updatedAt })
test('orderedEvictions removes nothing at or under the cap', () => {
  assert.deepEqual(orderedEvictions([thread('a', false, 1), thread('b', true, 2)], 2), [])
  assert.deepEqual(orderedEvictions([thread('a', false, 1)], 5), [])
})
test('orderedEvictions evicts archived first (oldest among them), then open threads oldest-first', () => {
  const threads = [
    thread('open-new', false, 300), thread('arch-old', true, 1),
    thread('open-old', false, 100), thread('arch-new', true, 200)
  ]
  assert.deepEqual(orderedEvictions(threads, 3), ['arch-old'])
  assert.deepEqual(orderedEvictions(threads, 2), ['arch-old', 'arch-new'])
  assert.deepEqual(orderedEvictions(threads, 1), ['arch-old', 'arch-new', 'open-old'])
  assert.equal(ORACLE_MAX_CONVERSATIONS, 200)
})

// --- AI thread naming (phase 3): the pure title-cleaning half of the naming call --------------
test('cleanGeneratedTitle takes the first line, strips quotes, and applies title hygiene', () => {
  assert.equal(cleanGeneratedTitle('Pillar of Fire spell info'), 'Pillar of Fire spell info')
  assert.equal(cleanGeneratedTitle('"Pillar of Fire"\nwith extra lines'), 'Pillar of Fire')
  assert.equal(cleanGeneratedTitle('  A   B  '), 'A B')
  assert.equal(cleanGeneratedTitle("  'Quoted Title'  "), 'Quoted Title')
  assert.equal(cleanGeneratedTitle('   \n   '), '')
})
