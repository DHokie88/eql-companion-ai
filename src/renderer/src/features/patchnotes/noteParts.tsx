// noteParts.tsx — the WEBSITE rows of the EQL News tab: a post row (title, kind chip, date,
// unread dot) and the selected post's detail (its downloaded body, or the honest states a row
// without one can be in). Split out of PatchNotesView.tsx at the repo's 400-code-line ceiling
// — the same law that moved the content column out of App.tsx (JOS-503): split rather than
// ratchet.
//
// The Discord streams' rows and detail live beside them in ../discordFeeds/MessageParts; the
// tab itself (filters, the merged All list, its state) stays in PatchNotesView.tsx.

import { type JSX, useEffect, useState } from 'react'
import { Box, Chip, Link, ListItemButton, Stack, Typography } from '@mui/material'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import { noteDay, type PatchNoteRow } from '@shared/patchNotes'
import type { PatchNoteArticle, PatchNoteKind } from '@shared/patchNotesParse'
import { formatDate } from '../../lib/formatDate'
import PatchNoteBody from './PatchNoteBody'

// A calendar day pinned to noon UTC by `noteDay`, read back in UTC so no time zone moves it.
const DATE_OPTS: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }

const KIND_CHIP: Readonly<Record<PatchNoteKind, { label: string; color: 'primary' | 'warning' | 'success' }>> = {
  news: { label: 'News', color: 'success' },
  patch: { label: 'Patch', color: 'primary' },
  hotfix: { label: 'Hotfix', color: 'warning' }
}

function KindChip({ row }: { row: PatchNoteRow }): JSX.Element {
  const chip = KIND_CHIP[row.kind]
  return (
    <Chip
      size="small"
      variant="outlined"
      color={chip.color}
      label={chip.label}
      data-testid="patchnotes-kind"
      sx={{ height: 18, fontSize: 10, '& .MuiChip-label': { px: 0.75 } }}
    />
  )
}

function UnreadDot(): JSX.Element {
  return (
    <Box
      data-testid="patchnotes-unread-dot"
      sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: 'primary.main', flexShrink: 0 }}
    />
  )
}

export function NoteRow({ row, selected, onPick }: { row: PatchNoteRow; selected: boolean; onPick: (r: PatchNoteRow) => void }): JSX.Element {
  return (
    <ListItemButton
      data-testid="patchnotes-row"
      data-page={row.pageName}
      data-kind={row.kind}
      data-read={row.read ? 'true' : 'false'}
      selected={selected}
      onClick={() => onPick(row)}
      sx={{ alignItems: 'flex-start', gap: 1, py: 1 }}
    >
      <Box sx={{ width: 8, pt: 0.75 }}>{!row.read && <UnreadDot />}</Box>
      <Stack spacing={0.4} sx={{ minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: row.read ? 400 : 600 }}>
          {row.title}
        </Typography>
        <Stack direction="row" spacing={1} alignItems="center">
          <KindChip row={row} />
          <Typography variant="caption" color="text.secondary">
            {formatDate(noteDay(row.title, row.postedAt), DATE_OPTS)}
          </Typography>
        </Stack>
      </Stack>
    </ListItemButton>
  )
}

/** The selected note's article, re-read when it is first downloaded. */
function useArticle(row: PatchNoteRow | null): PatchNoteArticle | null {
  const [article, setArticle] = useState<PatchNoteArticle | null>(null)
  const pageName = row?.pageName ?? null
  const downloaded = row?.downloaded ?? false
  useEffect(() => {
    let alive = true
    setArticle(null)
    if (pageName === null || !downloaded) return
    void window.eq
      .getPatchNote(pageName)
      .then((a) => {
        if (alive) setArticle(a)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [pageName, downloaded])
  return article
}

function OpenOnSite({ row }: { row: PatchNoteRow }): JSX.Element {
  return (
    <Link href={row.url} target="_blank" rel="noreferrer" variant="body2" data-testid="patchnotes-open-site">
      Open on everquestlegends.com <OpenInNewIcon sx={{ fontSize: 14, verticalAlign: 'text-bottom' }} />
    </Link>
  )
}

function notDownloadedText(row: PatchNoteRow): string {
  if (row.downloaded) return 'Loading...'
  if (row.unreadable) return 'This app could not read this post. Read it on the site; the app will try it again in a few days.'
  return 'Not downloaded yet. It will be on the next check, or read it on the site.'
}

export function NoteDetail({ row }: { row: PatchNoteRow }): JSX.Element {
  const article = useArticle(row)
  return (
    <Stack spacing={1.5} data-testid="patchnotes-detail" data-page={row.pageName}>
      <Stack spacing={0.5}>
        <Typography variant="h6" data-testid="patchnotes-detail-title">
          {row.title}
        </Typography>
        <Stack direction="row" spacing={1} alignItems="center">
          <KindChip row={row} />
          <Typography variant="body2" color="text.secondary">
            {formatDate(noteDay(row.title, row.postedAt), DATE_OPTS)}
          </Typography>
          <OpenOnSite row={row} />
        </Stack>
      </Stack>
      {article?.pictures && (
        <Typography variant="caption" color="text.secondary" data-testid="patchnotes-pictures">
          This post has pictures or video. Open it on everquestlegends.com to see them.
        </Typography>
      )}
      {article ? (
        <PatchNoteBody nodes={article.body} />
      ) : (
        <Typography variant="body2" color="text.secondary" data-testid="patchnotes-not-downloaded">
          {notDownloadedText(row)}
        </Typography>
      )}
    </Stack>
  )
}