/**
 * Workspace search: the HOUSE tokenizer and the house scoring rules (same algorithm as the
 * assistant's OracleIndex — idf weight, title boost, the every-token-must-carry-some-evidence
 * floor, url-then-id dedupe) over plain workspace records. Returns FULL records; excerpting and
 * citation numbering are the consumer's job, never the store's.
 */
import { terms } from '../search'
import { type WorkspaceRecord } from './records'

export const SEARCH_LIMIT = 12

interface Indexed { record: WorkspaceRecord; words: Set<string>; title: Set<string> }

export function rankRecords(
  records: WorkspaceRecord[], question: string, limit = SEARCH_LIMIT
): WorkspaceRecord[] {
  const query = terms(question)
  if (query.length === 0) return []
  const rows: Indexed[] = records.map(record => ({
    record,
    words: new Set(terms(`${record.title} ${record.text}`)),
    title: new Set(terms(record.title))
  }))
  const frequency = new Map<string, number>()
  for (const row of rows) {
    for (const word of row.words) frequency.set(word, (frequency.get(word) ?? 0) + 1)
  }
  const ranked = rows
    .map(row => ({ row, score: score(row, query, rows.length, frequency) }))
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score || (b.row.record.date ?? '').localeCompare(a.row.record.date ?? ''))
  const selected: WorkspaceRecord[] = []
  const seen = new Set<string>()
  for (const { row } of ranked) {
    const key = row.record.url ?? row.record.id
    if (seen.has(key)) continue
    seen.add(key)
    selected.push(row.record)
    if (selected.length >= limit) break
  }
  return selected
}

function score(row: Indexed, query: string[], total: number, frequency: Map<string, number>): number {
  let matches = 0
  let weight = 0
  for (const word of query) {
    if (!row.words.has(word)) continue
    matches++
    const rarity = Math.log(1 + total / (1 + (frequency.get(word) ?? 0)))
    weight += rarity * (row.title.has(word) ? 4 : 1)
  }
  // One generic word in a multi-word question is not enough evidence.
  if (matches < Math.min(2, query.length)) return 0
  return weight * matches / query.length
}