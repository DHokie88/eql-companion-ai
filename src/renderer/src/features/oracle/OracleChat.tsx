import { useEffect, useRef, useState, type JSX } from 'react'
import { Alert, Box, Button, MenuItem, Stack, TextField, Typography } from '@mui/material'
import SendIcon from '@mui/icons-material/Send'
import { ORACLE_KINDS, type OracleScope } from '@shared/oracle'
import type { OracleChatMessage, OracleConversation } from '@shared/oracleChat'
import { scopeLabels } from './oracleUi'
import { MessageList } from './ChatMessage'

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
}

/**
 * The chat pane: scope picker and thread title on top, the message column in the middle, the input
 * pinned to the bottom (Enter to send, Shift+Enter for a newline). Everything arrives from
 * OracleView's useOracleChat - this component owns only the draft, the one piece of pure typing
 * state - so the sidebar list and this pane can never drift apart.
 *
 * The question being answered is echoed as a user bubble the moment it is submitted (critic,
 * 2026-12-17), so the thread always shows what was asked; when the turn commits, main's copy of
 * the thread already contains the question and the echo is replaced in the same render. A failed
 * send restores the draft only while the composer is still empty, never over text typed meanwhile.
 */
export function OracleChat({ conversation, scope, onScopeChange, busy, pending, error, onError, onSend, onCancel }: OracleChatProps): JSX.Element {
  const [draft, setDraft] = useState('')
  // Screen-reader announcement for the moment an answer lands, so completion does not have to be
  // read out of the transcript (the repo's aria-live pattern, in a visually hidden region).
  const [announcement, setAnnouncement] = useState('')
  const wasBusy = useRef(false)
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
    <Stack direction="row" spacing={1} alignItems="center">
      <TextField select size="small" label="Search in" value={scope} disabled={busy} onChange={e => onScopeChange(e.target.value as OracleScope)} sx={{ minWidth: 170 }}>
        {ORACLE_KINDS.map(k => <MenuItem key={k} value={k}>{scopeLabels[k]}</MenuItem>)}
      </TextField>
      <Box sx={{ flex: 1 }} />
      {conversation && <Typography variant="body2" color="text.secondary" noWrap sx={{ maxWidth: 260 }}>{conversation.title}</Typography>}
    </Stack>
    <MessageList messages={messages} busy={busy} onCancel={onCancel} onOpenError={onError} />
    {error && <Alert severity="error" onClose={() => onError('')}>{error}</Alert>}
    <Stack direction="row" spacing={1} alignItems="flex-end">
      <TextField multiline minRows={1} maxRows={5} fullWidth placeholder="Ask EQ Oracle… (Enter to send, Shift+Enter for a new line)" value={draft}
        onChange={e => setDraft(e.target.value)}
        helperText={busy ? 'An answer is in progress - sending resumes when it lands.' : ' '}
        slotProps={{ htmlInput: { maxLength: 4000, 'data-testid': 'oracle-chat-input', 'aria-label': 'Ask EQ Oracle a question' } }}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void submit() } }} />
      <Button variant="contained" endIcon={<SendIcon />} disabled={busy || !draft.trim()} onClick={() => void submit()} data-testid="oracle-chat-send">Send</Button>
    </Stack>
  </Stack>
}
