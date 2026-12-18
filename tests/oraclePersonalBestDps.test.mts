import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classifyQuestion } from '../src/main/oracle/personal/router'
import { personalEvidence } from '../src/main/oracle/personal/index'
import { produceCombatBestEvidence } from '../src/main/oracle/personal/combatBest'
import type { CombatSnapshot } from '../src/shared/combat'

const character = { name: 'Zarzac', server: 'freeport', logPath: '/log' }
const summary = (id: string, dps: number) => ({ id, kind: 'fight', name: id, durationSec: 10, dps, active: false, startTs: 1000 })
function source(rows: ReturnType<typeof summary>[], damage: Record<string, number>) {
  const requests: string[] = []
  return { requests, getActiveCharacter: () => character, serveCombat: async (opts?: { selectedId?: string }) => {
    if (!opts?.selectedId) return { segments: rows, hydrating: false } as unknown as CombatSnapshot
    requests.push(opts.selectedId)
    return { hydrating: false, selected: { id: opts.selectedId, name: opts.selectedId, kind: 'fight', active: false, durationSec: 10,
      entities: [{ kind: 'you', total: damage[opts.selectedId] * 10, dps: damage[opts.selectedId] }, { kind: 'pet', total: 100000, dps: 10000 }] } } as unknown as CombatSnapshot
  } }
}

test('exact question routes to personal best and a named opponent does not', () => {
  assert.equal(classifyQuestion('what is my highest dps on any mob?').intent, 'combat-best-dps')
  assert.notEqual(classifyQuestion('what is my highest dps on Lord Nagafen?').intent, 'combat-best-dps')
})

test('ranks own damage, not total or pet, and prunes safely by encounter bound', async () => {
  const s = source([summary('group fight', 500), summary('personal fight', 200), summary('cannot beat', 20)], { 'group fight': 30, 'personal fight': 100, 'cannot beat': 20 })
  const out = await produceCombatBestEvidence(s)
  assert.match(out.records[0].text, /100 DPS, 1,000 personal damage over 10 seconds in personal fight/)
  assert.match(out.records[0].text, /not per-mob damage/)
  assert.deepEqual(s.requests, ['group fight', 'personal fight'])
  assert.deepEqual(out.gaps, [])
})

test('discloses bounded results instead of claiming a maximum', async () => {
  const rows = Array.from({ length: 61 }, (_, i) => summary(`fight${i}`, 100))
  const s = source(rows, Object.fromEntries(rows.map(r => [r.id, 1])))
  const out = await produceCombatBestEvidence(s)
  assert.equal(s.requests.length, 60)
  assert.match(out.records[0].text, /scan was incomplete/)
  assert.match(out.gaps[0], /not a proven/)
})

test('refuses data during hydration or after character switch', async () => {
  const bad = source([], {})
  bad.serveCombat = async () => ({ hydrating: true }) as CombatSnapshot
  assert.match((await produceCombatBestEvidence(bad)).gaps[0], /hydrating/)
  const changed = source([summary('x', 100)], { x: 1 })
  const original = changed.serveCombat
  let calls = 0
  changed.getActiveCharacter = () => ++calls > 2 ? { ...character, name: 'Other' } : character
  changed.serveCombat = original
  await assert.rejects(produceCombatBestEvidence(changed), /character changed/)
})

test('personal wording selects ownership and vague next steps ask for context', async () => {
  assert.equal(classifyQuestion('Do I own a Fungi Tunic?').intent, 'gear')
  assert.equal(classifyQuestion('What items do I own?').intent, 'gear')
  assert.equal(classifyQuestion('What is my next step?').intent, 'clarification')
  assert.equal(classifyQuestion('What is the meaning of my life?').intent, 'general')
  const notes = await personalEvidence('What is my next step?', new AbortController().signal)
  assert.match(notes[0].text, /Which next step/)
})
