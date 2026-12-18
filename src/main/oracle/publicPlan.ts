import type { OracleSource } from '../../shared/oracle'

import { validatePublicUrl } from './publicWeb/policy'

export interface PublicPlan { query: string; entity?: string }
const allowed = new Set(['items', 'spells', 'quests', 'mobs', 'classes'])
const topics: [RegExp, string][] = [
  [/\b(?:patch(?:es)?|hotfix|game update)\b/i, 'patch notes'], [/\bpet focus\b/i, 'pet focus'],
  [/\bplane of sky\b/i, 'Plane of Sky'], [/\bepic(?:s| quest)?\b/i, 'epic quest'],
  [/\b(?:alternate advancement|aa)\b/i, 'alternate advancement'], [/\bdungeon crawl\b/i, 'Dungeon Crawl'],
  [/\btradeskills?\b/i, 'tradeskills'], [/\brace unlocks?\b/i, 'race unlocks'], [/\bclass combos?\b/i, 'class combos'],
  [/\b(?:drops?|dropped)\b/i, 'drops'], [/\b(?:quest|walkthrough)\b/i, 'quest'], [/\bprocs?\b/i, 'proc']
]
const sensitive = /[\r\n\\]|\b(?:eq2|eqii|p99|eqemu|project 1999|everquest (?:ii|2)|tells you|you tell|password|secret|authorization|token|api.?key)\b|(?:^|\s)\/(?:home|users|mnt|var|tmp)\//i
const normalized = (s: string): string => ` ${s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `
function privateName(value: string, names: string[]): boolean {
  return names.some(name => name && normalized(value).includes(normalized(name)))
}
function exactTitle(words: string, catalog: OracleSource[], names: string[]): string {
  let entity = ''
  for (const row of catalog) {
    if (!allowed.has(row.kind)) continue
    const title = row.title.replace(/_/g, ' ').replace(/ \([A-Z]{3}\)$/, '')
    if (title.length <= entity.length || !/^[A-Za-z][A-Za-z0-9 ',:()-]{2,88}$/.test(title)) continue
    if (words.includes(normalized(title)) && !privateName(title, names)) entity = title
  }
  return entity
}
function unsafe(url: URL): boolean { return Boolean(url.username || url.password || url.hash || url.search || url.port) }
/** Only bundled titles are candidates. Do not feed the search engine a question, chat or generated text. */
export function publicPlan(question: string, catalog: OracleSource[], names: string[]): PublicPlan {
  if (sensitive.test(question) || question.includes('://')) return { query: '' }
  const entity = exactTitle(normalized(question), catalog, names)
  const topic = topics.find(([pattern]) => pattern.test(question))?.[1] ?? ''
  const suffix = topic === 'drops' || topic === 'proc' || topic === 'quest' ? '' : topic
  const query = entity ? `${entity} ${topic}`.trim() : suffix
  if (privateName(query, names)) return { query: '' }
  return entity ? { query, entity } : { query }
}

/** The user may deliberately supply one public link. DNS and redirect checks remain transport duties. */
export function suppliedPage(question: string, names: string[]): string | null {
  if (sensitive.test(question)) return null
  const links = question.match(/https?:\/\/[^\s<>"`]+/gi) ?? []
  if (links.length !== 1 || links[0].length > 500) return null
  try {
    const { url } = validatePublicUrl(links[0].replace(/[.,;!?]+$/, ''))
    if (unsafe(url)) return null
    const decoded = decodeURIComponent(url.href)
    if (/[%@?#\\\p{Cc}]|eqlog_|[a-z0-9_-]{32,}/iu.test(decoded) || privateName(decoded, names) || sensitive.test(decoded)) return null
    return url.href
  } catch { return null }
}
