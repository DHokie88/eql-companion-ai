import test from 'node:test'
import assert from 'node:assert/strict'
import { answerTurn, type AnswerDependencies } from '../src/main/oracle/answerPipeline.ts'
import { beginSwitch, switchGeneration } from '../src/main/switchController.ts'
import type { OracleChatMessage } from '../src/shared/oracleChat.ts'

const input = { question: 'What was my last fight?', scope: 'all' as const, history: [], signal: new AbortController().signal }
const field = { kind: 'character' as const, title: 'Last fight', text: 'Observed damage: 411', date: null, url: null, id: 'combat', attribution: 'Meter' }
const deps = (): AnswerDependencies => ({
  context: async () => ({ binding: 'one', epoch: String(switchGeneration()) }),
  readers: { character: async () => [field] },
  model: 'test', complete: async () => 'Observed damage: 411 [1]'
})

test('legacy answers cannot regenerate into a different session, even with an explicit undefined binding', async () => {
  let read = false
  await assert.rejects(answerTurn({ ...input, regenerateBinding: undefined }, {
    ...deps(), readers: { character: async () => { read = true; return [field] } }
  }), /changed|older/i)
  assert.equal(read, false)
})

test('switching model or research mode inside an awaited combo lookup invalidates the snapshot', async () => {
  const { stableContext } = await import('../src/main/oracle/answerPipeline.ts')
  for (const changed of ['model', 'mode'] as const) {
    const settings = { model: 'one', mode: 'off' }
    const result = stableContext(() => JSON.stringify(settings), async () => 'combo-binding')
    settings[changed] = 'different'
    await assert.rejects(result, /changed/i)
  }
})

test('a new profile without a trusted model never sends a question or evidence', async () => {
  let calls = 0
  const result = await answerTurn(input, { ...deps(), model: null, complete: async () => { calls++; return 'no' } })
  assert.equal(calls, 0)
  assert.equal(result.answer.mode, 'sources')
  assert.match(result.answer.notice ?? '', /configure/i)
})

test('refuses a switch away and back during retrieval before sending personal evidence', async () => {
  let called = false
  await assert.rejects(answerTurn(input, { ...deps(), readers: { character: async () => { beginSwitch(); beginSwitch(); return [field] } },
    complete: async () => { called = true; return 'wrong' } }), /changed/i)
  assert.equal(called, false)
})

test('a changed loadout or cancellation while the model runs cannot return a stale turn', async () => {
  let binding = 'first'
  await assert.rejects(answerTurn(input, { ...deps(), context: async () => ({ binding, epoch: '1' }),
    complete: async () => { binding = 'second'; return 'Observed damage: 411 [1]' } }), /changed/i)
  const abort = new AbortController()
  await assert.rejects(answerTurn({ ...input, signal: abort.signal }, { ...deps(), complete: async () => {
    abort.abort(); return 'Observed damage: 411 [1]'
  } }), /abort|cancel/i)
})

test('no evidence skips inference and provider failure returns observed facts rather than invented answers', async () => {
  let calls = 0
  const complete = async () => { calls++; throw new Error('Could not reach model.') }
  const empty = await answerTurn(input, { ...deps(), readers: {}, complete })
  assert.equal(empty.answer.mode, 'sources')
  assert.equal(calls, 0)
  const result = await answerTurn(input, { ...deps(), complete })
  assert.equal(result.answer.mode, 'sources')
  assert.match(result.answer.answer, /411/)
  assert.equal(result.binding, 'one')
})

test('personal context is isolated for model and retrieval and mismatched regeneration is refused', async () => {
  const old: OracleChatMessage = { id: 'old', role: 'user', text: 'private alt', citations: [], binding: 'other', createdAt: 1 }
  const history = [old, { ...old, text: 'Pillar of Fire', binding: 'one' }]
  const seen: string[] = []
  const result = await answerTurn({ ...input, question: 'And what about it?', history }, {
    ...deps(), readers: { saved: async ({ question }) => { seen.push(question); return question.includes('Pillar') ? [{ ...field, kind: 'spells' }] : [] } },
    complete: async messages => { seen.push(JSON.stringify(messages)); return 'Observed damage: 411 [1]' }
  })
  assert.equal(result.answer.mode, 'ai')
  assert.ok(seen.some(s => s.includes('Pillar')))
  assert.doesNotMatch(seen.join(' '), /private alt/)
  await assert.rejects(answerTurn({ ...input, regenerateBinding: 'other' }, deps()), /changed/i)
})


test('personal best uses the player evidence rather than unrelated public sources or model text', async () => {
  let called = false
  const personal = { ...field, id: 'combat:personal-best:e1', title: 'Personal fight DPS', text: 'Highest personal fight DPS: 123 DPS. This is not per-mob damage.' }
  const result = await answerTurn({ ...input, question: 'what is my highest dps on any mob?' }, {
    ...deps(), readers: { character: async () => [personal], saved: async () => [{ ...field, kind: 'discord', id: 'other' }] },
    complete: async () => { called = true; return 'unrelated [2]' }
  })
  assert.equal(called, false)
  assert.equal(result.answer.mode, 'local')
  assert.match(result.answer.answer, /123 DPS/)
  assert.match(result.answer.answer, /not per-mob/)
  assert.deepEqual(result.answer.citations.map(c => c.id), ['combat:personal-best:e1'])
})

test('an unspecified next step asks for a subject instead of answering from unrelated evidence', async () => {
  let called = false
  const result = await answerTurn({ ...input, question: 'what is my next step?' }, { ...deps(), complete: async () => { called = true; return 'guess [1]' } })
  assert.equal(called, false)
  assert.equal(result.answer.mode, 'local')
  assert.match(result.answer.answer, /quest|epic/i)
})

test('personal best does not claim a value when personal evidence is unavailable', async () => {
  const result = await answerTurn({ ...input, question: 'what is my highest dps on any mob?' }, { ...deps(), readers: { saved: async () => [field] } })
  assert.equal(result.answer.mode, 'local')
  assert.match(result.answer.answer, /could not read enough/i)
})
