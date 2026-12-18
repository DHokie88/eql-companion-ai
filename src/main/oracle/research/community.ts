/** The community and official sources: the EQL Wiki Forum board index (SMF, as 'notes'
 *  evidence - discussion, never authority) and the developer's official patch notes
 *  index (as 'history' evidence, one article fetched at most, and only when a title
 *  matches the question).
 *
 *  The news index embeds its article list as `window.EQL.News.articles = [...]` inside a
 *  page script (verified live 2026-12-17, and the shape the repo's own patch-notes reader
 *  parses); it is cut out by bracket balancing, string-aware, so a quote inside a summary
 *  cannot end the array early. An article is fetched only through newsArticleUrl, which
 *  re-validates the page name against the slug charset the site itself prints.
 */

import * as cheerio from 'cheerio'
import { MAX_LISTED_ROWS } from './types'
import {
  asArray,
  asRecord,
  asString,
  collapseText,
  isoDateFromEpoch,
  makeEvidence,
  parseJson,
  termsHit
} from './evidence'
import { budgetGet, emit, type AdapterDeps } from './runtime'
import { FORUM_INDEX_URL, newsArticleUrl, NEWS_INDEX_URL } from './sources'

// ---- the EQL Wiki Forum -------------------------------------------------------------------------

/** One board row of the forum index: name, description and last-post line as the page
 *  states them. Real markup (probed 2026-12-17): div[id^=board_] with .info a.subject,
 *  .board_description and .lastpost. */
export function parseForumBoards(html: string): string[] {
  const $ = cheerio.load(html)
  const rows: string[] = []
  $('div[id^="board_"]').each((_i, board) => {
    const $board = $(board)
    const name = collapseText($board.find('.info a.subject').first().text())
    if (!name) return
    const detail = collapseText($board.find('.board_description, .lastpost').text())
    rows.push(detail.length > 0 ? `${name}: ${detail}` : name)
  })
  return rows
}

export async function runEqlWikiForum(deps: AdapterDeps): Promise<void> {
  if (deps.signal.aborted || deps.terms.length === 0) return
  const res = await budgetGet(deps, FORUM_INDEX_URL)
  if (!res) return
  const matched = parseForumBoards(res.text)
    .filter((row) => termsHit(row, deps.terms))
    .slice(0, MAX_LISTED_ROWS)
  if (matched.length === 0) return
  emit(deps, [
    makeEvidence({
      kind: 'notes',
      title: 'EQL Wiki Forum boards',
      text: `Forum activity matching the question (community discussion, not authority): ${matched.join('; ')}`,
      attribution: 'eqlwiki.com/bb (forum index)',
      date: null,
      url: FORUM_INDEX_URL
    })
  ])
}

// ---- the official patch notes ------------------------------------------------------------------

export interface NewsRow {
  title: string
  pageName: string
  date: string | null
  /** True when the post's subtypeArray names eqlegends: an official EQL post. */
  official: boolean
}

const NEWS_MARKER = 'window.EQL.News.articles'

/** Index of the array's closing bracket, string-aware and escape-aware, or -1. */
function balanceArray(html: string, open: number): number {
  let depth = 0
  let inString = false
  let quote = ''
  let escaped = false
  for (let i = open; i < html.length; i++) {
    const c = html[i]
    if (inString) {
      if (escaped) escaped = false
      else if (c === '\\') escaped = true
      else if (c === quote) inString = false
      continue
    }
    if (c === '"' || c === "'") {
      inString = true
      quote = c
      continue
    }
    if (c === '[') depth++
    else if (c === ']') {
      depth--
      if (depth === 0) return i
    }
  }
  return -1
}

/** One news row, or null when the entry carries no title or no page name. */
function toNewsRow(value: unknown): NewsRow | null {
  const row = asRecord(value)
  const title = asString(row?.title)
  const pageName = asString(row?.pageName)
  if (title === null || pageName === null) return null
  const subtypes = asArray(row?.subtypeArray) ?? []
  const official = subtypes.some((subtype) => asString(subtype) === 'eqlegends')
  const date = isoDateFromEpoch(asString(row?.start_date_epoch) ?? undefined)
  return { title, pageName, date, official }
}

/** The article rows the news index embeds, or [] when it carries no readable array. */
export function parseNewsIndex(html: string): NewsRow[] {
  const at = html.indexOf(NEWS_MARKER)
  if (at < 0) return []
  const open = html.indexOf('[', at)
  if (open < 0) return []
  const close = balanceArray(html, open)
  if (close < 0) return []
  const list = asArray(parseJson(html.slice(open, close + 1)))
  if (list === null) return []
  const rows: NewsRow[] = []
  for (const item of list) {
    const row = toNewsRow(item)
    if (row === null) continue
    rows.push(row)
  }
  return rows
}

export async function runOfficialNews(deps: AdapterDeps): Promise<void> {
  if (deps.signal.aborted || deps.terms.length === 0) return
  const res = await budgetGet(deps, NEWS_INDEX_URL)
  if (!res) return
  const match = parseNewsIndex(res.text)
    .filter((row) => row.official && termsHit(row.title, deps.terms))
    .slice(0, 1)[0]
  if (!match) return
  const url = newsArticleUrl(match.pageName)
  if (url === null || deps.signal.aborted) return
  const article = await budgetGet(deps, url)
  if (!article) return
  const $ = cheerio.load(article.text)
  const body = collapseText($('.news-article-body').first().text())
  if (body.length === 0) return
  emit(deps, [
    makeEvidence({
      kind: 'history',
      title: match.title,
      text: body,
      attribution: 'everquestlegends.com official patch notes',
      date: match.date,
      url
    })
  ])
}