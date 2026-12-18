// Pure helpers and the approved-source boundary for the research adapters (task D).
// Synthetic only: zero network, and no clock dependence beyond Date.parse of authored stamps.

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  asArray,
  asNumber,
  asRecord,
  asString,
  boundedText,
  buildEvidenceId,
  collapseText,
  dedupeById,
  isoDateFromEpoch,
  isoDateFromTimestamp,
  isoDateFromTouched,
  makeEvidence,
  parseJson,
  queryTerms,
  termsHit,
  urlTerm
} from '../src/main/oracle/research/evidence.ts'
import {
  COMBO_INDEX_URL,
  FORUM_INDEX_URL,
  GUIDE_INDEX_URL,
  LAB1702_ITEMS_URL,
  NEWS_INDEX_URL,
  TOOLS_ZONES_URL,
  WIKI_API,
  WIKI_PAGE_ORIGIN,
  followableGuideUrl,
  isApprovedUrl,
  isBlockedUrl,
  newsArticleUrl,
  wikiDropsUrl,
  wikiPageUrl,
  wikiParseUrl,
  wikiSearchUrl
} from '../src/main/oracle/research/sources.ts'
import {
  MAX_EVIDENCE_TEXT,
  MAX_SEARCH_HITS,
  MAX_TERM_LENGTH,
  MAX_TERMS
} from '../src/main/oracle/research/types.ts'

const TEST_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const RESEARCH_DIR = join(TEST_ROOT, 'src', 'main', 'oracle', 'research')

test('queryTerms: entity words first, stop words gone, deduped, bounded', () => {
  assert.deepEqual(queryTerms({ query: 'how do I find the priest', entity: 'Priest of Discord' }), [
    'priest',
    'discord',
    'find'
  ])
  assert.deepEqual(queryTerms({ query: 'priest priest PRIEST of the' }), ['priest'])
  assert.deepEqual(queryTerms({ query: 'x bb cc' }), ['bb', 'cc'])
  assert.deepEqual(queryTerms({ query: 'the of and' }), [])
  const many = queryTerms({ query: 'alpha beta gamma delta epsilon zeta eta theta iota kappa' })
  assert.equal(many.length, MAX_TERMS)
  assert.equal(many[0], 'alpha')
})

test('urlTerm keeps URL-safe characters only and stays bounded', () => {
  assert.equal(urlTerm("  o'clock (I) v1.2 - x! "), "o'clock (I) v1.2 - x")
  const stripped = urlTerm('<a href="x">y</a>')
  assert.equal(/[<>"]/u.test(stripped), false)
  assert.equal(urlTerm('a'.repeat(200)).length, MAX_TERM_LENGTH)
})

test('buildEvidenceId is stable and unique by kind, url and title', () => {
  const id = buildEvidenceId('client', 'https://eqlwiki.com/X', 'X')
  assert.equal(id, buildEvidenceId('client', 'https://eqlwiki.com/X', 'X'))
  assert.match(id, /^research-client-[0-9a-f]{20}$/)
  const kinds = ['character', 'client', 'history', 'web', 'notes'] as const
  const ids = new Set(kinds.map((kind) => buildEvidenceId(kind, null, 'same title')))
  assert.equal(ids.size, kinds.length)
  assert.notEqual(buildEvidenceId('client', null, 'A'), buildEvidenceId('client', null, 'B'))
  assert.notEqual(
    buildEvidenceId('client', 'https://a.example/', 'A'),
    buildEvidenceId('client', 'https://b.example/', 'A')
  )
})

test('collapseText removes control characters, normalizes en/em dashes, collapses whitespace', () => {
  assert.equal(collapseText('  a\u2014b\u2013c\u0000d   e\t f  '), 'a-b-c d e f')
  assert.equal(collapseText('no change here'), 'no change here')
})

test('boundedText passes short text through and truncates long text with plain dots', () => {
  assert.equal(boundedText('short', 10), 'short')
  const long = boundedText('x'.repeat(100), 10)
  assert.equal(long.length, 10)
  assert.ok(long.endsWith('...'))
  assert.equal(boundedText('x'.repeat(5000)).length, MAX_EVIDENCE_TEXT)
})

test('the three isoDate helpers parse their stated stamp shapes and refuse the rest', () => {
  assert.equal(isoDateFromTimestamp('2026-12-17T12:00:00Z'), '2026-12-17')
  assert.equal(isoDateFromTimestamp('not a date'), null)
  assert.equal(isoDateFromTimestamp(undefined), null)
  assert.equal(isoDateFromEpoch('1765756800'), '2025-12-15')
  assert.equal(isoDateFromEpoch('0'), null)
  assert.equal(isoDateFromEpoch('abc'), null)
  assert.equal(isoDateFromEpoch(undefined), null)
  assert.equal(isoDateFromTouched('20261115120000'), '2026-11-15')
  assert.equal(isoDateFromTouched('20261345'), null)
  assert.equal(isoDateFromTouched('short'), null)
  assert.equal(isoDateFromTouched(undefined), null)
})

test('termsHit is case-insensitive containment and false when there are no terms', () => {
  assert.equal(termsHit('Priest of DISCORD', ['discord']), true)
  assert.equal(termsHit('nothing here', ['discord']), false)
  assert.equal(termsHit('anything at all', []), false)
})

test('makeEvidence builds the record shape: stable id, collapsed and bounded text', () => {
  const record = makeEvidence({
    kind: 'web',
    title: '  A\u2014B  ',
    text: 'x'.repeat(2000),
    attribution: 'test',
    date: null,
    url: 'https://www.lab1702.com/x'
  })
  assert.equal(record.kind, 'web')
  assert.equal(record.title, 'A-B')
  assert.equal(record.text.length, MAX_EVIDENCE_TEXT)
  assert.equal(record.id, buildEvidenceId('web', 'https://www.lab1702.com/x', 'A-B'))
  const untitled = makeEvidence({ kind: 'notes', title: '   ', text: 't', attribution: 'a', date: null, url: null })
  assert.equal(untitled.title, 'Untitled')
})

test('dedupeById keeps the first record per id', () => {
  const first = makeEvidence({ kind: 'web', title: 'T', text: 'first', attribution: 'a', date: null, url: null })
  const second = makeEvidence({ kind: 'web', title: 'T', text: 'second', attribution: 'a', date: null, url: null })
  assert.equal(first.id, second.id)
  const out = dedupeById([first, second, first])
  assert.equal(out.length, 1)
  assert.equal(out[0]?.text, 'first')
})

test('the unknown-to-typed guards narrow only what they claim', () => {
  assert.deepEqual(asRecord({ a: 1 }), { a: 1 })
  assert.equal(asRecord(null), null)
  assert.equal(asRecord([1]), null)
  assert.equal(asRecord('x'), null)
  assert.equal(asString('x'), 'x')
  assert.equal(asString(''), null)
  assert.equal(asString(3), null)
  assert.deepEqual(asArray([1, 2]), [1, 2])
  assert.equal(asArray({}), null)
  assert.equal(asNumber(2), 2)
  assert.equal(asNumber(Number.NaN), null)
  assert.equal(asNumber('2'), null)
  assert.notEqual(parseJson('{"a":1}'), null)
  assert.equal(parseJson('{broken'), null)
})

test('the wiki URL builders state the verified action shapes', () => {
  const parse = new URL(wikiParseUrl('Priest of Discord'))
  assert.ok(wikiParseUrl('Priest of Discord').startsWith(`${WIKI_API}?`))
  assert.equal(parse.searchParams.get('action'), 'parse')
  assert.equal(parse.searchParams.get('page'), 'Priest of Discord')
  assert.equal(parse.searchParams.get('prop'), 'text')
  assert.equal(parse.searchParams.get('formatversion'), '2')
  const search = new URL(wikiSearchUrl('griothegrounds'))
  assert.equal(search.searchParams.get('action'), 'query')
  assert.equal(search.searchParams.get('list'), 'search')
  assert.equal(search.searchParams.get('srsearch'), 'griothegrounds')
  assert.equal(search.searchParams.get('srlimit'), String(MAX_SEARCH_HITS))
})

test('wikiPageUrl maps titles to eqlwiki article paths', () => {
  assert.equal(wikiPageUrl('Priest of Discord'), 'https://eqlwiki.com/Priest_of_Discord')
  assert.equal(wikiPageUrl('Gates of Discord'), `${WIKI_PAGE_ORIGIN}/Gates_of_Discord`)
})

test('wikiDropsUrl never asks for a report share and bounds its rows', () => {
  const npcUrl = wikiDropsUrl({ npc: 'Griothegrounds' }, 10)
  assert.ok(npcUrl.startsWith(WIKI_API))
  assert.equal(new URL(npcUrl).searchParams.get('action'), 'eqldrops')
  assert.equal(new URL(npcUrl).searchParams.get('npc'), 'Griothegrounds')
  assert.equal(new URL(npcUrl).searchParams.get('limit'), '10')
  const itemUrl = wikiDropsUrl({ item: 'Blightfire Boots' }, 5)
  assert.equal(new URL(itemUrl).searchParams.get('item'), 'Blightfire Boots')
  for (const url of [npcUrl, itemUrl]) {
    assert.equal(url.toLowerCase().includes('reportshare'), false)
    assert.equal(url.toLowerCase().includes('chance'), false)
  }
})

test('newsArticleUrl accepts only the slug charset the site itself prints', () => {
  assert.equal(
    newsArticleUrl('griothegrounds-zone-refresh'),
    'https://www.everquestlegends.com/patch-notes/griothegrounds-zone-refresh'
  )
  assert.equal(newsArticleUrl('../escape'), null)
  assert.equal(newsArticleUrl('Has Space'), null)
  assert.equal(newsArticleUrl('UPPER'), null)
  assert.equal(newsArticleUrl('a'.repeat(121)), null)
})

test('followableGuideUrl re-pins guide links to the eqprogression origin and path scope', () => {
  assert.equal(followableGuideUrl('/legends/guide-x', GUIDE_INDEX_URL), 'https://www.eqprogression.com/legends/guide-x')
  assert.equal(
    followableGuideUrl('https://www.eqprogression.com/legends/guide-y', GUIDE_INDEX_URL),
    'https://www.eqprogression.com/legends/guide-y'
  )
  assert.equal(followableGuideUrl('https://www.everquestguides.com/legends/x', GUIDE_INDEX_URL), null)
  assert.equal(followableGuideUrl('https://www.eqprogression.com/zones/x', GUIDE_INDEX_URL), null)
  assert.equal(followableGuideUrl('http://www.eqprogression.com/legends/x', GUIDE_INDEX_URL), null)
  assert.equal(followableGuideUrl('javascript:alert(1)', GUIDE_INDEX_URL), null)
  assert.equal(followableGuideUrl('https://reddit.com/legends/x', GUIDE_INDEX_URL), null)
})

test('isApprovedUrl admits only https on the approved origins', () => {
  for (const url of [WIKI_API, TOOLS_ZONES_URL, GUIDE_INDEX_URL, COMBO_INDEX_URL, LAB1702_ITEMS_URL, FORUM_INDEX_URL, NEWS_INDEX_URL]) {
    assert.equal(isApprovedUrl(url), true, url)
  }
  assert.equal(isApprovedUrl('http://eqlwiki.com/'), false)
  assert.equal(isApprovedUrl('https://eqlwiki.com.evil.example/'), false)
  assert.equal(isApprovedUrl('https://evil.example/'), false)
  assert.equal(isApprovedUrl('not a url'), false)
})

test('isBlockedUrl matches hostnames only: an EQ1 entity name is not a blocked domain', () => {
  assert.equal(isBlockedUrl('https://eqlwiki.com/api.php?action=query&srsearch=Priest%20of%20Discord'), false)
  assert.equal(isBlockedUrl('https://eqlwiki.com/api.php?action=eqldrops&item=Gates+of+Discord'), false)
  assert.equal(isBlockedUrl('https://eqlwiki.com/Gates_of_Discord'), false)
  for (const url of [
    'https://discord.com/widget',
    'https://cdn.discord.com/x',
    'https://discord.gg/invite',
    'https://www.reddit.com/r/EverQuestLegends',
    'https://reddit.com/x',
    'https://ownedcore.com/threads/1',
    'https://www.ownedcore.com/x',
    'https://eq2.fandom.com/wiki/Main_Page',
    'https://everquest2.fandom.com/wiki/Item',
    'https://everquest2.com/'
  ]) {
    assert.equal(isBlockedUrl(url), true, url)
  }
  assert.equal(isBlockedUrl('not a url'), true)
})

test('the research module never fetches directly, never reads a clock or RNG, never types any', () => {
  const files = ['community.ts', 'eqlwiki.ts', 'evidence.ts', 'index.ts', 'pages.ts', 'runtime.ts', 'sources.ts', 'types.ts']
  for (const file of files) {
    const source = readFileSync(join(RESEARCH_DIR, file), 'utf8')
    assert.equal(/\bfetch\s*\(/.test(source), false, `${file}: direct fetch`)
    assert.equal(/Date\.now|Math\.random/.test(source), false, `${file}: clock or RNG`)
    assert.equal(/:\s*any\b|\bas\s+any\b|<any\b/.test(source), false, `${file}: explicit any`)
  }
})