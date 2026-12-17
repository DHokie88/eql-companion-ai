// useNewsReads — the four Discord channels' read horizons for the EQL News hub, as one hook, so
// PatchNotesView stays inside its per-function line ceiling. Split rather than ratchet (JOS-503).
//
// The horizons are the renderer's (useFeedRead, localStorage-keyed by channel); main's read store
// is keyed by website page names and message ids must never enter it. useFeedRead memoizes pick /
// markAll / isUnread with useCallback, so those references are stable across renders. They are
// destructured into named consts HERE so the callbacks below depend on the consts (unambiguous to
// eslint's exhaustive-deps) and are themselves stable — NewsPanes' read effect keys on their
// identity and does not re-run every render.

import { useCallback } from 'react'
import type { DiscordFeedName } from '@shared/discordFeeds'
import { useFeedRead } from '../discordFeeds/useDiscordFeeds'
import type { NewsFeeds } from './newsItems'

export interface NewsReads {
  /** Advance a channel's horizon to a shown or picked post (never backwards). */
  show: (feed: DiscordFeedName, id: string) => void
  /** Is a post unread at its channel's horizon? Rows draw their dots with this. */
  isUnread: (feed: DiscordFeedName, id: string) => boolean
  /** Advance a channel's horizon to its newest post ("Mark all read"). */
  markAll: (feed: DiscordFeedName) => void
  /** The four channels' unread totals, for the filter badges. */
  unreadByFeed: Record<DiscordFeedName, number>
}

export function useNewsReads(feeds: NewsFeeds): NewsReads {
  const nu = useFeedRead('newsAndUpdates', feeds.newsAndUpdates)
  const ss = useFeedRead('serverStatus', feeds.serverStatus)
  const raid = useFeedRead('guildRaids', feeds.guildRaids)
  const gn = useFeedRead('guildNews', feeds.guildNews)
  // The stable per-channel references, named so the callbacks' dependency arrays are unambiguous.
  const { pick: nuPick, isUnread: nuUnread, markAll: nuMarkAll } = nu
  const { pick: ssPick, isUnread: ssUnread, markAll: ssMarkAll } = ss
  const { pick: raidPick, isUnread: raidUnread, markAll: raidMarkAll } = raid
  const { pick: gnPick, isUnread: gnUnread, markAll: gnMarkAll } = gn
  const show = useCallback(
    (feed: DiscordFeedName, id: string): void => {
      ;(feed === 'newsAndUpdates' ? nuPick : feed === 'serverStatus' ? ssPick : feed === 'guildRaids' ? raidPick : gnPick)(id)
    },
    [nuPick, ssPick, raidPick, gnPick]
  )
  const isUnread = useCallback(
    (feed: DiscordFeedName, id: string): boolean =>
      feed === 'newsAndUpdates' ? nuUnread(id) : feed === 'serverStatus' ? ssUnread(id) : feed === 'guildRaids' ? raidUnread(id) : gnUnread(id),
    [nuUnread, ssUnread, raidUnread, gnUnread]
  )
  const markAll = useCallback(
    (feed: DiscordFeedName): void => {
      const mark = feed === 'newsAndUpdates' ? nuMarkAll : feed === 'serverStatus' ? ssMarkAll : feed === 'guildRaids' ? raidMarkAll : gnMarkAll
      mark()
    },
    [nuMarkAll, ssMarkAll, raidMarkAll, gnMarkAll]
  )
  const unreadByFeed: Record<DiscordFeedName, number> = {
    newsAndUpdates: nu.unread,
    serverStatus: ss.unread,
    guildRaids: raid.unread,
    guildNews: gn.unread
  }
  return { show, isUnread, markAll, unreadByFeed }
}