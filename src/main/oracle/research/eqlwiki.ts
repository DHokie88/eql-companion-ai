/** The EQLWiki adapter: the authoritative game-knowledge source (eqlwiki.com/api.php).
 *
 *  Three real call families, each gated on what the previous one answered:
 *    1. action=parse on the entity (or action=query+list=search when there is no entity)
 *       - the page's rendered text, extracted with cheerio, as 'client' records;
 *    2. action=eqldrops for the entity as NPC, then as item when the NPC filter came back
 *       empty - player loot REPORT shares. reportShare is a share of player reports and
 *       NEVER a drop chance: the endpoint's own coverage note says so ("reports are not
 *       distinct kills and reportShare is not a drop chance") and the record carries it.
 *       No request D builds ever carries a reportShare parameter.
 *    3. the injected metadata seam for the resolved title - era flag and touched date as
 *       enrichment only, never their own record.
 *
 *  MediaWiki answers some failures with HTTP 200 and an `error` member in the JSON body
 *  (missingtitle, mustbeposted, ...): every parse below checks for that payload, because
 *  a 200 with an error is a REAL negative, not content. Shapes verified against the live
 *  wire on 2026-12-17 (one polite request per shape).
 */

import * as cheerio from 'cheerio'
import { MAX_DROPS_LISTED, MAX_SEARCH_HITS } from './types'
import {
  asArray,
  asNumber,
  asRecord,
  asString,
  collapseText,
  isoDateFromTimestamp,
  isoDateFromTouched,
  makeEvidence,
  parseJson,
  urlTerm
} from './evidence'
import { budgetGet, budgetMetadata, emit, type AdapterDeps } from './runtime'
import { wikiDropsUrl, wikiPageUrl, wikiParseUrl, wikiSearchUrl } from './sources'
import { fragmentText } from './pages'

interface WikiPage {
  title: string
  html: string
}

interface SearchHit {
  title: string
  snippet: string
  date: string | null
}

export interface DropRow {
  zone: string
  npc: string
  item: string
  reports: number
  totalReports: number
  share: number
}

export interface DropsAnswer {
  rows: DropRow[]
  /** The endpoint's own coverage note, verbatim, when it stated one. */
  caveat: string | null
}

/** The action=parse answer, or null on the HTTP-200 error payload or any malformed shape. */
export function parsePageResponse(text: string): WikiPage | null {
  const root = asRecord(parseJson(text))
  if (root === null || asRecord(root.error) !== null) return null
  const parse = asRecord(root.parse)
  const title = asString(parse?.title)
  const html = asString(parse?.text)
  return title !== null && html !== null ? { title, html } : null
}

/** One search hit, or null when the row carries no title: an untitled row is nothing. */
function toSearchHit(value: unknown): SearchHit | null {
  const row = asRecord(value)
  const title = asString(row?.title)
  if (title === null) return null
  const snippet = asString(row?.snippet)
  const timestamp = asString(row?.timestamp)
  return { title, snippet: snippet ?? '', date: isoDateFromTimestamp(timestamp ?? undefined) }
}

/** The search answer's hits, bounded; the HTTP-200 error payload reads as zero hits. */
export function parseSearchResponse(text: string): SearchHit[] {
  const root = asRecord(parseJson(text))
  if (root === null || asRecord(root.error) !== null) return []
  const hits = asArray(asRecord(root.query)?.search)
  if (hits === null) return []
  const out: SearchHit[] = []
  for (const hit of hits) {
    const row = toSearchHit(hit)
    if (row === null) continue
    out.push(row)
    if (out.length >= MAX_SEARCH_HITS) break
  }
  return out
}

/** One eqldrops row, or null when any field the record would state is missing or of the
 *  wrong type: a partial row is not a fact. */
function toDropRow(value: unknown): DropRow | null {
  const row = asRecord(value)
  if (row === null) return null
  const item = asString(row.item)
  const npc = asString(row.npc)
  const zone = asString(row.zone)
  const reports = asNumber(row.reports)
  const totalReports = asNumber(row.totalReports)
  const share = asNumber(row.reportShare)
  if (item === null || npc === null || zone === null) return null
  if (reports === null || totalReports === null || share === null) return null
  return { zone, npc, item, reports, totalReports, share }
}

/** The eqldrops answer: its rows (bounded) and its own coverage caveat, verbatim. */
export function parseDropsResponse(text: string): DropsAnswer {
  const root = asRecord(parseJson(text))
  if (root === null || asRecord(root.error) !== null) return { rows: [], caveat: null }
  const data = asRecord(root.eqldrops)
  const caveat = asString(data?.coverage)
  const rows = asArray(data?.rows)
  if (rows === null) return { rows: [], caveat }
  const out: DropRow[] = []
  for (const row of rows) {
    const drop = toDropRow(row)
    if (drop === null) continue
    out.push(drop)
    if (out.length >= MAX_DROPS_LISTED) break
  }
  return { rows: out, caveat }
}

/** Every name a metadata page row answers to: its own title plus the requested aliases. */
function metadataPageNames(row: Record<string, unknown>): string[] {
  const names: string[] = []
  const title = asString(row.title)
  if (title !== null) names.push(title)
  for (const requested of asArray(row.requested) ?? []) {
    const name = asString(requested)
    if (name !== null) names.push(name)
  }
  return names
}

/** What the metadata seam's eqlmetadata answer says about one title: the era flag and the
 *  touched date. Null on any shape it does not recognize: enrichment, never a guess. */
export function parseMetadataResponse(
  text: string,
  title: string
): { outOfEra: boolean | null; touched: string | null } | null {
  const root = asRecord(parseJson(text))
  if (root === null || asRecord(root.error) !== null) return null
  const pages = asArray(asRecord(root.eqlmetadata)?.pages)
  if (pages === null) return null
  const lower = title.toLowerCase()
  for (const page of pages) {
    const row = asRecord(page)
    if (row === null) continue
    const names = metadataPageNames(row)
    if (!names.some((name) => name.toLowerCase() === lower)) continue
    const outOfEra = typeof row.outOfEra === 'boolean' ? row.outOfEra : null
    return { outOfEra, touched: isoDateFromTouched(asString(row.touched) ?? undefined) }
  }
  return null
}

/** The rendered page's text from action=parse prop=text, article body only: MediaWiki's
 *  chrome (edit links, category bars, empty sections) is removed, and no markup survives. */
export function renderedPageText(html: string): string {
  const $ = cheerio.load(html)
  $('script, style, .mw-editsection, .catlinks, .mw-empty-elt, table.mbox-small').remove()
  const root = $('.mw-parser-output')
  return collapseText(root.length > 0 ? root.text() : $.root().text())
}

/** Loot-report phrasing: a share of player reports, never a drop chance. The endpoint's
 *  own coverage note rides along verbatim when it stated one. */
export function lootReportText(ask: string, drops: DropsAnswer): string {
  const rows = drops.rows.map(
    (r) =>
      `${r.item} from ${r.npc} in ${r.zone}: ${String(r.reports)} of ${String(r.totalReports)} reports, ${String(r.share)}% share`
  )
  const caveat = drops.caveat === null ? '' : ` Endpoint note: ${drops.caveat}`
  return `Player loot reports for ${ask} (shares of reports, not drop chances): ${rows.join('; ')}${caveat}`
}

async function fetchWikiPage(deps: AdapterDeps, ask: string): Promise<WikiPage | null> {
  const res = await budgetGet(deps, wikiParseUrl(ask))
  if (res === null) return null
  return parsePageResponse(res.text)
}

async function emitSearchHits(deps: AdapterDeps, ask: string): Promise<void> {
  if (deps.signal.aborted) return
  const res = await budgetGet(deps, wikiSearchUrl(ask))
  if (res === null) return
  for (const hit of parseSearchResponse(res.text)) {
    const text = fragmentText(hit.snippet)
    if (text.length === 0) continue
    emit(deps, [
      makeEvidence({
        kind: 'client',
        title: hit.title,
        text,
        attribution: 'eqlwiki.com api.php search',
        date: hit.date,
        url: wikiPageUrl(hit.title)
      })
    ])
  }
}

/** What the metadata seam contributed to a page record: the touched date and the era
 *  caveat. Null when EQO did not wire the seam, the run is over, or it said nothing
 *  about this title: enrichment is optional, never load-bearing. */
async function wikiPageFacts(
  deps: AdapterDeps,
  title: string
): Promise<{ date: string | null; note: string } | null> {
  if (deps.net.metadata === undefined || deps.signal.aborted) return null
  const meta = await budgetMetadata(deps, title)
  if (meta === null) return null
  const facts = parseMetadataResponse(meta, title)
  if (facts === null) return null
  const note = facts.outOfEra === true ? ' The wiki marks this page out of era (eqlmetadata).' : ''
  return { date: facts.touched, note }
}

/** The page record, enriched through the metadata seam when EQO wired it: the touched
 *  date when the record has none, and the era flag as a stated caveat, never a guess. */
async function emitWikiPage(deps: AdapterDeps, page: WikiPage): Promise<void> {
  const facts = await wikiPageFacts(deps, page.title)
  const text = renderedPageText(page.html)
  if (text.length === 0) return
  emit(deps, [
    makeEvidence({
      kind: 'client',
      title: page.title,
      text: `${text}${facts?.note ?? ''}`,
      date: facts?.date ?? null,
      url: wikiPageUrl(page.title),
      attribution: 'eqlwiki.com page'
    })
  ])
}

/** Loot report shares for the entity: NPC first; the item filter only when the NPC
 *  filter came back empty (a mob answers one call, an item the other). */
async function emitLootReports(deps: AdapterDeps, ask: string): Promise<void> {
  let res = await budgetGet(deps, wikiDropsUrl({ npc: ask }, MAX_DROPS_LISTED))
  let drops = parseDropsResponse(res?.text ?? '')
  if (drops.rows.length === 0 && !deps.signal.aborted) {
    res = await budgetGet(deps, wikiDropsUrl({ item: ask }, MAX_DROPS_LISTED))
    drops = parseDropsResponse(res?.text ?? '')
  }
  if (drops.rows.length === 0 || res === null) return
  emit(deps, [
    makeEvidence({
      kind: 'client',
      title: `Loot report shares: ${ask}`,
      text: lootReportText(ask, drops),
      attribution: 'eqlwiki.com api.php action=eqldrops',
      date: null,
      url: res.url
    })
  ])
}

export async function runEqlwiki(deps: AdapterDeps): Promise<void> {
  if (deps.signal.aborted) return
  const ask = urlTerm(deps.entity.length > 0 ? deps.entity : deps.terms.join(' '))
  if (ask.length === 0) return
  const page = deps.entity.length > 0 ? await fetchWikiPage(deps, ask) : null
  if (page !== null) await emitWikiPage(deps, page)
  else await emitSearchHits(deps, ask)
  if (deps.entity.length > 0 && !deps.signal.aborted) await emitLootReports(deps, ask)
}