// ============================================================================
// personal/gear.ts — Gear/equipment evidence producer
// ============================================================================
//
// Uses REAL shared types: CharacterSheet with totals: GearTotals, carry: CarryAll

import { terms } from '../search'
import type {
  EvidenceRecord,
  EvidenceOptions,
  EvidenceBatch,
  CharacterSheet,
  CharacterRef,
} from './types'

export interface GearSources {
  buildCharacterSheet: () => Promise<CharacterSheet | null>
  getActiveCharacter: () => CharacterRef | null
}

function checkAbort(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
}

function getCharacterRef(sources: GearSources): CharacterRef | null {
  return sources.getActiveCharacter()
}

function validateCharacterRef(
  character: CharacterRef | null,
  gaps: string[]
): character is CharacterRef {
  if (!character) {
    gaps.push('No active character')
    return false
  }
  if (!character.name?.trim() || !character.server?.trim()) {
    gaps.push('Active character missing name or server')
    return false
  }
  return true
}

async function fetchCharacterSheet(
  sources: GearSources,
  signal: AbortSignal | undefined
): Promise<CharacterSheet | null> {
  checkAbort(signal)
  const sheet = await sources.buildCharacterSheet()
  checkAbort(signal)
  return sheet
}

function buildSummaryRecord(sheet: CharacterSheet): EvidenceRecord {
  const equippedCount = sheet.cells.filter((c) => c.item).length
  const bagCount = sheet.carry.rows.filter((r) => r.lane === 'bags').length
  const bankCount = sheet.carry.rows.filter((r) => r.lane === 'bank').length
  const depotCount = sheet.carry.rows.filter((r) => r.lane === 'depot').length
  return {
    kind: 'character',
    title: 'Gear Summary',
    text: `${equippedCount} equipped, ${bagCount} bag items, ${bankCount} bank, ${depotCount} depot`,
    attribution: 'character sheet (inventory dump)',
    date: sheet.loadedAt,
    url: null,
    id: 'gear:summary',
  }
}

function buildEquippedRecords(sheet: CharacterSheet, capturedAt: string): EvidenceRecord[] {
  const records: EvidenceRecord[] = []
  for (const cell of sheet.cells) {
    if (cell.item) {
      const tier = cell.item.tier ? ` +${cell.item.tier}` : ''
      const known = cell.item.known ? '' : ' [unknown item]'
      const ornament = cell.item.ornament ? ` (ornament: ${cell.item.ornament})` : ''
      records.push({
        kind: 'character',
        title: cell.label,
        text: `${cell.item.name}${tier}${known}${ornament}`,
        attribution: 'character sheet (inventory dump)',
        date: capturedAt,
        url: null,
        id: `gear:${cell.id}`,
      })
    }
  }
  return records
}

function buildTotalsRecord(sheet: CharacterSheet, capturedAt: string): EvidenceRecord | null {
  const totals = sheet.totals
  if (!totals || (totals.counted === 0 && totals.unknown === 0)) return null
  
  const parts: string[] = []
  if (totals.ac > 0) parts.push(`AC ${totals.ac}`)
  if (totals.stats.length > 0) {
    const statStr = totals.stats.map((s) => `${s.label} ${s.total}`).join(', ')
    parts.push(`Stats: ${statStr}`)
  }
  if (totals.saves.length > 0) {
    const saveStr = totals.saves.map((s) => `${s.label} ${s.total}`).join(', ')
    parts.push(`Saves: ${saveStr}`)
  }
  if (totals.unsummed.length > 0) {
    const unsummedStr = totals.unsummed.map((u) => `${u.label} ${u.values.join(' / ')}`).join(', ')
    parts.push(`Unsummed: ${unsummedStr}`)
  }
  if (totals.unknown > 0) parts.push(`${totals.unknown} unknown item${totals.unknown !== 1 ? 's' : ''}`)
  
  if (parts.length === 0) return null
  
  return {
    kind: 'character',
    title: 'Gear Stats',
    text: parts.join(' | '),
    attribution: 'character sheet (sumGear)',
    date: capturedAt,
    url: null,
    id: 'gear:totals',
  }
}

function buildCarryRecords(sheet: CharacterSheet, capturedAt: string): EvidenceRecord[] {
  const records: EvidenceRecord[] = []
  
  // Lanes as summary
  for (const lane of sheet.carry.lanes) {
    records.push({
      kind: 'character',
      title: lane.label,
      text: `${lane.count} item${lane.count !== 1 ? 's' : ''}`,
      attribution: 'character sheet (carryAll)',
      date: capturedAt,
      url: null,
      id: `gear:lane-${lane.id}`,
    })
  }
  
  // First 20 items from carry rows
  const limited = sheet.carry.rows
  for (let i = 0; i < limited.length; i++) {
    const row = limited[i]
    records.push({
      kind: 'character',
      title: `${row.lane}: ${row.name}`,
      text: `${row.name} x${row.count} at ${row.location}`,
      attribution: 'character sheet (carryAll)',
      date: capturedAt,
      url: null,
      id: `gear:carry-${i}`,
    })
  }
  
  return records
}

export async function produceGearEvidence(
  sources: GearSources,
  options: EvidenceOptions = {},
  question = ''
): Promise<EvidenceBatch> {
  const { signal, maxRecords } = options
  const records: EvidenceRecord[] = []
  const gaps: string[] = []

  checkAbort(signal)

  const character = getCharacterRef(sources)
  if (!validateCharacterRef(character, gaps)) {
    return { records, gaps }
  }

  const sheet = await fetchCharacterSheet(sources, signal)
  if (!sheet) {
    gaps.push('No inventory dump available - type /outputfile inventory in game')
    return { records, gaps }
  }

  const capturedAt = sheet.loadedAt
  records.push(buildSummaryRecord(sheet))
  records.push(...buildEquippedRecords(sheet, capturedAt))
  
  const totalsRecord = buildTotalsRecord(sheet, capturedAt)
  if (totalsRecord) records.push(totalsRecord)
  
  records.push(...buildCarryRecords(sheet, capturedAt))

  const query = terms(question)
  const ranked = records.map(row => {
    const words = new Set(terms(`${row.title} ${row.text}`))
    return { row, score: query.filter(word => words.has(word)).length }
  }).sort((a, b) => b.score - a.score)
  return { records: ranked.slice(0, maxRecords ?? 40).map(hit => hit.row), gaps }

}