import { useEffect, useRef, useState, type JSX } from 'react'
import { Alert, Box, Button, MenuItem, Paper, Select, Stack, TextField, Typography } from '@mui/material'
import { alpha } from '@mui/material/styles'
import SendIcon from '@mui/icons-material/Send'
import { ORACLE_KINDS, type OracleScope } from '@shared/oracle'
import type { OracleChatMessage, OracleConversation } from '@shared/oracleChat'
import { scopeLabels, quietPillSx } from './oracleUi'
import { MessageList } from './ChatMessage'
import { ModelPicker } from './ModelPicker'
import { ThreadTracker, TRACKER_GUTTER } from './ThreadTracker'

export interface OracleChatProps {
  conversation: OracleConversation | null
  scope: OracleScope
  onScopeChange: (scope: OracleScope) => void
  busy: boolean
  pending: string | null
  error: string
  onError: (message: string) => void
  onSend: (text: string) => Promise<boolean>
  onCancel: () => void
  onManageModels: () => void
}

/**
 * The chat pane: the thread title on top, the message column in the middle, and ONE composer box
 * pinned to the bottom (owner, 2026-12-17 - "clean and combined in one box", the way the Hermes
 * app does it): the borderless question input on top, and inside the same rounded container the
 * search-scope picker, the model picker (manage-models lives at the bottom of its dropdown), and
 * the send button beneath. Everything arrives from OracleView's useOracleChat - this component owns
 * only the draft, the one piece of pure typing state - so the sidebar list and this pane never
 * drift apart.
 *
 * The thread, its title and the composer share ONE centered content column (owner alignment
 * review, 2026-12-17 - "cleaner if the bottom text box aligns with the text above"): every edge -
 * title, message text, citations and the composer box - lines up on the same two margins. The
 * thread tracker reserves a fixed 22px gutter (TRACKER_GUTTER) that the composer and the error
 * banner reserve with it, so content aligns with the CONVERSATION, never with the bars at the
 * edge (owner, 2026-12-17: "see how the text box lines up with the bars - NOT the conversation";
 * the Hermes app aligns the text box with the conversation). The message list carries no native
 * scrollbar - the tracker is its scroll UI - so text, composer and tracker are the only lines on
 * that side. User bubbles keep their right-aligned chat convention inside the column.
 *
 * The question being answered is echoed as a user bubble the moment it is submitted (critic,
 * 2026-12-17), so the thread always shows what was asked; when the turn commits, main's copy of
 * the thread already contains the question and the echo is replaced in the same render. A failed
 * send restores the draft only while the composer is still empty, never over text typed meanwhile.
 */
export function OracleChat({ conversation, scope, onScopeChange, busy, pending, error, onError, onSend, onCancel, onManageModels }: OracleChatProps): JSX.Element {
  const [draft, setDraft] = useState('')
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
    const ok = await onSend(text)
    // Restore the failed question only into an empty composer - text typed during the attempt wins.
    if (!ok) setDraft(prev => (prev.trim() ? prev : text))
  }
  const messages: OracleChatMessage[] = pending
    ? [...(conversation?.messages ?? []), { id: 'pending-question', role: 'user', text: pending, citations: [], createdAt: Date.now() }]
    : conversation?.messages ?? []
  return <Stack direction="column" spacing={1} sx={{ flex: 1, minHeight: 0 }} data-testid="oracle-chat">
    <Box aria-live="polite" sx={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' }}>{announcement}</Box>
    {/* ONE content column: title, thread and composer share the same centered edges - the whole
        pane reads as one document, the way the Hermes app's conversation does. */}
    <Stack direction="column" spacing={1} sx={{ flex: 1, minHeight: 0, width: '100%', maxWidth: 1200, mx: 'auto' }}>
      {conversation && <Typography variant="body2" color="text.secondary" noWrap sx={{ maxWidth: 320 }}>{conversation.title}</Typography>}
      <Stack direction="row" spacing={0.5} sx={{ flex: 1, minHeight: 0 }}>
        <MessageList messages={messages} busy={busy} onCancel={onCancel} onOpenError={onError} listRef={listRef} />
        <ThreadTracker listRef={listRef} messages={messages} />
      </Stack>
      {error && <Alert severity="error" onClose={() => onError('')} sx={{ mr: `${TRACKER_GUTTER}px` }}>{error}</Alert>}
      {/* ONE composer box: the input on top, every control beneath it in the same rounded surface -
          no detached button, no separate picker strip (owner's review of the live app, 2026-12-17). */}
      <Paper variant="outlined" sx={{
        borderRadius: 2, px: 1.5, py: 1, mr: `${TRACKER_GUTTER}px`,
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
        <TextField multiline minRows={1} maxRows={6} fullWidth variant="standard"
          placeholder="Ask EQ Oracle…" value={draft}
          onChange={e => setDraft(e.target.value)}
          sx={{
            '& .MuiInput-underline:before': { borderBottom: 'none' },
            '& .MuiInput-underline:after': { borderBottom: 'none' },
            '& .MuiInput-underline:hover:not(.Mui-disabled):before': { borderBottom: 'none' },
            '& input::placeholder': { color: 'text.secondary', opacity: 1 }
          }}
          slotProps={{ htmlInput: { maxLength: 4000, 'data-testid': 'oracle-chat-input', 'aria-label': 'Ask EQ Oracle a question' } }}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void submit() } }} />
        {busy && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.25 }}>An answer is in progress - sending resumes when it lands.</Typography>}
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.5 }} useFlexGap>
          <Select size="small" value={scope} onChange={e => onScopeChange(e.target.value as OracleScope)} disabled={busy}
            inputProps={{ 'aria-label': 'Search in' }} data-testid="oracle-scope-select" sx={{ minWidth: 150, ...quietPillSx }}>
            {ORACLE_KINDS.map(k => <MenuItem key={k} value={k}>{scopeLabels[k]}</MenuItem>)}
          </Select>
          <Box sx={{ flex: 1 }} />
          <ModelPicker onManageModels={onManageModels} />
          <Button variant="contained" onClick={() => void submit()} disabled={busy || !draft.trim()} aria-label="Send"
            data-testid="oracle-chat-send"
            sx={{ minWidth: 0, width: 34, height: 34, borderRadius: '50%', p: 0, flexShrink: 0, '&.Mui-disabled': { bgcolor: (theme) => alpha(theme.palette.primary.main, 0.35), color: (theme) => alpha(theme.palette.primary.contrastText, 0.7) } }}>
            <SendIcon fontSize="small" />
          </Button>
        </Stack>
      </Paper>
    </Stack>
  </Stack>
}
