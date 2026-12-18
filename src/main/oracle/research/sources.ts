/** The approved source table: every URL D can name, built from constants only.
 *
 *  BLOCKED by ruling and absent here by construction: Reddit, Ownedcore, Discord, EQ2 and
 *  every other non-approved domain. Nothing in this module takes a URL from a page or a
 *  user; the one exception is a guide link FOLLOWED from the eqprogression index, which
 *  `followableGuideUrl` re-pins to the same origin and path scope before it is allowed.
 *
 *  URL shapes verified against the live sites on 2026-12-17 (one polite request each):
 *    - eqlwiki.com/api.php actions parse / query+search / eqldrops; eqlmetadata is the
 *      POST-only action EQO's metadata seam owns (a GET answers mustbeposted).
 *    - eqlegendstools.com/zones/ lists zone cards; eqprogression.com/legends/ is the guide
 *      index; everquestguides.com/legends/ is the combo builder; lab1702.com carries the
 *      community-recommended items page; eqlwiki.com/bb/ is the SMF forum;
 *      everquestlegends.com/patch-notes embeds window.EQL.News.articles in its index.
 */

import { MAX_SEARCH_HITS } from './types'

export const WIKI_API = 'https://eqlwiki.com/api.php'
export const WIKI_PAGE_ORIGIN = 'https://eqlwiki.com'
export const TOOLS_ZONES_URL = 'https://eqlegendstools.com/zones/'
export const GUIDE_INDEX_URL = 'https://www.eqprogression.com/legends/'
export const COMBO_INDEX_URL = 'https://www.everquestguides.com/legends/'
export const LAB1702_ITEMS_URL = 'https://www.lab1702.com/eqlegends-recommended-items.html'
export const FORUM_INDEX_URL = 'https://eqlwiki.com/bb/'
export const NEWS_INDEX_URL = 'https://www.everquestlegends.com/patch-notes'

const GUIDE_ORIGIN = 'https://www.eqprogression.com'
const NEWS_ORIGIN = 'https://www.everquestlegends.com'

/** Origins D may reach. Anything else is refused at the transport seam (runtime.ts). */
const APPROVED_ORIGINS: readonly string[] = [
  WIKI_PAGE_ORIGIN,
  'https://eqlegendstools.com',
  GUIDE_ORIGIN,
  'https://www.everquestguides.com',
  'https://www.lab1702.com',
  NEWS_ORIGIN
]

/** Domains D must never reach. Matched against the PARSED HOSTNAME only, never the query
 *  string: an EQ1 entity like `Priest of Discord` or `Gates of Discord` must not be
 *  blocked by its own name inside an eqlwiki.com request. Checked again at the seam
 *  (runtime.ts): a bug in a builder should not become a scrape. */
const BLOCKED_FRAGMENTS: readonly string[] = ['reddit.', 'ownedcore', 'discord', 'eq2', 'everquest2']

/** MediaWiki page URL: eqlwiki serves articles from the root, never a /wiki/ path
 *  (shared/wiki.ts, verified against the live site). */
export function wikiPageUrl(title: string): string {
  return `${WIKI_PAGE_ORIGIN}/${encodeURIComponent(title.replace(/ /g, '_'))}`
}

/** The action=parse request for one page title: rendered HTML (prop=text), formatversion 2. */
export function wikiParseUrl(title: string): string {
  const q = new URLSearchParams({
    action: 'parse',
    page: title,
    prop: 'text',
    format: 'json',
    formatversion: '2',
    redirects: '1'
  })
  return `${WIKI_API}?${q.toString()}`
}

/** The search request for one term. */
export function wikiSearchUrl(term: string): string {
  const q = new URLSearchParams({
    action: 'query',
    list: 'search',
    srsearch: term,
    srlimit: String(MAX_SEARCH_HITS),
    format: 'json',
    formatversion: '2'
  })
  return `${WIKI_API}?${q.toString()}`
}

/** The eqldrops request for one filter (npc or item), bounded rows. Never carries any
 *  reportShare parameter: a share of reports is not a drop chance, and the request must
 *  not ask for one to be presented as such. */
export function wikiDropsUrl(filter: { npc?: string; item?: string }, limit: number): string {
  const q = new URLSearchParams({ action: 'eqldrops', format: 'json', formatversion: '2' })
  q.set('limit', String(limit))
  if (filter.npc) q.set('npc', filter.npc)
  if (filter.item) q.set('item', filter.item)
  return `${WIKI_API}?${q.toString()}`
}

/** The article page for one news post. pageName is re-validated here: only the slug
 *  charset the site itself prints can build a URL. */
export function newsArticleUrl(pageName: string): string | null {
  if (!/^[a-z0-9-]{1,120}$/.test(pageName)) return null
  return `${NEWS_ORIGIN}/patch-notes/${pageName}`
}

/** A guide link the eqprogression index stated, re-pinned: https, that origin, /legends/
 *  scope. Returns null for anything else, so a poisoned index cannot steer a request
 *  off-source. Relative hrefs resolve against the index. */
export function followableGuideUrl(href: string, base: string): string | null {
  try {
    const u = new URL(href, base)
    if (u.protocol !== 'https:' || u.origin !== GUIDE_ORIGIN) return null
    if (!u.pathname.startsWith('/legends/')) return null
    return u.href
  } catch {
    return null
  }
}

/** True when the URL is https on an approved origin: the seam's first check. */
export function isApprovedUrl(url: string): boolean {
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:') return false
    return APPROVED_ORIGINS.includes(u.origin)
  } catch {
    return false
  }
}

/** True when the URL's hostname names a blocked domain in any spelling the ruling lists.
 *  An unparseable URL names no safe host and is blocked: this is the second gate, and
 *  the first (isApprovedUrl) has already refused it. */
export function isBlockedUrl(url: string): boolean {
  let hostname: string
  try {
    hostname = new URL(url).hostname.toLowerCase()
  } catch {
    return true
  }
  return BLOCKED_FRAGMENTS.some((fragment) => hostname.includes(fragment))
}