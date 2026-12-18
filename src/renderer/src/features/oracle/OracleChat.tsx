import { useEffect, useRef, useState, type ClipboardEvent as ReactClipboardEvent, type JSX } from 'react'
import { Alert, Box, Button, IconButton, Paper, Stack, TextField, Typography } from '@mui/material'
import { alpha } from '@mui/material/styles'
import CloseIcon from '@mui/icons-material/Close'
import SendIcon from '@mui/icons-material/Send'
import { MAX_ATTACHMENT_BYTES, type OracleChatAttachment, type OracleChatMessage, type OracleConversation } from '@shared/oracleChat'
import { contentColumnSx, contentEdgeColumnSx } from './oracleUi'
import { MessageList } from './ChatMessage'
import { ModelPicker } from './ModelPicker'
import { ThreadTracker } from './ThreadTracker'

/**
 * The composer's paste-a-screenshot state (owner, 2026-12-17: "lets add just screenshots for now -
 * ability to direct paste them in the chat box - no + needed"). EPHEMERAL: the image serves its
 * turn - the provider sends it multimodally - and the stored thread stays text-only. The paste
 * event carries the image file itself, so no clipboard permission is needed (the renderer's is
 * denied by design); the FIRST image wins. Main guards the data URL with the same allow-listed,
 * size-bounded rules (oracleChatAttachment) - this hook is the convenience, never the guard.
 */
function usePastedScreenshot(onError: (message: string) => void): {
  attachment: OracleChatAttachment | null
  setAttachment: (attachment: OracleChatAttachment | null) => void
  onPaste: (e: ReactClipboardEvent<HTMLDivElement>) => void
} {
  const [attachment, setAttachment] = useState<OracleChatAttachment | null>(null)
  const onPaste = (e: ReactClipboardEvent<HTMLDivElement>): void => {
    const items = Array.from(e.clipboardData?.items ?? [])
    const image = items.find(item => item.kind === 'file' && item.type.startsWith('image/'))
    if (!image) return
    e.preventDefault()
    const file = image.getAsFile()
    if (!file) return
    if (file.size > MAX_ATTACHMENT_BYTES) {
      onError(`That screenshot is over the ${Math.round(MAX_ATTACHMENT_BYTES / (1024 * 1024))}MB limit`)
      return
    }
    const reader = new FileReader()
    // readAsDataURL resolves to a string; the narrowing also keeps no-base-to-string quiet.
    reader.onload = () => setAttachment({ name: file.name.trim() || 'Screenshot', mime: file.type, dataUrl: typeof reader.result === 'string' ? reader.result : '' })
    reader.onerror = () => onError('The screenshot could not be read.')
    reader.readAsDataURL(file)
  }
  return { attachment, setAttachment, onPaste }
}

/** The staged-screenshot chip: thumbnail, name, remove. Its own component so the composer's JSX
 *  stays inside its complexity ceiling. */
function AttachmentChip({ attachment, onRemove }: { attachment: OracleChatAttachment | null; onRemove: () => void }): JSX.Element | null {
  if (!attachment) return null
  return <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.75, minWidth: 0 }} data-testid="oracle-chat-attachment">
    {/* The remove X rides the thumbnail's CORNER - the owner hovered and clicked the image and
        could not find it beside the name (2026-12-17: "I hover and/or click the image I don't see
        the close/delete x to remove it currently"). Always visible, never hover-gated, and where
        every chat app puts it: the corner of the picture itself. */}
    <Box sx={{ position: 'relative', flexShrink: 0 }}>
      <Box component="img" src={attachment.dataUrl} alt="Pasted screenshot"
        sx={{ height: 44, width: 'auto', maxWidth: 180, borderRadius: 1, border: '1px solid', borderColor: 'divider', display: 'block' }} />
      <IconButton onClick={onRemove} aria-label="Remove the pasted screenshot" data-testid="oracle-chat-attachment-remove"
        sx={{ position: 'absolute', top: -8, right: -8, width: 22, height: 22, padding: 0,
          bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider', boxShadow: 2,
          color: 'text.secondary', '&:hover': { color: 'primary.main', bgcolor: 'action.hover' } }}>
        <CloseIcon sx={{ fontSize: 14 }} />
      </IconButton>
    </Box>
    <Typography variant="caption" color="text.secondary" noWrap sx={{ flex: 1, minWidth: 0 }}>{attachment.name}</Typography>
  </Stack>
}

/**
 * The thread plus the in-flight question echo (critic, 2026-12-17): the question being answered
 * shows as a user bubble the moment it is submitted, and when the turn commits main's copy of the
 * thread already contains the question, so the echo is replaced in the same render. Pure, and out
 * of the component so the component's JSX stays inside its complexity ceiling.
 */
function withPendingEcho(conversation: OracleConversation | null, pending: string | null): OracleChatMessage[] {
  const base = conversation?.messages ?? []
  if (!pending) return base
  return [...base, { id: 'pending-question', role: 'user', text: pending, citations: [], createdAt: Date.now() }]
}

export interface OracleChatProps {
  conversation: OracleConversation | null
  busy: boolean
  pending: string | null
  error: string
  onError: (message: string) => void
  onSend: (text: string, attachment?: OracleChatAttachment) => Promise<boolean>
  onCancel: () => void
  onRegenerate: (upTo: number) => void
  onBranch: (upTo: number) => void
  /** Branch confirmation (transient, self-clearing): the fork of the last answer is
   *  content-identical to the current thread, so the pane switch needs a word (owner, 2026-12-17:
   *  "it doesn't take you to that branch, it should"). */
  notice: string
  onClearNotice: () => void
  onManageModels: () => void
}

/**
 * The chat pane: the thread title on top, the message column in the middle, and ONE composer box
 * pinned to the bottom (owner, 2026-12-17 - "clean and combined in one box", then "the input line
 * clean one line centers - like the posted example from hermes"): ONE clean row - the borderless
 * question input takes the center, the model picker (manage-models lives at the bottom of its
 * dropdown) and the send button ride the right. The "who to ask" scope picker lives in the sidebar
 * beside the New chat button. Everything arrives from OracleView's useOracleChat - this component
 * owns only the draft, the one piece of pure typing state - so the sidebar list and this pane never
 * drift apart.
 *
 * The thread, its title and the composer share ONE content geometry (contentColumnSx): every text
 * edge lines up, and the message list spans the FULL pane width inside it so its faint scrollbar
 * sits flush at the window edge while the tracker rides the edge OUTSIDE the text - the Hermes
 * arrangement (owner, 2026-12-17: "See how your scroll bar is on the OUTSIDE of the ticker near
 * window edge? See how the ticker is out there as well? ... little ticks not monster ticks").
 * User bubbles keep their right-aligned chat convention inside the column.
 *
 * The question being answered is echoed as a user bubble the moment it is submitted (critic,
 * 2026-12-17), so the thread always shows what was asked; when the turn commits, main's copy of
 * the thread already contains the question and the echo is replaced in the same render. A failed
 * send restores the draft only while the composer is still empty, never over text typed meanwhile.
 */
export function OracleChat({ conversation, busy, pending, error, onError, onSend, onCancel, onRegenerate, onBranch, notice, onClearNotice, onManageModels }: OracleChatProps): JSX.Element {
  const [draft, setDraft] = useState('')
  // A pasted screenshot rides the NEXT turn; the hook owns the staging (see usePastedScreenshot).
  const { attachment, setAttachment, onPaste } = usePastedScreenshot(onError)
  // Screen-reader announcement for the moment an answer lands, so completion does not have to be
  // read out of the transcript (the repo's aria-live pattern, in a visually hidden region).
  const [announcement, setAnnouncement] = useState('')
  const wasBusy = useRef(false)
  // The message list's element, shared with the ThreadTracker so its ticks and thumb read and move
  // THIS list only (owner feature request, 2026-12-17 - a thread tracker bar like Hermes').
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (wasBusy.current && !busy) setAnnouncement(error ? 'The answer could not be generated.' : 'Answer received.')
    wasBusy.current = busy
  }, [busy, error])
  const submit = async (): Promise<void> => {
    if (busy || !draft.trim()) return
    const text = draft.trim()
    setDraft('')
    const ok = await onSend(text, attachment ?? undefined)
    // The attachment survives a failed send: it is still staged and the chip still shows it. A
    // successful turn clears it - the image served its turn. A failed question returns only into
    // an empty composer - text typed during the attempt wins.
    if (ok) setAttachment(null)
    else setDraft(prev => (prev.trim() ? prev : text))
  }
  const messages = withPendingEcho(conversation, pending)
  return <Stack direction="column" spacing={1} sx={{ flex: 1, minHeight: 0 }} data-testid="oracle-chat">
    <Box aria-live="polite" sx={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' }}>{announcement}</Box>
    {/* ONE content geometry (contentColumnSx) for title, messages and composer: every text edge
        lines up, and the message list spans the FULL pane width inside it so its faint scrollbar
        sits flush at the window edge while the tracker rides the edge OUTSIDE the text. */}
    {conversation && <Box sx={contentColumnSx}>
      <Typography variant="body2" color="text.secondary" noWrap sx={{ maxWidth: 320 }}>{conversation.title}</Typography>
    </Box>}
    <Box sx={{ flex: 1, minHeight: 0, display: 'flex', position: 'relative' }}>
      <MessageList thread={conversation?.id} messages={messages} busy={busy} onCancel={onCancel} onOpenError={onError} onRegenerate={onRegenerate} onBranch={onBranch} listRef={listRef} />
      <ThreadTracker listRef={listRef} messages={messages} />
    </Box>
    {error && <Box sx={contentColumnSx}>
      <Alert severity="error" onClose={() => onError('')}>{error}</Alert>
    </Box>}
    {/* The branch confirmation rides the same slot as the error Alert (error wins when both are
        set), self-clears after five seconds, and is dismissible. */}
    {notice && !error && <Box sx={contentColumnSx}>
      <Alert severity="info" variant="outlined" onClose={onClearNotice} data-testid="oracle-branch-notice">{notice}</Alert>
    </Box>}
      {/* ONE composer box, ONE clean row (owner, 2026-12-17: "I want the input line clean one line
          centers - like the posted example from hermes"): the borderless input takes the center,
          the model picker and send button ride the right, nothing beneath. The scope picker moved
          to the sidebar earlier this round; the reference's + / mic / effort controls have no
          honest EQO equivalent yet and are not faked. */}
      <Paper variant="outlined" onPaste={onPaste} sx={{
        ...contentEdgeColumnSx,
        borderRadius: 2, px: 1.5, py: 1,
        // position: relative makes THIS box the containing block for the gradient hairline below -
        // without it the ::after resolves against oracle-view (absolute + overflow hidden) and gets
        // clipped outside the tab (caught by the live capture, 2026-12-17).
        position: 'relative',
        '&:focus-within': { borderColor: 'primary.main' },
        // The reference app's signature touch: a gradient hairline under the composer that
        // brightens on focus - "active / ready" (owner, 2026-12-17). EQO spends its gold here
        // instead of on loud controls.
        '&::after': {
          content: '""', position: 'absolute', left: 12, right: 12, bottom: -3, height: 2, borderRadius: 2,
          opacity: 0.45, transition: 'opacity 150ms ease',
          background: (theme) => {
            const main = theme.palette.primary.main
            const light = theme.palette.primary.light ?? main
            return `linear-gradient(90deg, transparent, ${alpha(main, 0.6)} 25%, ${light} 50%, ${alpha(main, 0.6)} 75%, transparent)`
          }
        },
        '&:focus-within::after': { opacity: 0.85 }
      }}>
        {busy && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.25 }}>An answer is in progress - sending resumes when it lands.</Typography>}
        <AttachmentChip attachment={attachment} onRemove={() => setAttachment(null)} />
        <Stack direction="row" spacing={1} alignItems="center" useFlexGap>
          <TextField multiline minRows={1} maxRows={6} fullWidth variant="standard"
            placeholder="Ask EQ Oracle…" value={draft}
            onChange={e => setDraft(e.target.value)}
            sx={{
              flex: 1, minWidth: 0,
              '& .MuiInput-underline:before': { borderBottom: 'none' },
              '& .MuiInput-underline:after': { borderBottom: 'none' },
              '& .MuiInput-underline:hover:not(.Mui-disabled):before': { borderBottom: 'none' },
              '& input::placeholder': { color: 'text.secondary', opacity: 1 }
            }}
            slotProps={{ htmlInput: { maxLength: 4000, 'data-testid': 'oracle-chat-input', 'aria-label': 'Ask EQ Oracle a question' } }}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void submit() } }} />
          <ModelPicker onManageModels={onManageModels} />
          <Button variant="contained" onClick={() => void submit()} disabled={busy || !draft.trim()} aria-label="Send"
            data-testid="oracle-chat-send"
            sx={{ minWidth: 0, width: 34, height: 34, borderRadius: '50%', p: 0, flexShrink: 0, '&.Mui-disabled': { bgcolor: (theme) => alpha(theme.palette.primary.main, 0.35), color: (theme) => alpha(theme.palette.primary.contrastText, 0.7) } }}>
            <SendIcon fontSize="small" />
          </Button>
        </Stack>
      </Paper>
  </Stack>
}
