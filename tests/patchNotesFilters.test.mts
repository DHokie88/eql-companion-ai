// patchNotesFilters.test.mts — the EQL News hub's pure filter decisions (features/patchnotes/
// newsItems.ts): what each of the six filters shows, how the merged list is ordered and grouped,
// what "Mark all read" targets, and what each filter's unread badge sums. Pure — no React, no DOM
// — so the hub's logic is pinned here without a renderer, the same way newsItems is split from
// PatchNotesView to stay inside the repo's ceilings.
//
// newsItems imports only TYPES from the shared modules and the filter union (all `import type`,
// erased at runtime), so this suite loads it under plain node with no alias resolution.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { PatchNoteRow, PatchNotesView } from '../src/shared/patchNotes'
import type { DiscordFeedMessage } from '../src/shared/discordFeeds'
import type { YouTubeVideo } from '../src/shared/youtubeFeeds'
import {
  buildItems,
  groupHeaderOf,
  isGroupedFilter,
  keyOfItem,
  markAllTargets,
  pickItem,
  unreadForFilter,
  NO_ITEMS,
  type NewsFeeds,
  type NewsItem
} from '../src/renderer/src/features/patchnotes/newsItems'

// ---- fixtures -----------------------------------------------------------------------------------

const note = (pageName: string): PatchNoteRow => ({ pageName, kind: 'news', read: true }) as unknown as PatchNoteRow
const msg = (id: string): DiscordFeedMessage => ({ id }) as unknown as DiscordFeedMessage
const vid = (id: string): YouTubeVideo => ({ id }) as unknown as YouTubeVideo

function viewOf(all: string[], news: string[], notes: string[]): PatchNotesView {
  const list = (names: string[]): { rows: PatchNoteRow[]; unread: number } => ({ rows: names.map(note), unread: names.length })
  return { lists: { all: list(all), news: list(news), notes: list(notes) } } as unknown as PatchNotesView
}

// A website with two posts (one news, one patch note), and all four Discord channels populated.
const VIEW = viewOf(['postA', 'postB'], ['postA'], ['postB'])
const FEEDS: NewsFeeds = {
  newsAndUpdates: [msg('nu1'), msg('nu2')],
  serverStatus: [msg('ss1')],
  guildRaids: [msg('gr1')],
  guildNews: [msg('gn1')]
}
const VIDEOS: YouTubeVideo[] = [vid('v1')]

const kinds = (items: readonly NewsItem[]): string[] => items.map((item) => item.kind)
const keys = (items: readonly NewsItem[]): string[] => items.map(keyOfItem)

// ---- buildItems: what each filter shows ---------------------------------------------------------

test('a null website answer is an empty list, whatever the filter', () => {
  assert.equal(buildItems(null, 'all', FEEDS, VIDEOS), NO_ITEMS)
  assert.equal(buildItems(null, 'youtube', FEEDS, VIDEOS), NO_ITEMS)
})

test('All keeps the website rows FIRST, then the four channels, then the videos', () => {
  // The order is load-bearing: the tab's e2e reads the first child of the list as a website row.
  const items = buildItems(VIEW, 'all', FEEDS, VIDEOS)
  assert.deepEqual(kinds(items), ['note', 'note', 'message', 'message', 'message', 'message', 'message', 'video'])
  assert.deepEqual(keys(items), ['postA', 'postB', 'msg:newsAndUpdates:nu1', 'msg:newsAndUpdates:nu2', 'msg:serverStatus:ss1', 'msg:guildRaids:gr1', 'msg:guildNews:gn1', 'yt:v1'])
})

test('News is the website news section plus the #news-and-updates channel — not patch notes, not the guild', () => {
  const items = buildItems(VIEW, 'news', FEEDS, VIDEOS)
  assert.deepEqual(keys(items), ['postA', 'msg:newsAndUpdates:nu1', 'msg:newsAndUpdates:nu2'])
})

test('Patch notes is the website patch section alone', () => {
  assert.deepEqual(keys(buildItems(VIEW, 'notes', FEEDS, VIDEOS)), ['postB'])
})

test('Downtime is the #server-status channel alone', () => {
  const items = buildItems(VIEW, 'downtime', FEEDS, VIDEOS)
  assert.deepEqual(keys(items), ['msg:serverStatus:ss1'])
  assert.ok(items[0]?.kind === 'message' && items[0].feed === 'serverStatus')
})

test('Guild is the guild’s two channels, raids first then guild news — the owner’s order', () => {
  assert.deepEqual(keys(buildItems(VIEW, 'guild', FEEDS, VIDEOS)), ['msg:guildRaids:gr1', 'msg:guildNews:gn1'])
})

test('YouTube is the video list alone', () => {
  assert.deepEqual(keys(buildItems(VIEW, 'youtube', FEEDS, VIDEOS)), ['yt:v1'])
})

// ---- markAllTargets: what "Mark all read" moves --------------------------------------------------

test('Mark all read targets exactly the channels the current filter lists', () => {
  assert.deepEqual(markAllTargets('all'), ['newsAndUpdates', 'serverStatus', 'guildRaids', 'guildNews'])
  assert.deepEqual(markAllTargets('news'), ['newsAndUpdates'])
  assert.deepEqual(markAllTargets('downtime'), ['serverStatus'])
  assert.deepEqual(markAllTargets('guild'), ['guildRaids', 'guildNews'])
  assert.deepEqual(markAllTargets('notes'), [], 'the website section is marked through main’s store, not a horizon')
  assert.deepEqual(markAllTargets('youtube'), [], 'YouTube carries no read state')
})

// ---- isGroupedFilter: which filters draw group headers -------------------------------------------

test('only the multi-source filters are grouped', () => {
  assert.equal(isGroupedFilter('all'), true)
  assert.equal(isGroupedFilter('news'), true)
  assert.equal(isGroupedFilter('guild'), true)
  assert.equal(isGroupedFilter('notes'), false)
  assert.equal(isGroupedFilter('downtime'), false)
  assert.equal(isGroupedFilter('youtube'), false)
})

// ---- groupHeaderOf: where a group header appears -------------------------------------------------

test('a group header opens at the first row of each source and nowhere else', () => {
  const items: NewsItem[] = [
    { kind: 'note', row: note('postA') },
    { kind: 'message', feed: 'newsAndUpdates', message: msg('nu1') },
    { kind: 'message', feed: 'newsAndUpdates', message: msg('nu2') },
    { kind: 'message', feed: 'serverStatus', message: msg('ss1') },
    { kind: 'video', video: vid('v1') }
  ]
  assert.equal(groupHeaderOf(items, 0), null, 'a website row never gets a header — it would take the first-child position')
  assert.equal(groupHeaderOf(items, 1), 'EQL Discord')
  assert.equal(groupHeaderOf(items, 2), null, 'the same channel continues')
  assert.equal(groupHeaderOf(items, 3), 'Downtime')
  assert.equal(groupHeaderOf(items, 4), 'YouTube')
})

test('the Guild filter groups its two channels under their own headers', () => {
  const items: NewsItem[] = [
    { kind: 'message', feed: 'guildRaids', message: msg('gr1') },
    { kind: 'message', feed: 'guildNews', message: msg('gn1') }
  ]
  assert.equal(groupHeaderOf(items, 0), 'Guild Raids')
  assert.equal(groupHeaderOf(items, 1), 'Guild News')
})

// ---- unreadForFilter: what each badge sums -------------------------------------------------------

test('each filter’s unread badge sums exactly the sources it shows', () => {
  const counts = {
    websiteAll: 10,
    websiteNews: 4,
    websiteNotes: 6,
    newsAndUpdates: 3,
    serverStatus: 2,
    guildRaids: 1,
    guildNews: 0
  }
  assert.equal(unreadForFilter(counts, 'all'), 16)
  assert.equal(unreadForFilter(counts, 'news'), 7)
  assert.equal(unreadForFilter(counts, 'notes'), 6)
  assert.equal(unreadForFilter(counts, 'downtime'), 2)
  assert.equal(unreadForFilter(counts, 'guild'), 1)
  assert.equal(unreadForFilter(counts, 'youtube'), 0, 'YouTube carries no read state, so its badge is always 0')
})

// ---- keyOfItem / pickItem: the row keys and the selected item ------------------------------------

test('every item kind has a distinct key, and pickItem falls back to the newest shown', () => {
  const items: NewsItem[] = [
    { kind: 'note', row: note('postA') },
    { kind: 'message', feed: 'newsAndUpdates', message: msg('nu1') },
    { kind: 'video', video: vid('v1') }
  ]
  assert.deepEqual(keys(items), ['postA', 'msg:newsAndUpdates:nu1', 'yt:v1'])
  assert.equal(keyOfItem(items[2] as NewsItem), 'yt:v1')
  assert.equal(pickItem(items, 'yt:v1'), items[2], 'the remembered item when the list shows it')
  assert.equal(pickItem(items, 'gone'), items[0], 'a key the list no longer has falls back to the newest')
  assert.equal(pickItem([], null), null)
})