import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { produceCombatLastFightEvidence } from '../src/main/oracle/personal/combatLastFight'
import { produceCombatComparisonEvidence } from '../src/main/oracle/personal/combatComparison'
import { produceResistProcsEvidence } from '../src/main/oracle/personal/resistProcs'
import { producePetEvidence } from '../src/main/oracle/personal/pet'
import type { CombatSnapshot, SegmentView, HealingView, HealSourceView } from '../src/shared/combat'
import type { ProcLaneView } from '../src/shared/procAnalytics'
import type { CharacterRef } from '../src/shared/types'

const character: CharacterRef = { name: 'Primitive', server: 'EverQuest', logPath: 'test.log' }
const procView = (name: string, count: number): ProcLaneView => ({ name, count, origin: 'slay', rate: { count, swings: 20 }, directDamage: 0, directHeal: 0, pctOfOut: 0, dpsContribution: 0, linked: [] })
const healingView = (healers: HealSourceView[]): HealingView => ({ healers, total: 0, hps: 0, restoredTotal: 0, absorbedTotal: 0, overheal: 0, enemyHealers: [], enemyTotal: 0, mitigation: { runeTotal: 0, runeCount: 0, runeMax: 0, absorbedSwings: 0, absorbedDamageShields: 0 } })
const healRow = (kind: HealSourceView['kind'], name: string, total: number): HealSourceView => ({ id: kind, name, kind, total, absorbedTotal: 0, hps: 0, pct: 0, count: 1, unstatedCount: 0, crits: 0, critPct: 0, max: total, overheal: 0, overhealPct: 0, fullOverheal: 0, spells: [] })

function snapshot(rows: SegmentView['entities'], healers: HealSourceView[] = []): CombatSnapshot {
  const incomingHealTotal = healers.filter(h => h.kind === 'you' || h.kind === 'pet').reduce((n, h) => n + h.total, 0)
  const selected: SegmentView = {
    id: 'real-fight', kind: 'fight', name: 'Test fight', active: false, durationSec: 60, activeSec: 30,
    outTotal: 300, outDps: 5, activeDps: 10, entities: rows,
    inTotal: 0, inDps: 0, incoming: [], defense: { swings: 0, hits: 0, avoided: { miss: 0, dodge: 0, parry: 0, riposte: 0, block: 0, absorb: 0 }, avoidedTotal: 0, avoidedPct: 0, defended: 0, defendedPct: 0, rates: { miss: 0, dodge: 0, parry: 0, riposte: 0, block: 0, absorb: 0 }, riposte: { events: 0, swings: 0, hits: 0, damage: 0, pctOfSwingDamage: 0, taken: 0 } },
    enemyHealTotal: 0, incomingHealTotal, incomingHealers: [],
    healing: healingView(healers),
    procs: { combatAtEngage: [], slowExpected: false, coats: [], strikes: [], strikeCount: 0, slowLands: 0, poisonDamage: [], poisonDamageTotal: 0, dispels: [], dispelCount: 0, stanceSwitches: 0, invocationSwitches: 0, lanes: [procView('Test proc', 8)], overall: { count: 8, swings: 20 }, procSkills: [], states: [] },
  }
  return { selectedId: selected.id, selected, segments: [], inCombat: false, recent: [], stance: {}, poison: { coat: { utility: undefined, combat: [] }, slow: { pulls: 0, landed: 0, noLand: 0, window: 0 } }, zoneSessions: [], hydrating: false, roster: { seen: false, members: [], lastSignalTs: 0 } }
}
const source = (rows: SegmentView['entities'], hydrating = false, healers: HealSourceView[] = []) => ({ serveCombat: async () => ({ ...snapshot(rows, healers), hydrating }), getActiveCharacter: () => character })
// `hits` stays melee-heavy (10) so any re-derivation from all hits would diverge from
// the engine's spell-only `resistPct`; the producer must pass the engine rate through.
const row = (kind: 'you' | 'pet', resists: number, resistPct = 0) => ({
  id: kind, name: kind, kind, total: 0, dps: 0, pct: 0, hits: 10, crits: 0, critPct: 0,
  ambiguousHits: 0, ambiguousTotal: 0, misses: 90, hitPct: 10, resists, resistPct, skills: [],
  missBreakdown: { miss: 0, dodge: 0, parry: 0, riposte: 0, block: 0, absorb: 0 },
  categories: ['melee', 'slay', 'spell', 'dot', 'ds'].map(category => ({
    category, total: 0, pct: 0, hits: 10, crits: 0, critPct: 0, max: 0, resists: 0, resistPct: 0, skills: [],
  })),
}) as SegmentView['entities'][number]

describe('shared evidence denominators', () => {
  it('reports the engine spell-only resist rate, never a rate re-derived from all hits', async () => {
    // you: 25 resists, engine resistPct 96 (25/26 spell+DoT attempts). Re-deriving from
    // all hits (10 melee + 25 resists) would give 71%, so 96% proves pass-through.
    const { records } = await produceResistProcsEvidence(source([row('you', 25, 96), row('pet', 75, 97)]))
    assert.equal(records.find(r => r.title === 'you Resist Rate')?.text, '25 resisted of detrimental spell/DoT attempts (96%)')
    assert.equal(records.find(r => r.title === 'pet Resist Rate')?.text, '75 resisted of detrimental spell/DoT attempts (97%)')
    assert(!records.some(r => /healer|incoming|enemy/.test(r.title)))
  })
  it('includes real proc lanes without inventing rates or adding proc damage', async () => {
    const { records } = await produceResistProcsEvidence(source([row('you', 0)]))
    assert(records.some(r => r.title === 'Test proc' && /8 recorded landings/.test(r.text) && /no engine rate/.test(r.text) && /damage attribution unavailable/.test(r.text)))
  })
  it('declines an unobserved denominator', async () => {
    const rows = [row('you', 8)]; rows[0].skills = [{ name: 'Silent stun', total: 0, pct: 0, hits: 0, crits: 0, max: 0, resists: 8 }]
    const { records } = await produceResistProcsEvidence(source(rows))
    assert(records.some(r => r.title === 'Silent stun' && /8 resisted; no landing recorded, rate unknown/.test(r.text)))
  })
  it('names absent incoming resist evidence rather than implying a zero', async () => {
    const { records, gaps } = await produceResistProcsEvidence(source([row('you', 0)]))
    assert(gaps.includes('Incoming resist evidence is unavailable in this contract.'))
    assert(!records.some(r => r.title === 'Incoming Resist Rate'))
  })
  it('does not treat hydrating current state as historical evidence', async () => {
    const { records, gaps } = await produceResistProcsEvidence(source([row('you', 0)], true))
    assert.equal(records.length, 0)
    assert(gaps.includes('Combat fold is still hydrating; no settled evidence.'))
  })
})

describe('combat evidence uses shared identities', () => {
  const rows = [row('you', 0), row('pet', 0)]
  rows[0].total = 180; rows[0].dps = 18
  rows[1].total = 120; rows[1].dps = 12
  it('distinguishes own damage, pet contribution and group damage', async () => {
    const { records } = await produceCombatLastFightEvidence(source(rows))
    assert.equal(records.find(r => r.title === 'Personal Damage')?.text, 'Personal Damage: 180 total; 18 DPS over 60s (30s active).')
    assert(records.some(r => r.title === 'Pet Damage' && /pet: 120 total; 12 DPS/.test(r.text)))
    assert(records.some(r => r.title === 'Group Damage' && /No confirmed group contributors in this snapshot/.test(r.text)))
    assert(!records.some(r => r.id === 'combat:last-fight-time'))
  })
  it('gives healing received and healing sources separately', async () => {
    const { records } = await produceCombatLastFightEvidence(source(rows, false, [healRow('you', 'Primitive', 75), healRow('pet', 'Pet', 25)]))
    assert.equal(records.find(r => r.title === 'Healing Received')?.text, 'Healing Received: 100 total.')
    assert(records.some(r => r.title === 'Healing Sources' && /self 75; pet 25/.test(r.text)))
  })
  it('uses the actual selected segment, never a fabricated start time', async () => {
    const sel = { ...snapshot(rows).selected!, id: 'chosen', name: 'Chosen Pull', active: false }
    const snap = { ...snapshot(rows), selectedId: 'chosen', selected: sel }
    const { records } = await produceCombatLastFightEvidence({ serveCombat: async () => snap, getActiveCharacter: () => character })
    assert(records.some(r => r.title === 'Last Fight (ENDED)' && r.text.includes('Chosen Pull') && r.text.includes('60')))
    assert(!records.some(r => r.id === 'combat:last-fight-time'))
  })
  it('searches only real fight summaries without inventing zone or live state', async () => {
    let calls = 0
    const summary = { id: 'fight-a', kind: 'fight' as const, name: 'Test fight', durationSec: 60, total: 300, dps: 5, activeSec: 30, activeDps: 10, startTs: 1700000000000, active: false, zone: 'Test zone', enemyHealTotal: 0 }
    const queries: [string, number | undefined][] = []
    const { records } = await produceCombatComparisonEvidence({
      serveCombat: async () => { calls++; throw new Error('unneeded browse') },
      serveSearchFights: (query, limit) => {
        queries.push([query, limit])
        const hits = summary.name.includes(query) ? [{ summary, score: 1 }] : []
        return Promise.resolve({ hits, corpus: 9 })
      },
      getActiveCharacter: () => character,
    }, { maxRecords: 3 }, 'Compare Test fight')
    assert.deepEqual(queries, [['Test', 3]])
    assert.equal(calls, 0)
    assert(records.some(r => r.title === 'Fight Search' && /9 fights searched, 1 returned/.test(r.text)))
    assert(records.some(r => r.title === 'Test fight' && /zone Test zone/.test(r.text)))
    assert(!records.some(r => r.title === 'Fight Comparison'))
  })
  it('does not infer pet ownership or charm from unrelated debuffs', async () => {
    const { records } = await producePetEvidence({ serveCombat: async () => snapshot(rows), getActiveCharacter: () => character })
    assert(records.some(r => r.title === 'Pet Attribution' && /pet: 120 total/.test(r.text)))
    assert(!records.some(r => r.title === 'Possible Charmed Mob'))
  })
})
