// useYoutubeFeeds — the EQL YouTube feed as the renderer sees it. Main pulls the two channels'
// public RSS in the BACKGROUND at launch (src/main/youtubeFeeds), so this reads the cached view and
// subscribes to the push: the tab opens instantly on the last fetch's videos, and a fetch landing
// later updates it without a reload. There is deliberately no `null`/"not loaded" state — the view
// always carries its own loading/error, so the pane never has to special-case a missing answer.

import { useEffect, useState } from 'react'
import type { YouTubeFeedsView } from '@shared/youtubeFeeds'

/** The shape before the first answer: loading, empty, no error. The pane says so plainly. */
const PENDING: YouTubeFeedsView = { videos: [], fetchedAt: null, error: null, loading: true }

export function useYoutubeFeeds(): YouTubeFeedsView {
  const [view, setView] = useState<YouTubeFeedsView>(PENDING)
  useEffect(() => {
    let alive = true
    let pushed = false
    const off = window.eq.onYoutubeFeeds((v) => {
      pushed = true
      setView(v)
    })
    void window.eq
      .getYoutubeFeeds()
      .then((v) => {
        // A push that landed first is newer than this answer.
        if (alive && !pushed) setView(v)
      })
      .catch(() => undefined)
    return () => {
      alive = false
      off()
    }
  }, [])
  return view
}