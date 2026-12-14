import type { ClientSpellRecord } from '../../shared/spellLibrary'
import { eraRank, type Era } from '../../shared/planner/era'
import { spellExpansionKey } from './catalogExpansionKey'
import spellExpansions from '../data/spellExpansions.json'

const expansions = new Map<string, Era>(Object.entries(spellExpansions) as [string, Era][])

export function catalogExpansion(record: ClientSpellRecord): Era | undefined {
  if (record.classes.length === 0) return undefined
  const key = spellExpansionKey(record.name)
  // Exact names take precedence because names like Rune I are spells in their own right.
  return expansions.get(key) ?? expansions.get(key.replace(/\s+(?:rk\.?\s+)?(?:i|ii|iii|iv|v|vi|vii|viii|ix|x|xi)$/i, ''))
}

export function matchesSpellExpansion(record: ClientSpellRecord, cutoff: number | null): boolean {
  if (cutoff === null) return true
  const expansion = catalogExpansion(record)
  return expansion !== undefined && eraRank(expansion) <= cutoff
}
