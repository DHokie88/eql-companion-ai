// NewsPanes — the EQL News hub's filter bar, list and detail, split out of PatchNotesView so that
// file stays inside its line ceiling. It draws whatever NewsItem list buildItems produced: website
// rows (NoteRow), Discord posts (MessageRow), YouTube videos (VideoRow), each with a group header
// between merged sources, and the matching detail on the right.
//
// The read rules live here because they are per-kind: a website post marks itself read in main's
// store; a Discord post advances its channel's read horizon; a YouTube video has NO read state (the
// owner's ask was "feed will link to video"), so selecting one only selects it. The testids are the
// tab's own (`patchnotes-*`) — the e2e counts `patchnotes-row` and reads the first child, which is
// why buildItems keeps website rows first and the other rows wear their own testids.

import { type JSX, Fragment, useEffect } from 'react'
import { Alert, Button, List, ListSubheader, Paper, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'
import type { PatchNoteRow } from '@shared/patchNotes'
import type { DiscordFeedMessage, DiscordFeedName } from '@shared/discordFeeds'
import type { YouTubeVideo } from '@shared/youtubeFeeds'
import type { NewsTabFilter } from './usePatchNotes'
import { FILTERS, groupHeaderOf, isGroupedFilter, keyOfItem, type NewsItem } from './newsItems'
import { NoteDetail, NoteRow } from './noteParts'
import { MessageDetail, MessageRow } from '../discordFeeds/MessageParts'
import { VideoDetail, VideoRow } from '../youtube/VideoParts'

const LIST_WIDTH = 300

function FilterBar({
  filter,
  onChange,
  unreadOf
}: {
  filter: NewsTabFilter
  onChange: (f: NewsTabFilter) => void
  unreadOf: (f: NewsTabFilter) => number
}): JSX.Element {
  return (
    <ToggleButtonGroup
      exclusive
      size="small"
      value={filter}
      onChange={(_e, v: NewsTabFilter | null) => {
        if (v !== null) onChange(v)
      }}
      data-testid="patchnotes-filter"
      sx={{ alignSelf: 'flex-start', flexWrap: 'wrap' }}
    >
      {FILTERS.map((f) => {
        const unread = unreadOf(f.value)
        return (
          <ToggleButton
            key={f.value}
            value={f.value}
            data-testid={`patchnotes-filter-${f.value}`}
            sx={{ px: 1.5, py: 0.25, textTransform: 'none' }}
          >
            {f.label}
            {unread > 0 ? ` (${String(unread)})` : ''}
          </ToggleButton>
        )
      })}
    </ToggleButtonGroup>
  )
}

function emptyTextFor(filter: NewsTabFilter): string {
  if (filter === 'downtime' || filter === 'guild') return 'No posts saved yet. The next app build refreshes the harvest.'
  return 'Nothing saved in this section yet. Check now to download it.'
}

/**
 * The YouTube filter's honest empty state. The feed is pulled in the background after launch, so
 * "empty" has three faces and each says which one it is: still loading, a fetch that failed (with
 * the way to try again — this is the refresh IPC's only caller), or genuinely no videos yet. A
 * failed launch fetch must never masquerade as a plain "nothing here".
 */
function YoutubeEmptyState({
  error,
  loading,
  onRetry
}: {
  error: string | null
  loading: boolean
  onRetry: () => void
}): JSX.Element {
  if (loading) {
    return (
      <Typography variant="body2" color="text.secondary" data-testid="youtubefeed-loading">
        Loading videos…
      </Typography>
    )
  }
  if (error !== null) {
    return (
      <Stack spacing={1.5} alignItems="flex-start" data-testid="youtubefeed-error">
        <Alert severity="warning" variant="outlined">
          {error}
        </Alert>
        <Button size="small" variant="outlined" onClick={onRetry} data-testid="youtubefeed-retry">
          Try again
        </Button>
      </Stack>
    )
  }
  return (
    <Typography variant="body2" color="text.secondary" data-testid="patchnotes-filter-empty">
      No videos yet - they appear once the background feed fetch completes.
    </Typography>
  )
}

function DetailPane({
  selectedItem,
  filter,
  youtubeError,
  youtubeLoading,
  onRetryYoutube
}: {
  selectedItem: NewsItem | null
  filter: NewsTabFilter
  youtubeError: string | null
  youtubeLoading: boolean
  onRetryYoutube: () => void
}): JSX.Element {
  if (selectedItem !== null) {
    if (selectedItem.kind === 'note') return <NoteDetail row={selectedItem.row} />
    if (selectedItem.kind === 'message') return <MessageDetail feed={selectedItem.feed} message={selectedItem.message} />
    return <VideoDetail video={selectedItem.video} />
  }
  if (filter === 'youtube') return <YoutubeEmptyState error={youtubeError} loading={youtubeLoading} onRetry={onRetryYoutube} />
  return (
    <Typography variant="body2" color="text.secondary" data-testid="patchnotes-filter-empty">
      {emptyTextFor(filter)}
    </Typography>
  )
}

export function NotesPanes({
  filter,
  onFilter,
  unreadOf,
  items,
  selectedItem,
  onPickNote,
  onPickMessage,
  onPickVideo,
  onMessageShown,
  isMessageUnread,
  youtubeError,
  youtubeLoading,
  onRetryYoutube
}: {
  filter: NewsTabFilter
  onFilter: (f: NewsTabFilter) => void
  unreadOf: (f: NewsTabFilter) => number
  items: readonly NewsItem[]
  selectedItem: NewsItem | null
  onPickNote: (row: PatchNoteRow) => void
  onPickMessage: (feed: DiscordFeedName, message: DiscordFeedMessage) => void
  onPickVideo: (video: YouTubeVideo) => void
  onMessageShown: (feed: DiscordFeedName, id: string) => void
  isMessageUnread: (feed: DiscordFeedName, id: string) => boolean
  youtubeError: string | null
  youtubeLoading: boolean
  onRetryYoutube: () => void
}): JSX.Element {
  const grouped = isGroupedFilter(filter)
  const selectedKey = selectedItem === null ? null : keyOfItem(selectedItem)
  // Whatever is on screen has been read — a website post in main's store, a Discord post at its
  // channel's horizon. A YouTube video has no read state, so selecting one changes nothing here.
  useEffect(() => {
    if (selectedItem === null) return
    if (selectedItem.kind === 'note') {
      if (!selectedItem.row.read) void window.eq.markPatchNoteRead(selectedItem.row.pageName)
    } else if (selectedItem.kind === 'message') {
      onMessageShown(selectedItem.feed, selectedItem.message.id)
    }
  }, [selectedItem, onMessageShown])
  return (
    <Stack direction="row" spacing={2} sx={{ flexGrow: 1, minHeight: 0 }}>
      <Stack spacing={1} sx={{ width: LIST_WIDTH, flexShrink: 0, minHeight: 0 }}>
        <FilterBar filter={filter} onChange={onFilter} unreadOf={unreadOf} />
        <Paper variant="outlined" sx={{ flexGrow: 1, minHeight: 0, overflow: 'auto', overscrollBehavior: 'contain' }}>
          <List dense disablePadding data-testid="patchnotes-list">
            {items.map((item, i) => {
              const key = keyOfItem(item)
              const header = grouped ? groupHeaderOf(items, i) : null
              return (
                <Fragment key={key}>
                  {header !== null && (
                    <ListSubheader
                      disableSticky
                      data-testid="patchnotes-group"
                      sx={{ bgcolor: 'background.paper', fontSize: 11, lineHeight: '28px' }}
                    >
                      {header}
                    </ListSubheader>
                  )}
                  {item.kind === 'note' && <NoteRow row={item.row} selected={key === selectedKey} onPick={onPickNote} />}
                  {item.kind === 'message' && (
                    <MessageRow
                      feed={item.feed}
                      message={item.message}
                      unread={isMessageUnread(item.feed, item.message.id)}
                      selected={key === selectedKey}
                      onPick={(m) => onPickMessage(item.feed, m)}
                    />
                  )}
                  {item.kind === 'video' && <VideoRow video={item.video} selected={key === selectedKey} onPick={onPickVideo} />}
                </Fragment>
              )
            })}
          </List>
        </Paper>
      </Stack>
      <Paper variant="outlined" sx={{ flexGrow: 1, minWidth: 0, overflow: 'auto', overscrollBehavior: 'contain', p: 2.5 }}>
        <DetailPane
          selectedItem={selectedItem}
          filter={filter}
          youtubeError={youtubeError}
          youtubeLoading={youtubeLoading}
          onRetryYoutube={onRetryYoutube}
        />
      </Paper>
    </Stack>
  )
}