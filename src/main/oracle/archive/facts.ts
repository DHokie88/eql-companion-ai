// facts.ts — the whitelisted fact extractor. PURE: one line in, at most one typed fact out.
//
// THE PRIVACY LAW, STRUCTURALLY: the return value is an ArchiveFact — a closed set of typed
// fields. A raw line can never leave this module, because nothing here stores or returns one;
// the only state kept between lines is the current zone NAME (a typed fact field itself).
// Chat, quoted speech, /who output and every other line shape match nothing and are dropped.
//
// THE GRAMMAR IS THE ENGINE'S, MIRRORED: the verified line shapes live in the fold engine
// (engine/crates/eqlog/src/parse/world.rs — the loot grammar at its lines 69-89, the zone and
// slain regexes at 93-97, the pseudo-zone refusal at 94/252), and are confirmed by the
// committed sanitized fixtures. This module claims NO shape the engine has not:
//   [stamp] You have entered <zone>.            (refusing `an area where ...` pseudo-zones)
//   [stamp] You have slain <mob>!
//   [stamp] --You have looted [N |a |an ]<item>[ from <corpse|Chest>].--
//   [stamp] You have looted [N |a |an ]<item>[ from <corpse|Chest>].
//
// LOOT SCOPE, deliberately: only the two ACQUISITION shapes above ("You have looted") are
// facts. The engine's sold / currency-stored / Dragon-Hoard / combine shapes are DISPOSITIONS
// of loot already counted here — indexing them would double-count the same item, so they match
// nothing. A shape with no verified sample is not parsed (awaiting-sample law).

import { parseEqTimestamp } from '../../../shared/spellKey'
import type { ArchiveFact } from './types'

const STAMP = '^\\[([^\\]]+)\\] '
// The engine's zone regex + pseudo-zone refusal (world.rs:93-94, 252).
const ENTERED_RE = new RegExp(`${STAMP}You have entered (.+?)\\.$`)
const PSEUDO_ZONE_RE = /^an area where /i
// The engine's slain regex (world.rs:97).
const SLAIN_RE = new RegExp(`${STAMP}You have slain (.+?)!$`)
// The engine's loot grammar (world.rs:69-73): optional count or article, optional source
// clause (`<...> corpse` or `<...> Chest`), dashed and plain variants.
const LOOT_SOURCE = '(?:.+? corpse|.+? Chest)'
const LOOT_DASHED_RE = new RegExp(
  `${STAMP}--You have looted (?:(\\d+) |an? )?(.+?)(?: from ${LOOT_SOURCE})?\\.--$`
)
const LOOT_PLAIN_RE = new RegExp(
  `${STAMP}You have looted (?:(\\d+) |an? )?(.+?)(?: from ${LOOT_SOURCE})?\\.$`
)

/** Names are capped so one pathological line can never bloat the index; the cap is generous. */
const NAME_CAP = 120

export interface FactExtractor {
  /** Feed ONE line. Returns the typed fact it minted, or null (the overwhelmingly common case). */
  push(line: string): ArchiveFact | null
  /** The zone currently in effect, for callers that need it (tests, diagnostics). */
  currentZone(): string | undefined
}

function capName(name: string): string {
  const trimmed = name.trim()
  return trimmed.length <= NAME_CAP ? trimmed : trimmed.slice(0, NAME_CAP)
}

function stampOf(raw: string): number {
  const ts = parseEqTimestamp(raw)
  // parseEqTimestamp answers 0 for a stamp it cannot read; a fact with no instant is not a
  // fact, it is noise — dropped, never persisted with a made-up time.
  return ts > 0 ? ts : 0
}

function withZone(fact: ArchiveFact, zone: string | undefined): ArchiveFact {
  if (zone !== undefined) fact.zone = zone
  return fact
}

/**
 * A streaming extractor. Zone attribution is the ONE piece of carried state: the zone a kill
 * or a loot line happened in is the latest `You have entered` before it (the same rule
 * sealedLog.ts uses for sealed fights). No other state survives a line.
 */
export function createFactExtractor(initialZone?: string): FactExtractor {
  let zone = initialZone
  return {
    push(line: string): ArchiveFact | null {
      const entered = ENTERED_RE.exec(line)
      if (entered !== null) {
        const ts = stampOf(entered[1])
        if (ts === 0) return null
        // The engine's pseudo-zone refusal: "an area where ..." is flavor, never a zone.
        if (PSEUDO_ZONE_RE.test(entered[2])) return null
        zone = capName(entered[2])
        return { kind: 'zone', ts, name: zone }
      }
      const slain = SLAIN_RE.exec(line)
      if (slain !== null) {
        const ts = stampOf(slain[1])
        if (ts === 0) return null
        return withZone({ kind: 'kill', ts, name: capName(slain[2]) }, zone)
      }
      const looted = LOOT_DASHED_RE.exec(line) ?? LOOT_PLAIN_RE.exec(line)
      if (looted !== null) {
        const ts = stampOf(looted[1])
        if (ts === 0) return null
        // No count printed means ONE of the item (the engine's grammar makes it optional).
        const amount = looted[2] === undefined ? 1 : Number(looted[2])
        return withZone({ kind: 'loot', ts, name: capName(looted[3]), amount }, zone)
      }
      return null
    },
    currentZone(): string | undefined {
      return zone
    }
  }
}

/**
 * Whole-text convenience over the same extractor — used by tests and by any caller that
 * already holds a bounded chunk. The scanner feeds lines itself so a partial trailing line
 * is never consumed early.
 */
export function extractFacts(text: string): ArchiveFact[] {
  const extractor = createFactExtractor()
  const facts: ArchiveFact[] = []
  for (const raw of text.split(/\r?\n/)) {
    const fact = extractor.push(raw)
    if (fact !== null) facts.push(fact)
  }
  return facts
}
