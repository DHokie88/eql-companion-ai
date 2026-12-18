// Parse-level tests for the research adapters (task D): synthetic MediaWiki JSON payloads
// (including the HTTP-200 error shapes) and synthetic HTML in the structures the approved
// sources were probed to print. Zero network: every payload is authored here.

import test from 'node:test'
import assert from 'node:assert/strict'
import {
  lootReportText,
  parseDropsResponse,
  parseMetadataResponse,
  parsePageResponse,
  parseSearchResponse,
  renderedPageText
} from '../src/main/oracle/research/eqlwiki.ts'
import { parseForumBoards, parseNewsIndex } from '../src/main/oracle/research/community.ts'
import {
  excerptAround,
  fragmentText,
  pageText,
  pageTitle,
  parseGuideLinks,
  parseItemRows,
  parseZoneCards
} from '../src/main/oracle/research/pages.ts'
import { GUIDE_INDEX_URL } from '../src/main/oracle/research/sources.ts'
import { MAX_DROPS_LISTED, MAX_SEARCH_HITS } from '../src/main/oracle/research/types.ts'

const PAGE_JSON = JSON.stringify({
  parse: {
    title: 'Griothegrounds',
    text: '<div class="mw-parser-output"><p>Griothegrounds is a Kunark outdoor zone.</p></div>'
  }
})

const SEARCH_JSON = JSON.stringify({
  query: {
    search: [
      { title: 'Griothegrounds', snippet: 'Griothegrounds is a <b>Kunark</b> zone', timestamp: '2026-11-15T12:00:00Z' },
      { snippet: 'a row with no title is nothing' },
      { title: 'Griothegrounds Camps', snippet: 'camp pulls' }
    ]
  }
})

const DROPS_JSON = JSON.stringify({
  eqldrops: {
    coverage: 'Reports are not distinct kills and reportShare is not a drop chance.',
    rows: [
      { zone: 'Kurn', npc: 'Griothegrounds', item: 'Blightfire Boots', reports: 12, totalReports: 100, reportShare: 12 },
      { zone: 'Kurn', item: 'a row missing its npc' },
      { zone: 'Kurn', npc: 'X', item: 'Y', reports: 1, totalReports: 2, reportShare: 'half' }
    ]
  }
})

const META_JSON = JSON.stringify({
  eqlmetadata: {
    pages: [
      { title: 'Other', requested: ['Griothegrounds'], outOfEra: true, touched: '20261115120000' },
      { title: 'Unrelated', outOfEra: false, touched: '20260101' }
    ]
  }
})

const ZONES_HTML = `<html><body>
<div class="continent" id="kunark">
  <div class="continent-heading"><h2>Kunark</h2></div>
  <section class="level-band">
    <div class="level-band-heading">Levels 45-55</div>
    <a class="card" href="/zone/griothegrounds"><span class="card-heading"><strong>Griothegrounds</strong></span> outdoor camp zone</a>
    <a class="card" href="/zone/other"><span class="card-heading"><strong>Other Zone</strong></span> filler</a>
  </section>
</div>
</body></html>`

const NEWS_INDEX_HTML = `<html><body><script>
window.EQL.News.articles = [
  {"title":"Griothegrounds zone refresh","pageName":"griothegrounds-zone-refresh","start_date_epoch":"1765756800","subtypeArray":["eqlegends"]},
  {"title":"Community notes","pageName":"community-notes","subtypeArray":["eqzera"]},
  {"title":"Brackets ] in strings","pageName":"brackets","subtypeArray":["eqlegends"],"summary":"contains ] and [ characters and an escaped \\" quote"},
  {"pageName":"no-title"}
]
</script></body></html>`

test('parsePageResponse returns the rendered page and refuses the HTTP-200 error payloads', () => {
  const page = parsePageResponse(PAGE_JSON)
  assert.notEqual(page, null)
  assert.equal(page?.title, 'Griothegrounds')
  assert.ok(page?.html.includes('mw-parser-output'))
  assert.equal(parsePageResponse(JSON.stringify({ error: { code: 'missingtitle', info: 'The page you specified does not exist.' } })), null)
  assert.equal(parsePageResponse(JSON.stringify({ error: { code: 'mustbeposted' } })), null)
  assert.equal(parsePageResponse('not json'), null)
  assert.equal(parsePageResponse(JSON.stringify({ parse: { title: 'X' } })), null)
})

test('renderedPageText keeps article text and strips wiki chrome, scripts and all markup', () => {
  const html = '<div class="mw-parser-output"><script>var x = 1;</script><style>.a{}</style>' +
    '<p>Griothegrounds is a <b>Kunark</b> zone.</p><span class="mw-editsection">[ edit ]</span>' +
    '<div class="catlinks">Categories</div></div>'
  assert.equal(renderedPageText(html), 'Griothegrounds is a Kunark zone.')
  assert.equal(renderedPageText('<div class="mw-parser-output"></div>'), '')
})

test('parseSearchResponse bounds hits, keeps order, and reads error payloads as zero hits', () => {
  const hits = parseSearchResponse(SEARCH_JSON)
  assert.equal(hits.length, 2)
  assert.equal(hits[0]?.title, 'Griothegrounds')
  assert.equal(hits[0]?.snippet, 'Griothegrounds is a <b>Kunark</b> zone')
  assert.equal(hits[0]?.date, '2026-11-15')
  assert.equal(hits[1]?.title, 'Griothegrounds Camps')
  assert.equal(hits[1]?.date, null)
  const many = JSON.stringify({
    query: { search: Array.from({ length: 20 }, (_v, i) => ({ title: `T${String(i)}`, snippet: 's' })) }
  })
  assert.equal(parseSearchResponse(many).length, MAX_SEARCH_HITS)
  assert.deepEqual(parseSearchResponse(JSON.stringify({ error: { code: 'unknown_action' } })), [])
  assert.deepEqual(parseSearchResponse('broken'), [])
})

test('parseDropsResponse keeps whole rows only and carries the coverage caveat verbatim', () => {
  const drops = parseDropsResponse(DROPS_JSON)
  assert.equal(drops.rows.length, 1)
  assert.deepEqual(drops.rows[0], {
    zone: 'Kurn',
    npc: 'Griothegrounds',
    item: 'Blightfire Boots',
    reports: 12,
    totalReports: 100,
    share: 12
  })
  assert.equal(drops.caveat, 'Reports are not distinct kills and reportShare is not a drop chance.')
  const many = JSON.stringify({
    eqldrops: {
      rows: Array.from({ length: 30 }, (_v, i) => ({
        zone: 'z', npc: 'n', item: `i${String(i)}`, reports: 1, totalReports: 2, reportShare: 50
      }))
    }
  })
  assert.equal(parseDropsResponse(many).rows.length, MAX_DROPS_LISTED)
  assert.deepEqual(parseDropsResponse(JSON.stringify({ error: { code: 'x' } })), { rows: [], caveat: null })
  assert.deepEqual(parseDropsResponse('broken'), { rows: [], caveat: null })
})

test('lootReportText phrases shares as shares and never presents them as drop chances', () => {
  const text = lootReportText('Griothegrounds', parseDropsResponse(DROPS_JSON))
  assert.ok(text.includes('shares of reports, not drop chances'))
  assert.ok(text.includes('Blightfire Boots from Griothegrounds in Kurn: 12 of 100 reports, 12% share'))
  assert.ok(text.includes('Endpoint note: Reports are not distinct kills and reportShare is not a drop chance.'))
  const noCaveat = lootReportText('X', { rows: [], caveat: null })
  assert.equal(noCaveat.includes('Endpoint note'), false)
})

test('parseMetadataResponse matches a title or a requested alias and reads era plus touched', () => {
  assert.deepEqual(parseMetadataResponse(META_JSON, 'griothegrounds'), { outOfEra: true, touched: '2026-11-15' })
  assert.deepEqual(parseMetadataResponse(META_JSON, 'Griothegrounds'), { outOfEra: true, touched: '2026-11-15' })
  assert.deepEqual(parseMetadataResponse(META_JSON, 'unrelated'), { outOfEra: false, touched: '2026-01-01' })
  assert.equal(parseMetadataResponse(META_JSON, 'absent'), null)
  assert.equal(parseMetadataResponse(JSON.stringify({ error: { code: 'mustbeposted' } }), 'X'), null)
  assert.equal(parseMetadataResponse('broken', 'X'), null)
  assert.equal(parseMetadataResponse(JSON.stringify({ eqlmetadata: { pages: [] } }), 'X'), null)
})

test('pageText strips hidden document parts, fragmentText strips inline markup, pageTitle reads the title', () => {
  const html = '<html><head><title>  Zones \u2014 EQ Legends Tools </title><style>.x{}</style></head>' +
    '<body><nav>nav</nav> <p>zone text</p><script>evil()</script><template>hidden</template></body></html>'
  assert.equal(pageTitle(html), 'Zones - EQ Legends Tools')
  assert.equal(pageText(html), 'nav zone text')
  assert.equal(fragmentText('<b>Priest</b> of <i>Discord</i>'), 'Priest of Discord')
  assert.equal(pageTitle('<html><body></body></html>'), null)
})

test('excerptAround windows around the first term hit and returns null when no term appears', () => {
  const text = `${'pad '.repeat(100)}griothegrounds is a kunark zone${' tail'.repeat(50)}`
  const excerpt = excerptAround(text, ['griothegrounds'], 400)
  assert.notEqual(excerpt, null)
  assert.ok(excerpt?.includes('griothegrounds is a kunark zone'))
  assert.ok((excerpt?.length ?? 0) <= 400)
  assert.equal(excerptAround('nothing relevant here', ['griothegrounds']), null)
  assert.equal(excerptAround('anything at all', []), null)
})

test('parseZoneCards reads name, continent, band and flags from the zone cards', () => {
  const cards = parseZoneCards(ZONES_HTML)
  assert.equal(cards.length, 2)
  assert.equal(cards[0]?.name, 'Griothegrounds')
  assert.ok(cards[0]?.detail.includes('Kunark'))
  assert.ok(cards[0]?.detail.includes('Levels 45-55'))
  assert.ok(cards[0]?.detail.includes('outdoor camp zone'))
  assert.deepEqual(parseZoneCards('<html><body><p>no cards</p></body></html>'), [])
})

test('parseGuideLinks keeps only same-origin in-scope labelled links, first spelling wins', () => {
  const html = `<html><body>
    <a href="/legends/class-guide">Class guide</a>
    <a href="/legends/griothegrounds-zone-guide">Griothegrounds zone guide</a>
    <a href="https://www.eqprogression.com/legends/class-guide">duplicate href</a>
    <a href="https://www.everquestguides.com/legends/x">cross origin</a>
    <a href="https://www.eqprogression.com/zones/x">off scope</a>
    <a href="https://reddit.com/r/x">reddit</a>
    <a href="/legends/no-label"></a>
  </body></html>`
  assert.deepEqual(parseGuideLinks(html, GUIDE_INDEX_URL), [
    { href: 'https://www.eqprogression.com/legends/class-guide', label: 'Class guide' },
    { href: 'https://www.eqprogression.com/legends/griothegrounds-zone-guide', label: 'Griothegrounds zone guide' }
  ])
})

test('parseItemRows joins content-row cells and skips header and single-cell rows', () => {
  const html = '<html><body><table>' +
    '<tr><th>Item</th><th>Source</th><th>How to obtain</th></tr>' +
    '<tr><td>Blightfire Boots</td><td>Griothegrounds</td><td>camp drop</td></tr>' +
    '<tr><td>Solo cell</td></tr>' +
    '</table></body></html>'
  assert.deepEqual(parseItemRows(html), ['Blightfire Boots: Griothegrounds: camp drop'])
  assert.deepEqual(parseItemRows('<html><body><p>no table</p></body></html>'), [])
})

test('parseForumBoards reads board name, description and last post, and skips subjectless boards', () => {
  const html = `<html><body>
    <div id="board_3" class="board">
      <div class="info"><a class="subject" href="/bb/index.php?topic=3">Griothegrounds farming thread</a></div>
      <div class="board_description">Farming routes and camp pulls for Griothegrounds.</div>
      <div class="lastpost">Last post by camper</div>
    </div>
    <div id="board_9" class="board"><div class="info">no subject anchor here</div></div>
  </body></html>`
  const boards = parseForumBoards(html)
  assert.equal(boards.length, 1)
  // cheerio .text() concatenates the two elements' text with no separator: the record
  // says exactly what the page states, in the page's order.
  assert.equal(
    boards[0],
    'Griothegrounds farming thread: Farming routes and camp pulls for Griothegrounds.Last post by camper'
  )
  assert.deepEqual(parseForumBoards('<html><body></body></html>'), [])
})

test('parseNewsIndex reads the embedded article array string-aware and marks official posts', () => {
  const rows = parseNewsIndex(NEWS_INDEX_HTML)
  assert.equal(rows.length, 3)
  assert.deepEqual(rows[0], {
    title: 'Griothegrounds zone refresh',
    pageName: 'griothegrounds-zone-refresh',
    date: '2025-12-15',
    official: true
  })
  assert.equal(rows[1]?.official, false)
  assert.equal(rows[2]?.title, 'Brackets ] in strings')
  assert.deepEqual(parseNewsIndex('<html><body>no marker here</body></html>'), [])
  assert.deepEqual(parseNewsIndex('window.EQL.News.articles = [broken'), [])
})