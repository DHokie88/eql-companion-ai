// oracleArchiveFacts.test.mts — the whitelisted fact extractor (Ask-data F).
//
// POSITIVE lines are verbatim from committed sanitized fixtures (befallen-run.log,
// w58-ranged-critical.log) — existing scrubbed fixture lines only, never a live log.
// NEGATIVE lines are synthetic on purpose: they prove the whitelist drops everything that
// is not one of the engine-verified shapes (the engine grammar in
// engine/crates/eqlog/src/parse/world.rs is the authority this module mirrors).

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createFactExtractor, extractFacts } from '../src/main/oracle/archive/facts'

// Verbatim: tests/fixtures/befallen-run.log
const ENTERED = '[Thu Sep 10 23:02:11 2026] You have entered Befallen.'
const ENTERED_REFINED = '[Thu Sep 10 23:03:26 2026] You have entered Befallen 4 (Refined).'
const SLAIN = '[Thu Sep 10 23:03:32 2026] You have slain a cracked skeleton!'
const LOOTED_BONE = "[Thu Sep 10 23:04:53 2026] --You have looted 2 Bone Chips from a sturdy skeleton's corpse.--"
const LOOTED_CHEST = '[Thu Sep 10 23:24:38 2026] --You have looted 4 Bone Chips from Reward Chest.--'
const LOOTED_WAND = '[Thu Sep 10 23:24:53 2026] --You have looted a Golem Metal Wand +4 from Reward Chest.--'
const SKILL_UP = '[Tue Jul 28 14:09:55 2026] You have become better at Meditate! (56)'
const COMBINE = '[Thu Sep 10 23:24:55 2026] You looted a Gossamer Robe +4 from Reward Chest to create a Gossamer Robe +5'
// Verbatim: tests/fixtures/w58-ranged-critical.log
const LOOTED_SAPPHIRE = "[Fri Aug 07 16:09:42 2026] --You have looted a Sapphire from a gloomstalker mermaid's corpse.--"
const SOLD = "[Fri Aug 07 16:09:57 2026] You looted an Opal Bracelet from a gloomstalker mermaid's corpse and sold it for 60 platinum, 7 gold, 1 silver and 4 copper."
// Synthetic negatives (never fixtures; they must produce NOTHING):
const PSEUDO_ZONE = '[Thu Sep 10 23:05:00 2026] You have entered an area where levitation is not allowed.'
const CHAT = "[Thu Sep 10 23:05:01 2026] Someone tells you, 'hello there.'"
const BAD_STAMP = '[not a stamp] You have slain a cracked skeleton!'
const CURRENCY = "[Thu Sep 10 23:05:02 2026] You looted a Thing from a gorgon's corpse and stored it in your currency."

const SEP_10 = (h: number, m: number, s: number): number => new Date(2026, 8, 10, h, m, s).getTime()
const AUG_07 = (h: number, m: number, s: number): number => new Date(2026, 7, 7, h, m, s).getTime()

const FACT_KEYS = new Set(['kind', 'ts', 'name', 'zone', 'amount'])

test('entered mints a zone fact and carries the zone', () => {
  const ex = createFactExtractor()
  const fact = ex.push(ENTERED)
  assert.notEqual(fact, null)
  assert.equal(fact!.kind, 'zone')
  assert.equal(fact!.ts, SEP_10(23, 2, 11))
  assert.equal(fact!.name, 'Befallen')
  assert.equal(ex.currentZone(), 'Befallen')
})

test('refined zone names are kept verbatim', () => {
  const ex = createFactExtractor()
  const fact = ex.push(ENTERED_REFINED)
  assert.equal(fact!.name, 'Befallen 4 (Refined)')
})

test('slain mints a kill attributed to the current zone', () => {
  const ex = createFactExtractor()
  ex.push(ENTERED)
  const fact = ex.push(SLAIN)
  assert.equal(fact!.kind, 'kill')
  assert.equal(fact!.ts, SEP_10(23, 3, 32))
  assert.equal(fact!.name, 'a cracked skeleton')
  assert.equal(fact!.zone, 'Befallen')
})

test('a kill before any zone line has no zone field', () => {
  const ex = createFactExtractor()
  const fact = ex.push(SLAIN)
  assert.equal(fact!.kind, 'kill')
  assert.equal('zone' in fact!, false)
})

test('dashed loot with a count files the amount', () => {
  const ex = createFactExtractor()
  ex.push(ENTERED)
  const fact = ex.push(LOOTED_BONE)
  assert.equal(fact!.kind, 'loot')
  assert.equal(fact!.ts, SEP_10(23, 4, 53))
  assert.equal(fact!.name, 'Bone Chips')
  assert.equal(fact!.amount, 2)
  assert.equal(fact!.zone, 'Befallen')
})

test('the Reward Chest source clause is part of the engine grammar', () => {
  const ex = createFactExtractor()
  const chest = ex.push(LOOTED_CHEST)
  assert.equal(chest!.kind, 'loot')
  assert.equal(chest!.name, 'Bone Chips')
  assert.equal(chest!.amount, 4)
  const wand = ex.push(LOOTED_WAND)
  assert.equal(wand!.name, 'Golem Metal Wand +4')
  assert.equal(wand!.amount, 1)
})

test('article loot without a count is ONE, verbatim from the fixture', () => {
  const ex = createFactExtractor()
  const fact = ex.push(LOOTED_SAPPHIRE)
  assert.equal(fact!.kind, 'loot')
  assert.equal(fact!.ts, AUG_07(16, 9, 42))
  assert.equal(fact!.name, 'Sapphire')
  assert.equal(fact!.amount, 1)
})

test('disposition shapes (sold, combine, currency) are NOT loot facts', () => {
  const ex = createFactExtractor()
  assert.equal(ex.push(SOLD), null)
  assert.equal(ex.push(COMBINE), null)
  assert.equal(ex.push(CURRENCY), null)
})

test('pseudo-zones are refused and never clobber the carried zone', () => {
  const ex = createFactExtractor()
  ex.push(ENTERED)
  assert.equal(ex.push(PSEUDO_ZONE), null)
  assert.equal(ex.currentZone(), 'Befallen')
  const fresh = createFactExtractor()
  assert.equal(fresh.push(PSEUDO_ZONE), null)
  assert.equal(fresh.currentZone(), undefined)
})

test('non-fact lines mint nothing: skill-ups, chat, bad stamps', () => {
  const ex = createFactExtractor()
  assert.equal(ex.push(SKILL_UP), null)
  assert.equal(ex.push(CHAT), null)
  assert.equal(ex.push(BAD_STAMP), null)
})

test('facts carry typed fields ONLY — the raw line can never leave the extractor', () => {
  const lines = [ENTERED, ENTERED_REFINED, SLAIN, LOOTED_BONE, LOOTED_CHEST, LOOTED_WAND,
    LOOTED_SAPPHIRE, SOLD, COMBINE, CURRENCY, SKILL_UP, CHAT, PSEUDO_ZONE, BAD_STAMP]
  const facts = extractFacts(lines.join('\n'))
  assert.ok(facts.length > 0)
  for (const fact of facts) {
    for (const key of Object.keys(fact)) {
      assert.ok(FACT_KEYS.has(key), `fact leaked a non-typed field: ${key}`)
    }
    const serialized = JSON.stringify(fact)
    for (const line of lines) {
      assert.equal(serialized.includes(line), false, 'a raw line surfaced in a fact')
    }
  }
})

test('extractFacts batches a fixture span in order', () => {
  const text = [ENTERED, SLAIN, LOOTED_BONE].join('\n')
  const facts = extractFacts(text)
  assert.deepEqual(facts.map((f) => f.kind), ['zone', 'kill', 'loot'])
  assert.deepEqual(facts.map((f) => f.ts), [SEP_10(23, 2, 11), SEP_10(23, 3, 32), SEP_10(23, 4, 53)])
})

test('CRLF lines parse identically to LF lines', () => {
  const facts = extractFacts(`${ENTERED}\r\n${SLAIN}\r\n`)
  assert.deepEqual(facts.map((f) => f.kind), ['zone', 'kill'])
})