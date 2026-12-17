// MessageParts — one Discord post as every Discord-backed surface draws it: the EQL News hub's
// message streams and its Downtime and Guild filters. A row (excerpt, origin chip, date, unread
// dot) and a detail pane (author, full text, attachment links, permalink).
//
// The testids are the stream's OWN (`discordfeed-*`) on purpose. The patch-notes e2e
// counts `patchnotes-row` elements and asserts the first child of the list is a website
// row, so merged message rows must not wear that testid or take that position — a
// message row that looks like a news row is how a filter regression hides.

import { type JSX } from 'react'
import { Box, Chip, Link, ListItemButton, Stack, Typography } from '@mui/material'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import type { DiscordFeedMessage, DiscordFeedName } from '@shared/discordFeeds'
import { formatCalendarDate } from '../../lib/formatDate'

/** The origin chip: what a row is at a glance, in the merged All list and on its own. */
export const FEED_CHIP: Readonly<
  Record<DiscordFeedName, { label: string; color: 'info' | 'secondary' | 'primary' | 'warning' }>
> = {
  newsAndUpdates: { label: 'Discord', color: 'info' },
  serverStatus: { label: 'Downtime', color: 'secondary' },
  // The EQL News hub's Guild filter streams (owner, 2026-12-17): tagged with the feed's own name, as
  // the owner asked — "this feed should be tagged raids ... this feed ... called guild-news".
  guildRaids: { label: 'Raids', color: 'warning' },
  guildNews: { label: 'Guild News', color: 'primary' }
}

/**
 * When a post was made. `date` is the post's UTC calendar day and formatCalendarDate reads
 * it back through the LOCAL constructor, so no zone shifts the day (that file's header
 * states the rule). A post without a readable date says so plainly.
 */
function when(message: DiscordFeedMessage): string {
  return message.date === null ? 'date missing' : formatCalendarDate(message.date)
}

export function FeedChip({ feed }: { feed: DiscordFeedName }): JSX.Element {
  const chip = FEED_CHIP[feed]
  return (
    <Chip
      size="small"
      variant="outlined"
      color={chip.color}
      label={chip.label}
      data-testid="discordfeed-kind"
      sx={{ height: 18, fontSize: 10, '& .MuiChip-label': { px: 0.75 } }}
    />
  )
}

export function MessageRow({
  feed,
  message,
  unread,
  selected,
  onPick
}: {
  feed: DiscordFeedName
  message: DiscordFeedMessage
  unread: boolean
  selected: boolean
  onPick: (message: DiscordFeedMessage) => void
}): JSX.Element {
  const firstLine =
    message.text
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l !== '') ?? ''
  // An empty excerpt falls back to the author, then to a plain label. `??` would keep an
  // empty string, so the emptiness check is written out rather than chained.
  const title = firstLine === '' ? (message.author ?? 'Discord post') : firstLine.slice(0, 120)
  return (
    <ListItemButton
      data-testid="discordfeed-row"
      data-feed={feed}
      data-id={message.id}
      data-unread={unread ? 'true' : 'false'}
      selected={selected}
      onClick={() => onPick(message)}
      sx={{ alignItems: 'flex-start', gap: 1, py: 1 }}
    >
      <Box sx={{ width: 8, pt: 0.75 }}>
        {unread && (
          <Box data-testid="discordfeed-unread-dot" sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: 'primary.main' }} />
        )}
      </Box>
      <Stack spacing={0.4} sx={{ minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: unread ? 600 : 400 }}>
          {title}
        </Typography>
        <Stack direction="row" spacing={1} alignItems="center">
          <FeedChip feed={feed} />
          <Typography variant="caption" color="text.secondary">
            {when(message)}
          </Typography>
        </Stack>
      </Stack>
    </ListItemButton>
  )
}

export function MessageDetail({ feed, message }: { feed: DiscordFeedName; message: DiscordFeedMessage }): JSX.Element {
  return (
    <Stack spacing={1.5} data-testid="discordfeed-detail" data-feed={feed} data-id={message.id}>
      <Stack spacing={0.5}>
        <Typography variant="h6" data-testid="discordfeed-author">
          {message.author ?? 'unknown'}
        </Typography>
        <Stack direction="row" spacing={1} alignItems="center">
          <FeedChip feed={feed} />
          <Typography variant="body2" color="text.secondary">
            {when(message)}
          </Typography>
          <Link href={message.url} target="_blank" rel="noreferrer" variant="body2" data-testid="discordfeed-open-discord">
            Open on Discord <OpenInNewIcon sx={{ fontSize: 14, verticalAlign: 'text-bottom' }} />
          </Link>
        </Stack>
      </Stack>
      {message.text !== '' && (
        <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }} data-testid="discordfeed-text">
          {message.text}
        </Typography>
      )}
      {message.attachments.length > 0 && (
        <Stack spacing={0.5} sx={{ pl: 1.5, borderLeft: 2, borderColor: 'divider' }}>
          {message.attachments.map((a) => (
            <Link key={a.url} href={a.url} target="_blank" rel="noreferrer" variant="body2" data-testid="discordfeed-attachment">
              {a.name}
            </Link>
          ))}
        </Stack>
      )}
      {message.missing.length > 0 && (
        <Typography variant="caption" color="text.secondary" data-testid="discordfeed-missing">
          Incomplete post record: {message.missing.join(', ')} missing from the harvest.
        </Typography>
      )}
    </Stack>
  )
}