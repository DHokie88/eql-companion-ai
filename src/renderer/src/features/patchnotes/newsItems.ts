// newsItems.ts — the pure decisions of the EQL News hub: what the six filters show, how the
// merged list is ordered and grouped, and what "Mark all read" and the per-filter unread counts
// mean. No React, no DOM — every function here is a plain decision over data the renderer already
// received, so the filter logic is unit-testable (tests/patchNotesFilters.test.mts) and the
// component that draws it stays inside this repo's per-function ceilings.
//
// WHY THE HUB IS SIX FILTERS (owner, 2026-12-17): the EQL News tab is the one nav entry for all of
// the game's news — the website's news and patch notes, the official server's Discord channels
// (#news-and-updates folds into News, #server-status is Downtime, the guild's two channels are
// Guild), and the two creators' YouTube feeds. Everything still merges into All.
//
// THE MERGED ALL LIST KEEPS THE WEBSITE ROWS FIRST, in their own order, with the Discord posts and
// videos following under group headers. That is not only taste: the tab's e2e counts `patchnotes-row`
// elements and asserts the first child of the list is a website row, so message and video rows wear
// their own testids and never take that first-child position.

import type { PatchNoteRow, PatchNotesView as View } from '@shared/patchNotes'
import type { DiscordFeedMessage, DiscordFeedName } from '@shared/discordFeeds'
import type { YouTubeVideo } from '@shared/youtubeFeeds'
import type { NewsTabFilter } from './usePatchNotes'

/** The Discord channels the hub shows. All four of the bundle's channels, by name. */
export type NewsFeed = DiscordFeedName

/** One row of the list: a website post, a Discord post, or a YouTube video. */
export type NewsItem =
  | { kind: 'note'; row: PatchNoteRow }
  | { kind: 'message'; feed: NewsFeed; message: DiscordFeedMessage }
  | { kind: 'video'; video: YouTubeVideo }

/** The four channels' messages, as the hub reads them. Stable empties keep the memos keyed. */
export interface NewsFeeds {
  newsAndUpdates: readonly DiscordFeedMessage[]
  serverStatus: readonly DiscordFeedMessage[]
  guildRaids: readonly DiscordFeedMessage[]
  guildNews: readonly DiscordFeedMessage[]
}

export const NO_MESSAGES: readonly DiscordFeedMessage[] = []
export const NO_ITEMS: readonly NewsItem[] = []
export const NO_VIDEOS: readonly YouTubeVideo[] = []

export const noteKey = (row: PatchNoteRow): string => row.pageName
export const messageKey = (feed: NewsFeed, id: string): string => `msg:${feed}:${id}`
export const videoKey = (id: string): string => `yt:${id}`

export const keyOfItem = (item: NewsItem): string =>
  item.kind === 'note'
    ? noteKey(item.row)
    : item.kind === 'message'
      ? messageKey(item.feed, item.message.id)
      : videoKey(item.video.id)

/** Which item is on screen: the remembered one if the list shows it, else the newest shown. */
export function pickItem(items: readonly NewsItem[], selected: string | null): NewsItem | null {
  return items.find((item) => keyOfItem(item) === selected) ?? items[0] ?? null
}

const asNote = (row: PatchNoteRow): NewsItem => ({ kind: 'note', row })
const asMessage = (feed: NewsFeed, message: DiscordFeedMessage): NewsItem => ({ kind: 'message', feed, message })
const asVideo = (video: YouTubeVideo): NewsItem => ({ kind: 'video', video })

const messagesOf = (feed: NewsFeed, list: readonly DiscordFeedMessage[]): NewsItem[] =>
  list.map((message): NewsItem => asMessage(feed, message))

/**
 * The list for the current filter. The merged All view's ORDER is load-bearing (see the header
 * note). A module function so the filter's branches are not the component's — this repo measures
 * complexity per function.
 */
export function buildItems(
  view: View | null,
  filter: NewsTabFilter,
  feeds: NewsFeeds,
  videos: readonly YouTubeVideo[]
): readonly NewsItem[] {
  if (view === null) return NO_ITEMS
  switch (filter) {
    case 'all':
      return [
        ...view.lists.all.rows.map(asNote),
        ...messagesOf('newsAndUpdates', feeds.newsAndUpdates),
        ...messagesOf('serverStatus', feeds.serverStatus),
        ...messagesOf('guildRaids', feeds.guildRaids),
        ...messagesOf('guildNews', feeds.guildNews),
        ...videos.map(asVideo)
      ]
    case 'news':
      return [...view.lists.news.rows.map(asNote), ...messagesOf('newsAndUpdates', feeds.newsAndUpdates)]
    case 'notes':
      return view.lists.notes.rows.map(asNote)
    case 'downtime':
      return messagesOf('serverStatus', feeds.serverStatus)
    case 'guild':
      return [...messagesOf('guildRaids', feeds.guildRaids), ...messagesOf('guildNews', feeds.guildNews)]
    case 'youtube':
      return videos.map(asVideo)
  }
}

/** Which filters draw more than one source, and so get a group header between the sources. */
export function isGroupedFilter(filter: NewsTabFilter): boolean {
  return filter === 'all' || filter === 'news' || filter === 'guild'
}

/** The group a row opens: its channel for a Discord post, 'youtube' for a video, null for a website post. */
function groupKeyOf(item: NewsItem): string | null {
  if (item.kind === 'message') return item.feed
  if (item.kind === 'video') return 'youtube'
  return null
}

const GROUP_LABEL: Readonly<Record<string, string>> = {
  newsAndUpdates: 'EQL Discord',
  serverStatus: 'Downtime',
  guildRaids: 'Guild Raids',
  guildNews: 'Guild News',
  youtube: 'YouTube'
}

/**
 * The group header a row opens under, or null when it needs none. Only grouped filters draw
 * headers, and a website row never gets one (it would take the first-child position the tab's e2e
 * reads). A header appears at the first row of each group and nowhere else.
 */
export function groupHeaderOf(items: readonly NewsItem[], index: number): string | null {
  const item = items[index]
  if (item === undefined) return null
  const key = groupKeyOf(item)
  if (key === null) return null
  const prev = index > 0 ? items[index - 1] : null
  const prevKey = prev === null ? null : groupKeyOf(prev)
  if (prevKey === key) return null
  return GROUP_LABEL[key] ?? null
}

/** The Discord horizons "Mark all read" moves for the current filter. */
export function markAllTargets(filter: NewsTabFilter): readonly NewsFeed[] {
  switch (filter) {
    case 'all':
      return ['newsAndUpdates', 'serverStatus', 'guildRaids', 'guildNews']
    case 'news':
      return ['newsAndUpdates']
    case 'downtime':
      return ['serverStatus']
    case 'guild':
      return ['guildRaids', 'guildNews']
    default:
      return []
  }
}

/** The per-source unread counts a filter's badge sums. Website counts are main's; the rest are the renderer's read horizons. */
export interface UnreadCounts {
  websiteAll: number
  websiteNews: number
  websiteNotes: number
  newsAndUpdates: number
  serverStatus: number
  guildRaids: number
  guildNews: number
}

/**
 * The unread count a filter's badge shows. YouTube carries no read state (the owner's ask was
 * "feed will link to video"), so its badge is always 0.
 */
export function unreadForFilter(counts: UnreadCounts, filter: NewsTabFilter): number {
  switch (filter) {
    case 'all':
      return counts.websiteAll + counts.newsAndUpdates + counts.serverStatus + counts.guildRaids + counts.guildNews
    case 'news':
      return counts.websiteNews + counts.newsAndUpdates
    case 'notes':
      return counts.websiteNotes
    case 'downtime':
      return counts.serverStatus
    case 'guild':
      return counts.guildRaids + counts.guildNews
    case 'youtube':
      return 0
  }
}

/** The six filters, in the owner's order (2026-12-17): All - News - Patch notes - Downtime - Guild - YouTube. */
export const FILTERS: readonly { value: NewsTabFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'news', label: 'News' },
  { value: 'notes', label: 'Patch notes' },
  { value: 'downtime', label: 'Downtime' },
  { value: 'guild', label: 'Guild' },
  { value: 'youtube', label: 'YouTube' }
]