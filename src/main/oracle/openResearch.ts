import { createHash } from 'node:crypto'
import { load } from 'cheerio/slim'
import type { OracleSource } from '../../shared/oracle'
import type { DataOptions } from '../../shared/oracleData'
import type { EvidenceRequest } from './evidenceBroker'
import { suppliedPage, type PublicPlan } from './publicPlan'

export interface ResearchDeps {
  options: DataOptions
  names: string[]
  plan: (question: string, names: string[]) => Promise<PublicPlan>
  specialist: (plan: PublicPlan, signal: AbortSignal) => Promise<OracleSource[]>
  discover: (query: string, signal: AbortSignal) => Promise<string[]>
  get: (url: string, signal: AbortSignal) => Promise<{ text: string; url: string }>
  cached: (key: string) => Promise<OracleSource[]>
  store: (key: string, rows: OracleSource[]) => Promise<void>
}
const keyFor = (value: string): string => createHash('sha256').update(value).digest('hex')

/** HTML is never rendered. An explicit link can be a reference outside EQL, not an authority. */
export function publicExcerpt(page: { text: string; url: string }, plan?: PublicPlan): OracleSource[] {
  const $ = load(page.text.slice(0, 1_200_000))
  $('script,style,noscript,nav,footer,svg,form,iframe,template').remove()
  $('[hidden]').attr('hidden', null).remove()
  const subject = $('article,main').first()
  const text = (subject.length ? subject : $("body").first()).text().replace(/\s+/g, ' ').trim()
  if (text.length < 24 || /\b(?:everquest (?:ii|2)|project 1999|p99|eq2|eqemu|captcha|checking your browser|just a moment)\b/i.test(text.slice(0, 300))) return []
  const needle = plan?.entity ?? plan?.query ?? ''
  const pos = text.toLowerCase().indexOf(needle.toLowerCase())
  if (plan && (pos < 0 || !/\b(?:everquest legends|eql|eq legends)\b/i.test(text))) return []
  const start = Math.max(0, pos - 420)
  return [{ kind: 'web', id: `web:${keyFor(page.url)}`, url: page.url, date: new Date().toISOString(),
    title: $('title').first().text().trim().slice(0, 140) || new URL(page.url).hostname,
    text: text.slice(start, start + 2100), attribution: 'Public web - retrieved on the date shown. Unverified; check against EQL sources.' }]
}

async function discover(deps: ResearchDeps, plan: PublicPlan, signal: AbortSignal): Promise<OracleSource[]> {
  const results = await deps.discover(plan.query, signal)
  let failed = false
  for (const link of results.slice(0, 4)) {
    const url = suppliedPage(link, deps.names)
    if (!url?.startsWith('https://')) continue
    signal.throwIfAborted()
    try {
      const rows = publicExcerpt(await deps.get(url, signal), plan)
      if (rows.length) return rows
    } catch { failed = true }
  }
  if (failed) throw new Error('Public results could not be read.')
  return []
}

async function lookup(deps: ResearchDeps, plan: PublicPlan, signal: AbortSignal): Promise<OracleSource[]> {
  let unavailable = false
  const rows = await deps.specialist(plan, signal).catch(() => { unavailable = true; return [] })
  signal.throwIfAborted()
  if (rows.length) return rows
  if (deps.options.mode === 'public' && deps.options.discovery === 'aw') return discover(deps, plan, signal)
  if (unavailable) throw new Error('Preferred sites unavailable.')
  return []
}

// Refresh a whole source, not individual article ids: a changed headline supersedes its
// predecessor, while an empty parse cannot displace a different source's last good rows.
function source(row: OracleSource): string {
  if (!row.url) return row.id
  const { hostname, pathname } = new URL(row.url)
  if (hostname !== 'eqlwiki.com') return hostname
  if (pathname === '/api.php' || pathname === '/bb/') return hostname + pathname
  return row.attribution.startsWith('eqlwiki.com api.php search') ? 'wiki-search' : 'wiki-page'
}

async function refreshed(key: string, deps: ResearchDeps, signal: AbortSignal, loadRows: () => Promise<OracleSource[]>) {
  signal.throwIfAborted()
  let failed = false
  const rows = await loadRows().catch(() => { failed = true; return [] })
  signal.throwIfAborted()
  // Read at commit time so a partial refresh cannot roll back a concurrently updated source.
  const previous = (await deps.cached(key).catch(() => [])).filter(r => r.kind === 'web' && r.url && URL.canParse(r.url))
  signal.throwIfAborted()
  const sources = new Set(rows.map(source))
  const ids = new Set(rows.map(r => r.id))
  const fallback = previous.filter(r => !sources.has(source(r)) && !ids.has(r.id))
  if (rows.length) await deps.store(key, [...rows, ...fallback].slice(0, 24)).catch(() => undefined)
  signal.throwIfAborted()
  if (failed && !previous.length) throw new Error('Web research unavailable.')
  return [...rows, ...fallback.map(r => ({ ...r, attribution: `Cached - not reverified. ${r.attribution}` }))].slice(0, 24)
}

export async function webEvidence(request: EvidenceRequest, deps: ResearchDeps): Promise<OracleSource[]> {
  const { question, signal } = request
  const { mode, discovery } = deps.options
  if (mode === 'off') return []
  if (question.includes('://')) {
    const url = suppliedPage(question, deps.names)
    if (mode !== 'public' || !url) return []
    return refreshed(keyFor(`url:${url}`), deps, signal, async () => publicExcerpt(await deps.get(url, signal)))
  }
  const plan = await deps.plan(question, deps.names)
  if (!plan.query) return []
  const key = keyFor(JSON.stringify([mode, discovery, plan.query, plan.entity]))
  return refreshed(key, deps, signal, () => lookup(deps, plan, signal))
}
