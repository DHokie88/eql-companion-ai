// usePatchNotes — the EverQuest Legends patch notes view, as main holds it, kept current by push.
//
// The tab, the nav badge, the launch notice and the Preferences switch each call this; every one
// is a read of the same main-side state (src/main/patchNotes), so four subscriptions cannot
// disagree. Null until the first answer lands.

import { useEffect, useState } from 'react'
import type { NewsFilter, PatchNotesView } from '@shared/patchNotes'

export function usePatchNotes(): PatchNotesView | null {
  const [view, setView] = useState<PatchNotesView | null>(null)
  useEffect(() => {
    let alive = true
    let pushed = false
    const off = window.eq.onPatchNotes((v) => {
      pushed = true
      setView(v)
    })
    void window.eq
      .getPatchNotes()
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

const SELECTED_KEY = 'eq.patchnotes.selected'

/** The note the tab last showed. A renderer pref, because the tab unmounts on every switch. */
export function loadSelectedNote(): string | null {
  try {
    return localStorage.getItem(SELECTED_KEY)
  } catch {
    return null
  }
}

export function rememberSelectedNote(pageName: string): void {
  try {
    localStorage.setItem(SELECTED_KEY, pageName)
  } catch {
    // A pref that cannot be stored is a pref that defaults next time.
  }
}

const FILTER_KEY = 'eq.patchnotes.filter'

/**
 * The tab's six filters (owner, 2026-12-17): the website's three sections (shared/patchNotes.ts
 * NewsFilter — All, News, Patch notes) plus the three non-website sources that joined the EQL News
 * hub — Downtime (#server-status), Guild (the guild's two channels) and YouTube (the two creators'
 * feeds). The official server's #news-and-updates channel folds into News. These extra filters are
 * RENDERER concepts — bundled channel data and a runtime video feed, not sections of the website
 * cache — so they extend the filter here rather than in the shared module, and the persisted value
 * validates the same way.
 */
export type NewsTabFilter = NewsFilter | 'downtime' | 'guild' | 'youtube'

export function loadFilter(): NewsTabFilter {
  try {
    const v = localStorage.getItem(FILTER_KEY)
    return v === 'news' || v === 'notes' || v === 'downtime' || v === 'guild' || v === 'youtube' ? v : 'all'
  } catch {
    return 'all'
  }
}

export function rememberFilter(filter: NewsTabFilter): void {
  try {
    localStorage.setItem(FILTER_KEY, filter)
  } catch {
    // As above.
  }
}

/** Open the tab on one post: select it and clear a filter that would hide it. */
export function rememberOpenPost(pageName: string): void {
  rememberSelectedNote(pageName)
  rememberFilter('all')
}
