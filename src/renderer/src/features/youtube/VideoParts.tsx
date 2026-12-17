// VideoParts — one YouTube video as the EQL News tab's YouTube filter draws it: a row (thumbnail,
// title, channel, date) and a detail pane (thumbnail, title, channel, date, views, watch link). It
// mirrors ../discordFeeds/MessageParts.tsx so the two read alike in the same list and detail panes.
//
// The testids are the feed's OWN (`youtubefeed-*`) for the same reason MessageParts states them: the
// patch-notes e2e counts `patchnotes-row` and asserts the first child of the list is a website row,
// so a video row must not wear that testid or take that position.
//
// NO UNREAD DOT, on purpose: the YouTube feed carries no read state (the owner's ask was "feed will
// link to video"), so a row is selected-or-not and nothing more. A read horizon can follow the
// Discord streams' useFeedRead pattern later if it is ever wanted — the video id is the stable key.
//
// THUMBNAILS GO THROUGH THE IMAGE CACHE, like every remote image in the app: cachedImageUrl wraps
// the ytimg URL into eqimg://, and main fetches it once into the permanent cache (the renderer's
// CSP deliberately excludes https: from img-src, so a raw https src would be a blank box). i.ytimg.com
// is on main's image allowlist for exactly this.

import { type JSX } from 'react'
import { Box, Chip, Link, ListItemButton, Stack, Typography } from '@mui/material'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import type { YouTubeVideo } from '@shared/youtubeFeeds'
import { formatCalendarDate } from '../../lib/formatDate'
import { cachedImageUrl } from '../../lib/imageUrl'

/** When a video was published, or an honest "date missing". `publishedAt` is epoch ms. */
function when(video: YouTubeVideo): string {
  if (video.publishedAt === null) return 'date missing'
  return formatCalendarDate(new Date(video.publishedAt).toISOString().slice(0, 10))
}

export function VideoRow({
  video,
  selected,
  onPick
}: {
  video: YouTubeVideo
  selected: boolean
  onPick: (v: YouTubeVideo) => void
}): JSX.Element {
  return (
    <ListItemButton
      data-testid="youtubefeed-row"
      data-id={video.id}
      selected={selected}
      onClick={() => onPick(video)}
      sx={{ alignItems: 'center', gap: 1.5, py: 1 }}
    >
      <Box
        component="img"
        src={cachedImageUrl(video.thumbnailUrl)}
        alt=""
        loading="lazy"
        data-testid="youtubefeed-thumb"
        sx={{ width: 80, height: 45, borderRadius: 1, objectFit: 'cover', bgcolor: 'divider', flexShrink: 0 }}
      />
      <Stack spacing={0.4} sx={{ minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
          {video.title}
        </Typography>
        <Stack direction="row" spacing={1} alignItems="center">
          <Chip
            size="small"
            variant="outlined"
            color="primary"
            label={video.channelName}
            data-testid="youtubefeed-channel"
            sx={{ height: 18, fontSize: 10, '& .MuiChip-label': { px: 0.75 } }}
          />
          <Typography variant="caption" color="text.secondary">
            {when(video)}
          </Typography>
        </Stack>
      </Stack>
    </ListItemButton>
  )
}

export function VideoDetail({ video }: { video: YouTubeVideo }): JSX.Element {
  return (
    <Stack spacing={1.5} data-testid="youtubefeed-detail" data-id={video.id}>
      <Box
        component="img"
        src={cachedImageUrl(video.thumbnailUrl)}
        alt={video.title}
        data-testid="youtubefeed-detail-thumb"
        sx={{ width: '100%', maxWidth: 480, aspectRatio: '16 / 9', borderRadius: 1, objectFit: 'cover', bgcolor: 'divider' }}
      />
      <Typography variant="h6" data-testid="youtubefeed-detail-title">
        {video.title}
      </Typography>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap' }}>
        <Chip size="small" variant="outlined" color="primary" label={video.channelName} sx={{ height: 18, fontSize: 10 }} />
        <Typography variant="body2" color="text.secondary">
          {when(video)}
        </Typography>
        {video.views !== null && (
          <Typography variant="body2" color="text.secondary" data-testid="youtubefeed-views">
            {video.views.toLocaleString()} views
          </Typography>
        )}
      </Stack>
      <Link href={video.url} target="_blank" rel="noreferrer" variant="body2" data-testid="youtubefeed-watch">
        Watch on YouTube <OpenInNewIcon sx={{ fontSize: 14, verticalAlign: 'text-bottom' }} />
      </Link>
    </Stack>
  )
}