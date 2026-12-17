// PatchNotesView — the EQL News hub (owner, 2026-12-17): one nav entry for all of the game's news.
// Six filters — All, News, Patch notes, Downtime, Guild, YouTube — over the website's cached posts,
// the official server's and the guild's Discord channels, and the two creators' YouTube feeds.
// Everything still merges into All.
//
// This file is the WIRING. It reads the four sources (usePatchNotes, useDiscordFeeds,
// useYoutubeFeeds, and the read horizons via useNewsReads), builds the list for the current filter
// with the pure decisions in ./newsItems, and hands the result to ./NewsPanes to draw. The filter
// logic, grouping and unread math live in newsItems.ts; the list/detail rendering in NewsPanes.tsx;
// the read horizons in useNewsReads.ts; the rows in noteParts / MessageParts / VideoParts. That
// split is what keeps this file inside the repo's per-function and per-file ceilings — a measured
// law, not taste.
//
// The YouTube feed is pulled by main in the BACKGROUND at launch (src/main/youtubeFeeds) and never
// delays startup; this view only reads the cache and the pushes, so it opens instantly and works
// offline like the rest of the tab.

import { type JSX, useMemo, useState } from 'react'
import { Alert, Button, Stack, Typography } from '@mui/material'
import type { PatchNoteRow, PatchNotesView as View } from '@shared/patchNotes'
import type { DiscordFeedMessage, DiscordFeedName } from '@shared/discordFeeds'
import type { YouTubeVideo } from '@shared/youtubeFeeds'
import { formatAge } from '../../lib/formatDate'
import { loadFilter, loadSelectedNote, rememberFilter, rememberSelectedNote, usePatchNotes, type NewsTabFilter } from './usePatchNotes'
import { useDiscordFeeds } from '../discordFeeds/useDiscordFeeds'
import { useYoutubeFeeds } from '../youtube/useYoutubeFeeds'
import {
  buildItems,
  markAllTargets,
  messageKey,
  noteKey,
  pickItem,
  unreadForFilter,
  videoKey,
  NO_MESSAGES,
  type NewsFeeds
} from './newsItems'
import { useNewsReads } from './useNewsReads'
import { NotesPanes } from './NewsPanes'

/** The four channels' messages, as one record. A module function so the optional-chain branches
 *  are not the component's — this repo measures complexity per function. */
function channelMessagesOf(feeds: ReturnType<typeof useDiscordFeeds>): NewsFeeds {
  const channels = feeds?.channels
  const of = (name: DiscordFeedName): readonly DiscordFeedMessage[] => channels?.[name]?.messages ?? NO_MESSAGES
  return {
    newsAndUpdates: of('newsAndUpdates'),
    serverStatus: of('serverStatus'),
    guildRaids: of('guildRaids'),
    guildNews: of('guildNews')
  }
}

/** The website's three per-section unread counts, or zero when the cache has not answered yet. */
function websiteCounts(view: View | null): { websiteAll: number; websiteNews: number; websiteNotes: number } {
  return {
    websiteAll: view?.lists.all.unread ?? 0,
    websiteNews: view?.lists.news.unread ?? 0,
    websiteNotes: view?.lists.notes.unread ?? 0
  }
}

function statusLine(view: View): string {
  if (view.checking) return 'Checking everquestlegends.com...'
  if (view.lastOkAt === null) return 'Not checked yet'
  return `Checked ${formatAge(view.lastOkAt)}`
}

function Header({ view, unread, onMarkAllRead }: { view: View; unread: number; onMarkAllRead: () => void }): JSX.Element {
  return (
    <Stack direction="row" spacing={1.5} alignItems="center" sx={{ flexWrap: 'nowrap' }}>
      <Stack sx={{ flexGrow: 1, minWidth: 0 }}>
        <Typography variant="h6">EverQuest Legends news and patch notes</Typography>
        <Typography variant="caption" color="text.secondary" data-testid="patchnotes-status">
          {statusLine(view)}
        </Typography>
      </Stack>
      <Button size="small" variant="text" disabled={unread === 0} data-testid="patchnotes-mark-all" onClick={onMarkAllRead}>
        Mark all read
      </Button>
      <Button
        size="small"
        variant="outlined"
        disabled={view.checking || !view.available}
        data-testid="patchnotes-check"
        onClick={() => void window.eq.checkPatchNotes()}
      >
        Check now
      </Button>
    </Stack>
  )
}

function EmptyState({ view }: { view: View }): JSX.Element {
  let text = 'No news or patch notes saved yet. Check now to download them.'
  if (!view.available) text = 'News and patch notes are not available in this build.'
  else if (view.checking) text = 'Downloading the news and patch notes...'
  return (
    <Typography variant="body2" color="text.secondary" data-testid="patchnotes-empty" sx={{ p: 2 }}>
      {text}
    </Typography>
  )
}

/**
 * The tab's body: the panes when there is something to read, the website's empty state when there
 * is not. Its own component so the gating's branches are not the tab's. The panes are worth drawing
 * when the website has rows OR any other source answered at all — a fresh install with an empty
 * cache still has the Discord harvest and the YouTube feed to read.
 */
function NewsBody({ view, hasFeedContent, panes }: { view: View | null; hasFeedContent: boolean; panes: JSX.Element }): JSX.Element {
  if (view !== null && (view.rows.length > 0 || hasFeedContent)) return panes
  if (view !== null) return <EmptyState view={view} />
  return <></>
}

export default function PatchNotesView(): JSX.Element {
  const view = usePatchNotes()
  const feeds = useDiscordFeeds()
  const youtube = useYoutubeFeeds()
  // The four Discord channels as one stable record (memoized on `feeds`) so the list memo and the
  // read hooks key on identities that do not change between renders.
  const channelFeeds = useMemo(() => channelMessagesOf(feeds), [feeds])
  // The video list main built, newest first; a stable reference between pushes.
  const videos = youtube.videos
  const { show, isUnread, markAll, unreadByFeed } = useNewsReads(channelFeeds)

  const [filter, setFilter] = useState<NewsTabFilter>(loadFilter)
  const [selected, setSelected] = useState<string | null>(loadSelectedNote)

  const onFilter = (f: NewsTabFilter): void => {
    setFilter(f)
    rememberFilter(f)
  }

  // The list for the current filter — built by the pure decision in newsItems so the filter's
  // branches are not this component's. The merged All view's order is load-bearing (see newsItems).
  const items = useMemo(() => buildItems(view, filter, channelFeeds, videos), [view, filter, channelFeeds, videos])
  const selectedItem = pickItem(items, selected)
  const unreadOf = (f: NewsTabFilter): number => unreadForFilter({ ...websiteCounts(view), ...unreadByFeed }, f)

  const setSelectedKey = (key: string): void => {
    setSelected(key)
    rememberSelectedNote(key)
  }
  const onPickNote = (row: PatchNoteRow): void => setSelectedKey(noteKey(row))
  const onPickMessage = (feed: DiscordFeedName, message: DiscordFeedMessage): void => {
    setSelectedKey(messageKey(feed, message.id))
    show(feed, message.id)
  }
  const onPickVideo = (video: YouTubeVideo): void => setSelectedKey(videoKey(video.id))

  // The YouTube filter's "Try again" — the refresh IPC's only caller. A launch fetch that failed
  // (the network was not up yet) is retried from here rather than staying empty until next launch.
  const onRetryYoutube = (): void => {
    void window.eq.refreshYoutubeFeeds()
  }

  // "Mark all read" marks what the tab can show: the website cache, always; the Discord horizons
  // of the streams the current filter lists. YouTube carries no read state, so it is never here.
  const onMarkAllRead = (): void => {
    void window.eq.markPatchNoteRead(null)
    for (const feed of markAllTargets(filter)) markAll(feed)
  }

  const hasFeedContent = (feeds !== undefined && feeds !== null) || videos.length > 0

  return (
    <Stack spacing={1.5} sx={{ height: '100%', minHeight: 0 }} data-testid="patchnotes-view">
      {view && <Header view={view} unread={unreadOf(filter)} onMarkAllRead={onMarkAllRead} />}
      {view?.error && (
        <Alert severity="warning" variant="outlined" data-testid="patchnotes-error">
          {view.error}
        </Alert>
      )}
      <NewsBody
        view={view}
        hasFeedContent={hasFeedContent}
        panes={
          <NotesPanes
            filter={filter}
            onFilter={onFilter}
            unreadOf={unreadOf}
            items={items}
            selectedItem={selectedItem}
            onPickNote={onPickNote}
            onPickMessage={onPickMessage}
            onPickVideo={onPickVideo}
            onMessageShown={show}
            isMessageUnread={isUnread}
            youtubeError={youtube.error}
            youtubeLoading={youtube.loading}
            onRetryYoutube={onRetryYoutube}
          />
        }
      />
    </Stack>
  )
}