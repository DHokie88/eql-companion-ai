import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parsePageEraTag } from '../src/main/itemLookupParse'
import { spellExpansionKey } from '../src/main/spellLibrary/catalogExpansionKey'
import { eraFromTag, eraRank, zoneEra, type Era } from '../src/shared/planner/era'

const cache = new URL('./sources/cache/', import.meta.url)
const output = new URL('../src/main/data/spellExpansions.json', import.meta.url)

function pages(directory: string): string[] {
  const folder = new URL(directory + '/', cache)
  return readdirSync(folder).filter((name) => name.endsWith('.wikitext'))
    .map((name) => readFileSync(new URL(name, folder), 'utf8'))
}

function earliest(values: Iterable<Era>): Era | undefined {
  return [...values].sort((left, right) => eraRank(left) - eraRank(right))[0]
}

function acquisitionExpansion(page: string): Era | undefined {
  const source = /^\|\s*where_to_obtain\s*=\s*([\s\S]*?)(?=^\|\s*\w+\s*=|^\}\}|(?![\s\S]))/m.exec(page)?.[1]
  if (!source) return undefined
  // Accept the expansion on explicit drop bullets and the zone column of vendor rows.
  const releases = Array.from(source.matchAll(/^\*\s*(Classic|Kunark|Velious|Luclin)\s+(?:Level\s+\d+\+?\s+)?Mob Drop\b/gim),
    (match) => eraFromTag(match[1]))
  const merchants = Array.from(source.matchAll(/\{\{SpellWhereRowB?\s*\|\s*\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/gi),
    (match) => zoneEra(match[1]))
  return earliest([...releases, ...merchants].filter((era): era is Era => era !== null))
}

function readSpellPages(): Map<string, Era> {
  const result = new Map<string, Era>()
  for (const page of pages('spells')) {
    const name = /^\|\s*spellname\s*=\s*([^\r\n|]+)/im.exec(page)?.[1]
    if (!name) continue
    const tag = parsePageEraTag(page)
    const expansion = tag ? eraFromTag(tag) : acquisitionExpansion(page)
    if (!expansion) continue
    const key = spellExpansionKey(name)
    const existing = result.get(key)
    if (existing === undefined || eraRank(expansion) < eraRank(existing)) result.set(key, expansion)
  }
  return result
}

function addClassLists(result: Map<string, Era>): void {
  for (const page of pages('classes')) {
    for (const [row] of page.matchAll(/^\{\{RadSpellRow2\b[\s\S]*?^\}\}/gm)) {
      const name = /^\|\s*name\s*=\s*([^\r\n|]+)/im.exec(row)?.[1]
      const expansion = /^\|\s*era\s*=\s*\{\{([^{}|]+?)\s+Short\}\}/im.exec(row)?.[1]
      if (!name || !expansion) continue
      const key = spellExpansionKey(name)
      const era = eraFromTag(expansion)
      if (era && !result.has(key)) result.set(key, era)
    }
  }
}

const result = readSpellPages()
addClassLists(result)

// The client uses a different name than the EQL Wiki spell page.
const completeHealing = result.get(spellExpansionKey('Complete Healing'))
if (completeHealing) result.set(spellExpansionKey('Complete Heal'), completeHealing)

// Historical expansion evidence for these client rows is ahead of the EQL wiki's individual pages.
// https://projectmiragul.org/spells/view/2884
// https://projectmiragul.org/spells/view/2885
result.set(spellExpansionKey("Garrison's Superior Sundering"), 'luclin')
result.set(spellExpansionKey('Funeral Pyre of Kelador'), 'luclin')

const file = Object.fromEntries([...result.keys()].sort().map((key) => [key, result.get(key)]))
writeFileSync(output, JSON.stringify(file, null, 2) + '\n')
console.log('Wrote expansion evidence for %d spell names.', result.size)
