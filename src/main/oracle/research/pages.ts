/** The approved HTML sources, extracted with cheerio (the repo's existing dependency):
 *  EQ Legends Tools zones, the eqprogression Legends guide index (plus one followed guide
 *  page), the EverQuest Guides combo builder, and lab1702's community-recommended items.
 *
 *  One law governs every adapter here: EVIDENCE ONLY WHEN USEFUL CONTENT WAS EXTRACTED.
 *  A page that never mentions the question contributes nothing (excerptAround returns
 *  null, the adapter emits nothing); a page whose markup cannot be parsed contributes
 *  nothing; raw HTML never reaches a record. Selectors below mirror the pages' real
 *  structure as probed on 2026-12-17, and every miss degrades to silence, not a guess.
 */

import * as cheerio from 'cheerio'
import { MAX_EVIDENCE_TEXT, MAX_LISTED_ROWS } from './types'
import { boundedText, collapseText, makeEvidence, termsHit } from './evidence'
import { budgetGet, emit, type AdapterDeps } from './runtime'
import { COMBO_INDEX_URL, followableGuideUrl, GUIDE_INDEX_URL, LAB1702_ITEMS_URL, TOOLS_ZONES_URL } from './sources'

/** Visible text of an HTML document: scripts, styles, templates and the head removed, so
 *  nothing the page hides from a reader can leak into evidence. */
export function pageText(html: string): string {
  const $ = cheerio.load(html)
  $('script, style, noscript, template, svg, iframe, head, meta, link').remove()
  return collapseText($('body').text())
}

/** Plain text of an HTML fragment (a search snippet carries inline markup). */
export function fragmentText(html: string): string {
  return collapseText(cheerio.load(`<body>${html}</body>`).text())
}

/** The document's own <title>, cleaned, or null. */
export function pageTitle(html: string): string | null {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)
  const text = m ? collapseText(m[1]) : ''
  return text.length > 0 ? text : null
}

/** A bounded window of `text` around the first relevance-term hit, or null when no term
 *  appears at all: a page that never mentions the question contributes nothing. */
export function excerptAround(text: string, terms: readonly string[], max: number = MAX_EVIDENCE_TEXT): string | null {
  const lower = text.toLowerCase()
  let at = -1
  for (const term of terms) {
    const i = lower.indexOf(term)
    if (i >= 0 && (at < 0 || i < at)) at = i
  }
  if (at < 0) return null
  const start = Math.max(0, at - 300)
  return boundedText(text.slice(start, start + max).trim(), max)
}

// ---- EQ Legends Tools zones -------------------------------------------------------------------

export interface ZoneCard {
  name: string
  detail: string
}

/** The zone cards the /zones/ page states: name, then continent, level band and flags.
 *  Real markup (probed 2026-12-17): a.card inside div.zones inside section.level-band,
 *  under a continent div whose .continent-heading holds the h2. */
export function parseZoneCards(html: string): ZoneCard[] {
  const $ = cheerio.load(html)
  const cards: ZoneCard[] = []
  $('section.level-band').each((_i, section) => {
    const $section = $(section)
    const continent = collapseText($section.parent().find('.continent-heading h2').first().text())
    const band = collapseText($section.find('.level-band-heading').text())
    $section.find('a.card').each((_j, card) => {
      const $card = $(card)
      const name = collapseText($card.find('.card-heading strong').first().text())
      if (!name) return
      const rest = collapseText($card.text()).replace(name, '').trim()
      const detail = [continent, band, rest].filter((part) => part.length > 0).join(' - ')
      cards.push({ name, detail })
    })
  })
  return cards
}

export async function runEqlegendstoolsZones(deps: AdapterDeps): Promise<void> {
  if (deps.signal.aborted || deps.terms.length === 0) return
  const res = await budgetGet(deps, TOOLS_ZONES_URL)
  if (!res) return
  const matched = parseZoneCards(res.text)
    .filter((card) => termsHit(`${card.name} ${card.detail}`, deps.terms))
    .slice(0, MAX_LISTED_ROWS)
  if (matched.length === 0) return
  const lines = matched.map((card) => `${card.name}: ${card.detail}`)
  emit(deps, [
    makeEvidence({
      kind: 'web',
      title: 'EQ Legends Tools zone list',
      text: `Zones matching the question: ${lines.join('; ')}`,
      attribution: 'eqlegendstools.com/zones',
      date: null,
      url: TOOLS_ZONES_URL
    })
  ])
}

// ---- EQProgression Legends guides -------------------------------------------------------------

interface GuideLink {
  href: string
  label: string
}

/** The /legends/ guide links the index itself states, re-pinned to the approved origin
 *  and path scope; duplicates collapse, first spelling wins. */
export function parseGuideLinks(html: string, base: string): GuideLink[] {
  const $ = cheerio.load(html)
  const seen = new Set<string>()
  const links: GuideLink[] = []
  $('a[href]').each((_i, anchor) => {
    const href = followableGuideUrl($(anchor).attr('href') ?? '', base)
    if (href === null || seen.has(href)) return
    const label = collapseText($(anchor).text())
    if (!label) return
    seen.add(href)
    links.push({ href, label })
  })
  return links
}

export async function runEqprogressionLegends(deps: AdapterDeps): Promise<void> {
  if (deps.signal.aborted || deps.terms.length === 0) return
  const res = await budgetGet(deps, GUIDE_INDEX_URL)
  if (!res) return
  const matchedLink = parseGuideLinks(res.text, GUIDE_INDEX_URL).find(
    (link) => termsHit(`${link.label} ${link.href}`, deps.terms)
  )
  if (matchedLink && !deps.signal.aborted) {
    const page = await budgetGet(deps, matchedLink.href)
    if (page) {
      const excerpt = excerptAround(pageText(page.text), deps.terms)
      if (excerpt !== null) {
        emit(deps, [
          makeEvidence({
            kind: 'web',
            title: pageTitle(page.text) ?? matchedLink.label,
            text: excerpt,
            attribution: 'eqprogression.com/legends',
            date: null,
            url: matchedLink.href
          })
        ])
        return
      }
    }
  }
  const excerpt = excerptAround(pageText(res.text), deps.terms)
  if (excerpt === null) return
  emit(deps, [
    makeEvidence({
      kind: 'web',
      title: pageTitle(res.text) ?? 'EQProgression Legends index',
      text: excerpt,
      attribution: 'eqprogression.com/legends',
      date: null,
      url: GUIDE_INDEX_URL
    })
  ])
}

// ---- EverQuest Guides combo builder -----------------------------------------------------------

export async function runEverquestguidesCombo(deps: AdapterDeps): Promise<void> {
  if (deps.signal.aborted || deps.terms.length === 0) return
  const res = await budgetGet(deps, COMBO_INDEX_URL)
  if (!res) return
  const excerpt = excerptAround(pageText(res.text), deps.terms)
  if (excerpt === null) return
  emit(deps, [
    makeEvidence({
      kind: 'web',
      title: pageTitle(res.text) ?? 'EQ Legends Combo Builder',
      text: excerpt,
      attribution: 'everquestguides.com/legends',
      date: null,
      url: COMBO_INDEX_URL
    })
  ])
}

// ---- lab1702 community-recommended items ------------------------------------------------------

/** The items table's content rows (header rows carry no td and are skipped): one string
 *  per row, cells joined so the item, its description and how to obtain stay together. */
export function parseItemRows(html: string): string[] {
  const $ = cheerio.load(html)
  const rows: string[] = []
  $('table tr').each((_i, tr) => {
    const $tr = $(tr)
    if ($tr.find('td').length === 0) return
    const cells = $tr
      .find('th, td')
      .map((_j, cell) => collapseText($(cell).text()))
      .get()
      .filter((text) => text.length > 0)
    if (cells.length >= 2) rows.push(cells.join(': '))
  })
  return rows
}

export async function runLab1702Items(deps: AdapterDeps): Promise<void> {
  if (deps.signal.aborted || deps.terms.length === 0) return
  const res = await budgetGet(deps, LAB1702_ITEMS_URL)
  if (!res) return
  const matched = parseItemRows(res.text)
    .filter((row) => termsHit(row, deps.terms))
    .slice(0, MAX_LISTED_ROWS)
  if (matched.length === 0) return
  emit(deps, [
    makeEvidence({
      kind: 'web',
      title: 'lab1702 community-recommended items',
      text: `Items matching the question: ${matched.join('; ')}`,
      attribution: 'lab1702.com',
      date: null,
      url: LAB1702_ITEMS_URL
    })
  ])
}