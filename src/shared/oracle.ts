/** One application-wide assistant. Source adapters may grow without adding AI connections. */
// The status/configure/test channels moved to the model list (shared/oracleModels.ts): one saved
// connection became a picker over many, and the management lives with the models (phase 4).
export const ORACLE_IPC = {
  feed: 'oracle:feed', ask: 'oracle:ask', cancel: 'oracle:cancel', open: 'oracle:open'
} as const

export const ORACLE_KINDS = ['all', 'discord', 'items', 'spells', 'quests', 'mobs', 'classes', 'help', 'character', 'history', 'client', 'web', 'notes'] as const
export type OracleScope = typeof ORACLE_KINDS[number]
export type OracleKind = Exclude<OracleScope, 'all'>
export interface OracleSource {
  id: string
  kind: OracleKind
  title: string
  text: string
  url: string | null
  date: string | null
  attribution: string
  /** Explicit reply URLs captured inside this source, for digest evidence links. */
  evidenceUrls?: string[]
}
export interface OracleCitation extends OracleSource { number: number }
export interface OracleQuestion {
  id: string
  question: string
  scope?: OracleScope
}
export interface OracleAnswer {
  answer: string
  citations: OracleCitation[]
  mode: 'ai' | 'sources' | 'local'
  model?: string
  notice?: string
}
export interface OracleConnection {
  loopbackPort?: number
  host: string
  /** Optional address override, retaining the host alias's SSH identity and key. */
  address: string
  model: string
}
export const DEFAULT_ORACLE_CONNECTION: OracleConnection = { host: 'aw', address: '', model: 'qwen4' }

/** Upgrade the former built-in local model while preserving custom SSH settings. */
export function migrateOracleConnection(input: unknown): OracleConnection {
  const current = oracleConnection(input)
  return current.model === 'qwen38' ? { ...current, model: 'qwen4' } : current
}
export type CommunityCategory = 'all' | 'patches' | 'highlights' | 'issues' | 'classes' | 'guides' | 'events'
export interface CommunityQuery {
  scope?: 'all' | 'official' | 'guild'
  category?: CommunityCategory
  query?: string
  offset?: number
  limit?: number
}
export interface CommunityEntry {
  id: string
  title: string
  body: string
  date: string | null
  url: string | null
  author: string | null
  origin: 'official' | 'guild'
  category: Exclude<CommunityCategory, 'all'>
  caveat: string
  highlight?: {
    kind: 'limited-reward' | 'release' | 'bonus' | 'farming' | 'sale' | 'event' | 'server' | 'issue'
    confidence: 'announcement' | 'community-report'
    whyItMatters: string
    expiresAt: string | null
    sources: { url: string; label: string }[]
    relatedLinks: { url: string; label: string }[]
  }
}
export interface CommunityFeed {
  entries: CommunityEntry[]
  total: number
  snapshot: { recordCount: number; exportedAt: string; latestMessageDate: string | null; coverageGaps: string[]; lastCheckedAt?: string | null; refreshWarning?: string }
}

export function oracleConnection(input: unknown): OracleConnection {
  if (!input || typeof input !== 'object') throw new Error('Invalid connection settings')
  const c = input as Record<string, unknown>
  if (typeof c.host !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(c.host)) throw new Error('Use an SSH host alias')
  if (typeof c.address !== 'string' || !/^[a-zA-Z0-9.:-]{0,120}$/.test(c.address)) throw new Error('Use a host name or IP address')
  if (typeof c.model !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9/._:-]{0,119}$/.test(c.model)) throw new Error('Invalid model name')
  if (c.loopbackPort !== undefined) return localConnection(c.model, c.loopbackPort)
  return { host: c.host, address: c.address, model: c.model }
}
function localConnection(model: string, port: unknown): OracleConnection {
  if (typeof port !== 'number' || !Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Use a local model port from 1024 to 65535.')
  return { host: '127.0.0.1', address: '', model, loopbackPort: port }
}
export function oracleQuestion(input: unknown): Required<OracleQuestion> {
  if (!input || typeof input !== 'object') throw new Error('Enter a question')
  const q = input as Record<string, unknown>
  if (typeof q.id !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(q.id)) throw new Error('Invalid question ID')
  if (typeof q.question !== 'string' || !q.question.trim() || q.question.length > 2000) throw new Error('Enter a question of up to 2,000 characters')
  const scope = q.scope ?? 'all'
  if (!ORACLE_KINDS.includes(scope as OracleScope)) throw new Error('Unknown reference source')
  return { id: q.id, question: q.question.trim(), scope: scope as OracleScope }
}
/** The renderer can only open source links, never arbitrary protocols or local files. */
export function oracleSourceUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null
    if (url.hostname === 'discord.com' && /^\/channels\/\d+\/\d+(?:\/\d+)?\/?$/.test(url.pathname)) return url.href
    if (url.hostname === 'eqlwiki.com' && /^\/[^/?]+$/.test(url.pathname + url.search)) return url.href
    if (videoUrl(url)) return url.href
  } catch { return null }
  return null
}

function videoUrl(url: URL): boolean {
  if (url.hash || [...url.searchParams.keys()].some(key => !['v', 't'].includes(key))) return false
  const time = url.searchParams.get('t')
  if (time !== null && !/^\d+[hms]?(?:\d+[ms])?(?:\d+s)?$/.test(time)) return false
  if (url.hostname === 'youtu.be') return /^\/[A-Za-z0-9_-]{11}\/?$/.test(url.pathname) && !url.searchParams.has('v')
  return ['youtube.com', 'www.youtube.com'].includes(url.hostname) && url.pathname === '/watch'
    && /^[A-Za-z0-9_-]{11}$/.test(url.searchParams.get('v') ?? '')
}
