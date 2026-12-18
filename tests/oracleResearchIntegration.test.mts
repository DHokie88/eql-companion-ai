// End-to-end runs of researchEvidence against a scripted fake injected net (task D).
// Zero real network: every answer is synthetic and routed by URL pattern. Covers the
// source visit order, the eqldrops NPC-then-item fallback, metadata enrichment, both
// abort laws, error degradation, the empty-run paths and the run caps.

import test from 'node:test'
import assert from 'node:assert/strict'
import { researchEvidence } from '../src/main/oracle/research/index.ts'
import { GUIDE_INDEX_URL, isApprovedUrl, isBlockedUrl } from '../src/main/oracle/research/sources.ts'
import {
  MAX_EVIDENCE_RECORDS,
  MAX_NET_CALLS,
  type ResearchNet
} from '../src/main/oracle/research/types.ts'

interface Route {
  match: RegExp
  text: string | Error
}

interface Scripted {
  net: ResearchNet
  calls: string[]
  metadataCalls: string[]
}

/** The fake boundary: routes answers by URL pattern, records every call, and lets a
 *  listener fire (abort) at any point. An unrouted URL answers empty: a source that
 *  finds nothing states nothing. A route holding an Error makes the call fail. */
function scriptedNet(routes: readonly Route[], listener?: (key: string) => void): Scripted {
  const calls: string[] = []
  const metadataCalls: string[] = []
  const resolve = (key: string): string => {
    for (const route of routes) {
      if (!route.match.test(key)) continue
      if (route.text instanceof Error) throw route.text
      return route.text
    }
    return ''
  }
  const net: ResearchNet = {
    get: async (url: string, _signal: AbortSignal) => {
      calls.push(url)
      listener?.(url)
      return { url, text: resolve(url) }
    },
    metadata: async (title: string, _signal: AbortSignal) => {
      metadataCalls.push(title)
      const key = `metadata:${title}`
      listener?.(key)
      return resolve(key)
    }
  }
  return { net, calls, metadataCalls }
}

const ENTITY = 'Griothegrounds'
const PLAN = { query: 'what levels are the griothegrounds camps', entity: ENTITY }
const GUIDE_PAGE = 'https://www.eqprogression.com/legends/griothegrounds-zone-guide'

const WIKI_PARSE = JSON.stringify({
  parse: {
    title: ENTITY,
    text: '<div class="mw-parser-output"><p>Griothegrounds is a Kunark outdoor zone for levels 45 to 55, with camp pulls for groups.</p></div>'
  }
})
const WIKI_META = JSON.stringify({
  eqlmetadata: { pages: [{ title: ENTITY, requested: [ENTITY], outOfEra: true, touched: '20261115120000' }] }
})
const DROPS_NPC_EMPTY = JSON.stringify({ eqldrops: { coverage: 'Reports are not distinct kills.', rows: [] } })
const DROPS_NPC_ROWS = JSON.stringify({
  eqldrops: {
    coverage: 'Reports are not distinct kills.',
    rows: [{ zone: 'Kurn', npc: ENTITY, item: 'Blightfire Boots', reports: 12, totalReports: 100, reportShare: 12 }]
  }
})
const DROPS_ITEM_ROWS = JSON.stringify({
  eqldrops: {
    coverage: 'Reports are not distinct kills.',
    rows: [{ zone: 'Kurn', npc: 'a griothegrounds camp mob', item: 'Blightfire Boots', reports: 9, totalReports: 90, reportShare: 10 }]
  }
})
const SEARCH = JSON.stringify({
  query: { search: [{ title: 'Priest of Discord', snippet: 'A <b>Kunark</b> named mob', timestamp: '2026-11-15T12:00:00Z' }] }
})
const ZONES_HTML = '<html><body><div class="continent"><div class="continent-heading"><h2>Kunark</h2></div>' +
  '<section class="level-band"><div class="level-band-heading">Levels 45-55</div>' +
  '<a class="card" href="/zone/griothegrounds"><span class="card-heading"><strong>Griothegrounds</strong></span> outdoor camp zone</a>' +
  '</section></div></body></html>'
const GUIDE_INDEX_HTML = '<html><head><title>Legends Guides</title></head><body>' +
  '<a href="/legends/griothegrounds-zone-guide">Griothegrounds zone guide</a>' +
  '<a href="/legends/class-guide">Class guide</a>' +
  '<a href="https://www.everquestguides.com/legends/x">cross origin</a>' +
  '<a href="https://www.reddit.com/r/everquest">reddit</a>' +
  '</body></html>'
const GUIDE_PAGE_HTML = '<html><head><title>Griothegrounds - Zone Guide</title></head><body><main>' +
  '<p>Griothegrounds is a Kunark outdoor zone for levels 45 to 55. Camp pulls are common.</p>' +
  '</main></body></html>'
const GUIDE_PAGE_EMPTY = '<html><head><title>Guide</title></head><body><p>a guide about unrelated cooking.</p></body></html>'
const COMBO_HTML = '<html><head><title>EQ Legends Combo Builder</title></head><body>' +
  '<p>Sample combos for Griothegrounds camps at levels 45-55.</p></body></html>'
const LAB_HTML = '<html><head><title>Recommended items</title></head><body><table>' +
  '<tr><th>Item</th><th>Source</th><th>How to obtain</th></tr>' +
  '<tr><td>Blightfire Boots</td><td>Griothegrounds</td><td>camp drop</td></tr>' +
  '</table></body></html>'
const FORUM_HTML = '<html><body><div id="board_3" class="board">' +
  '<div class="info"><a class="subject" href="/bb/index.php?topic=3">Griothegrounds farming thread</a></div>' +
  '<div class="board_description">Farming routes and camp pulls for Griothegrounds.</div>' +
  '<div class="lastpost">Last post by camper</div></div></body></html>'
const NEWS_INDEX_HTML = '<html><body><script>window.EQL.News.articles = [' +
  '{"title":"Griothegrounds zone refresh","pageName":"griothegrounds-zone-refresh","start_date_epoch":"1765756800","subtypeArray":["eqlegends"]},' +
  '{"title":"Community griothegrounds notes","pageName":"community","subtypeArray":["eqzera"]}' +
  ']</script></body></html>'
const NEWS_ARTICLE_HTML = '<html><head><title>Griothegrounds zone refresh</title></head><body>' +
  '<article class="news-article-body">The Griothegrounds zone received an official refresh: camp placement updated.</article>' +
  '</body></html>'

const HAPPY_ROUTES: readonly Route[] = [
  { match: /action=parse/, text: WIKI_PARSE },
  { match: /action=eqldrops/, text: DROPS_NPC_ROWS },
  { match: /action=query/, text: SEARCH },
  { match: /eqlwiki\.com\/bb\//, text: FORUM_HTML },
  { match: /eqlegendstools\.com/, text: ZONES_HTML },
  { match: /legends\/griothegrounds-zone-guide/, text: GUIDE_PAGE_HTML },
  { match: /eqprogression\.com\/legends\//, text: GUIDE_INDEX_HTML },
  { match: /everquestguides\.com/, text: COMBO_HTML },
  { match: /lab1702\.com/, text: LAB_HTML },
  { match: /patch-notes$/, text: NEWS_INDEX_HTML },
  { match: /patch-notes\//, text: NEWS_ARTICLE_HTML },
  { match: /^metadata:/, text: WIKI_META }
]

test('a full run visits every source in order and every record is clean, bounded and attributed', async () => {
  const { net, calls, metadataCalls } = scriptedNet(HAPPY_ROUTES)
  const records = await researchEvidence(PLAN, net, new AbortController().signal)
  assert.deepEqual(records.map((r) => r.kind), ['client', 'client', 'web', 'web', 'web', 'web', 'notes', 'history'])
  const page = records[0]!
  assert.equal(page.title, ENTITY)
  assert.ok(page.text.includes('Griothegrounds is a Kunark outdoor zone'))
  assert.equal(page.date, '2026-11-15')
  assert.ok(page.text.includes('out of era (eqlmetadata)'))
  assert.equal(page.url, 'https://eqlwiki.com/Griothegrounds')
  assert.equal(page.attribution, 'eqlwiki.com page')
  const loot = records[1]!
  assert.ok(loot.text.includes('shares of reports, not drop chances'))
  assert.ok(loot.text.includes('Endpoint note: Reports are not distinct kills.'))
  assert.ok(loot.text.includes('Blightfire Boots'))
  assert.ok(records[2]!.text.includes('Kunark'))
  assert.equal(records[3]!.url, GUIDE_PAGE)
  assert.equal(records[3]!.title, 'Griothegrounds - Zone Guide')
  assert.equal(records[7]!.date, '2025-12-15')
  assert.ok(records[7]!.text.includes('official refresh'))
  assert.deepEqual(metadataCalls, [ENTITY])
  assert.equal(new Set(records.map((r) => r.id)).size, records.length)
  assert.ok(records.length <= MAX_EVIDENCE_RECORDS)
  assert.ok(calls.length <= MAX_NET_CALLS)
  for (const url of calls) {
    assert.equal(isApprovedUrl(url), true, url)
    assert.equal(isBlockedUrl(url), false, url)
  }
  for (const record of records) {
    assert.equal(/[<>]/u.test(record.text), false, `raw markup in ${record.id}`)
    assert.ok(record.text.length <= 1200)
    assert.ok(record.attribution.length > 0)
  }
})

test('loot reports fall back from the NPC filter to the item filter, in that order', async () => {
  const { net, calls } = scriptedNet([
    { match: /action=parse/, text: WIKI_PARSE },
    { match: /action=eqldrops&.*npc=/, text: DROPS_NPC_EMPTY },
    { match: /action=eqldrops&.*item=/, text: DROPS_ITEM_ROWS }
  ])
  const getOnly: ResearchNet = { get: net.get }
  const records = await researchEvidence(PLAN, getOnly, new AbortController().signal)
  const loot = records.find((r) => r.attribution === 'eqlwiki.com api.php action=eqldrops')
  assert.ok(loot)
  assert.ok(loot?.text.includes('Blightfire Boots'))
  assert.ok(loot?.text.includes('9 of 90 reports'))
  const npcCall = calls.findIndex((u) => u.includes('action=eqldrops') && u.includes('npc='))
  const itemCall = calls.findIndex((u) => u.includes('action=eqldrops') && u.includes('item='))
  assert.ok(npcCall >= 0 && itemCall > npcCall)
  for (const url of calls) {
    assert.equal(url.toLowerCase().includes('reportshare'), false)
  }
  const page = records.find((r) => r.attribution === 'eqlwiki.com page')
  assert.equal(page?.date, null)
  assert.equal(page?.text.includes('out of era'), false)
})

test('with no entity the wiki adapter searches and emits one client record per useful hit', async () => {
  const { net, calls } = scriptedNet([{ match: /action=query/, text: SEARCH }])
  const records = await researchEvidence(
    { query: 'where is the priest of discord spawn' },
    net,
    new AbortController().signal
  )
  assert.deepEqual(records.map((r) => r.kind), ['client'])
  assert.equal(records[0]?.title, 'Priest of Discord')
  assert.equal(records[0]?.url, 'https://eqlwiki.com/Priest_of_Discord')
  assert.equal(records[0]?.date, '2026-11-15')
  assert.ok(records[0]?.text.includes('A Kunark named mob'))
  assert.equal(calls.some((u) => u.includes('eqldrops')), false)
})

test('an already-aborted signal makes no call and returns empty', async () => {
  const { net, calls } = scriptedNet(HAPPY_ROUTES)
  const controller = new AbortController()
  controller.abort()
  const records = await researchEvidence(PLAN, net, controller.signal)
  assert.deepEqual(records, [])
  assert.equal(calls.length, 0)
})

test('a mid-run abort on the page fetch drops the late answer and stops the visit order', async () => {
  const controller = new AbortController()
  const { net, calls } = scriptedNet(HAPPY_ROUTES, (key) => {
    if (key.includes('action=parse')) controller.abort()
  })
  const records = await researchEvidence(PLAN, net, controller.signal)
  assert.deepEqual(records, [])
  assert.equal(calls.length, 1)
})

test('aborting during the metadata call keeps the bare page record and stops the run', async () => {
  const controller = new AbortController()
  const { net, calls, metadataCalls } = scriptedNet(HAPPY_ROUTES, (key) => {
    if (key.startsWith('metadata:')) controller.abort()
  })
  const records = await researchEvidence(PLAN, net, controller.signal)
  assert.equal(metadataCalls.length, 1)
  assert.equal(calls.length, 1)
  assert.equal(records.length, 1)
  assert.equal(records[0]?.attribution, 'eqlwiki.com page')
  assert.equal(records[0]?.date, null)
  assert.equal(records[0]?.text.includes('out of era'), false)
  assert.equal(calls.some((u) => u.includes('eqldrops')), false)
})

test('a source that fails degrades to absence: the run keeps the evidence it has', async () => {
  const { net } = scriptedNet([
    { match: /action=parse/, text: new Error('wiki parse boom') },
    { match: /action=eqldrops/, text: new Error('drops boom') },
    { match: /^metadata:/, text: new Error('metadata boom') },
    { match: /eqlegendstools\.com/, text: ZONES_HTML }
  ])
  const records = await researchEvidence(PLAN, net, new AbortController().signal)
  assert.equal(records.length, 1)
  assert.equal(records[0]?.kind, 'web')
  assert.ok(records[0]?.text.includes('Griothegrounds'))
})

test('a guide link that matches but a guide page with nothing usable emits no guide record', async () => {
  const { net } = scriptedNet([
    { match: /legends\/griothegrounds-zone-guide/, text: GUIDE_PAGE_EMPTY },
    { match: /eqprogression\.com\/legends\//, text: GUIDE_INDEX_HTML }
  ])
  const records = await researchEvidence(PLAN, net, new AbortController().signal)
  assert.equal(records.some((r) => r.url === GUIDE_PAGE), false)
  for (const record of records) {
    if (record.url !== null && record.url.includes('/legends/')) {
      assert.equal(record.url, GUIDE_INDEX_URL)
    }
  }
})

test('a plan with nothing to search with visits no source and returns empty', async () => {
  const { net, calls } = scriptedNet(HAPPY_ROUTES)
  const records = await researchEvidence({ query: 'how do I do this' }, net, new AbortController().signal)
  assert.deepEqual(records, [])
  assert.equal(calls.length, 0)
})

test('a run where every source states nothing returns empty without error', async () => {
  const { net, calls } = scriptedNet([])
  const records = await researchEvidence(PLAN, net, new AbortController().signal)
  assert.deepEqual(records, [])
  assert.ok(calls.length >= 5)
  assert.ok(calls.length <= MAX_NET_CALLS)
})