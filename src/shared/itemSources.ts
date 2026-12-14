import { itemBaseName } from './itemStats'
import ruby from './rubyClasses.json'
import { normalizeClasses } from './planner/normalize'

const masks: ReadonlyMap<string, number> = new Map(Object.entries(ruby.matches))

/** Independent observations only. A matching name does not establish item identity. */
export function itemSources(name: string, wikiClasses?: string[]): { url: string; note: string } {
  const title = itemBaseName(name)
  const url = 'https://eqlegendsruby.org/search.html?q=' + encodeURIComponent(title)
  const mask = masks.get(title.toLowerCase())
  if (mask === undefined) return { url, note: 'Search Ruby' }
  const observed = ruby.classes.filter((_, index) => (mask & (1 << index)) !== 0)
  const wiki = normalizeClasses(wikiClasses)
  const same = wiki.length === observed.length && wiki.every((code) => observed.includes(code))
  const list = observed.length === ruby.classes.length ? 'ALL' : observed.join(' ')
  const note = same ? 'Ruby agrees on classes' : (wiki.length ? 'Class mismatch · Ruby lists ' : 'Ruby lists ') + list
  return { url, note }
}
