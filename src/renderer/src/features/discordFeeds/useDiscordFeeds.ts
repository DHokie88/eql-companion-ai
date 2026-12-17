// useDiscordFeeds — the bundled EQL Discord channel feeds as the renderer sees them.
// Committed static data: one fetch per mount and NO push channel — the bundle only
// changes when the app is rebuilt, so there is nothing in main to subscribe to.
// `undefined` means not loaded yet; `null` means the bundle is missing or unreadable,
// and every pane says that honestly instead of drawing an empty list.
//
// The read horizon lives in the RENDERER on purpose: the website's read store is main's
// cache keyed by page names it validates, and message ids must never enter it. "Read up
// to here" semantics — opening a post advances the horizon to it, and an older post never
// reappears as unread. A feed with no stored horizon baselines to its newest post on
// first sight, the same way the website's first index is a baseline and not news: a fresh
// install never sees a flood of dots.

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { DiscordFeedMessage, DiscordFeedName, DiscordFeedsBundle } from '@shared/discordFeeds'
import { isAfter, latestMessageId } from '@shared/discordFeeds'

export function useDiscordFeeds(): DiscordFeedsBundle | null | undefined {
  const [feeds, setFeeds] = useState<DiscordFeedsBundle | null | undefined>(undefined)
  useEffect(() => {
    let alive = true
    void window.eq
      .getDiscordFeeds()
      .then((b) => {
        if (alive) setFeeds(b)
      })
      .catch(() => {
        if (alive) setFeeds(null)
      })
    return () => {
      alive = false
    }
  }, [])
  return feeds
}

const readKey = (feed: DiscordFeedName): string => `eq.discordFeeds.read.${feed}`

function loadLastRead(feed: DiscordFeedName): string | null {
  try {
    const v = localStorage.getItem(readKey(feed))
    return v !== null && /^\d{1,20}$/.test(v) ? v : null
  } catch {
    return null
  }
}

function storeLastRead(feed: DiscordFeedName, id: string): void {
  try {
    localStorage.setItem(readKey(feed), id)
  } catch {
    // A pref that cannot be stored is a pref that baselines next time.
  }
}

/** One feed's unread state, and the two ways a post becomes read. */
export function useFeedRead(
  feed: DiscordFeedName,
  messages: readonly DiscordFeedMessage[]
): {
  lastRead: string | null
  unread: number
  /** Opening a post: advance the horizon to it (never backwards). */
  pick: (id: string) => void
  /** "Mark all read": the horizon goes to the newest post. */
  markAll: () => void
  /** Is this post newer than the horizon? Rows draw their dots with this. */
  isUnread: (id: string) => boolean
} {
  const [lastRead, setLastRead] = useState<string | null>(() => loadLastRead(feed))
  // First sight baselines instead of announcing every saved post at once.
  useEffect(() => {
    if (lastRead === null && messages.length > 0) {
      const latest = latestMessageId(messages)
      if (latest !== null) {
        storeLastRead(feed, latest)
        setLastRead(latest)
      }
    }
  }, [feed, lastRead, messages])
  const unread = useMemo(
    // The read horizon is renderer-local (localStorage), so no view main answers can carry
    // this count — ruling 4's own exemption, with its stated reason.
    // eslint-disable-next-line eqc/no-domain-munging -- Discord feeds are committed bundle content, not engine-served rows (owner directive 2026-12-17): because the read horizon is a renderer-local pref main never sees, there is no served view descriptor to carry this count
    () => (lastRead === null ? 0 : messages.reduce((n, m) => (isAfter(m.id, lastRead) ? n + 1 : n), 0)),
    [messages, lastRead]
  )
  const isUnread = useCallback((id: string): boolean => lastRead !== null && isAfter(id, lastRead), [lastRead])
  const pick = useCallback(
    (id: string): void => {
      const cur = loadLastRead(feed)
      if (cur === null) {
        // No horizon yet: baseline to the newest, and the opened post sits inside it.
        const latest = latestMessageId(messages)
        const next = latest !== null && isAfter(latest, id) ? latest : id
        storeLastRead(feed, next)
        setLastRead(next)
        return
      }
      if (isAfter(id, cur)) {
        storeLastRead(feed, id)
        setLastRead(id)
      }
    },
    [feed, messages]
  )
  const markAll = useCallback((): void => {
    const latest = latestMessageId(messages)
    if (latest !== null) {
      storeLastRead(feed, latest)
      setLastRead(latest)
    }
  }, [feed, messages])
  return { lastRead, unread, pick, markAll, isUnread }
}