import { useState, type JSX } from 'react'
import { Alert, Box, Button, MenuItem, Stack, TextField, Typography } from '@mui/material'
import SendIcon from '@mui/icons-material/Send'
import { ORACLE_KINDS, type OracleScope } from '@shared/oracle'
import type { OracleConversation } from '@shared/oracleChat'
import { scopeLabels } from './oracleUi'
import { MessageList } from './ChatMessage'

export interface OracleChatProps {
  conversation: OracleConversation | null
  scope: OracleScope
  onScopeChange: (scope: OracleScope) => void
  busy: boolean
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
 */
export function OracleChat({ conversation, scope, onScopeChange, busy, error, onError, onSend, onCancel }: OracleChatProps): JSX.Element {
  const [draft, setDraft] = useState('')
  const submit = async (): Promise<void> => {
    if (busy || !draft.trim()) return
    const text = draft.trim()
    setDraft('')
    const ok = await onSend(text)
    if (!ok) setDraft(text)
  }
  return <Stack direction="column" spacing={1} sx={{ flex: 1, minHeight: 0 }} data-testid="oracle-chat">
    <Stack direction="row" spacing={1} alignItems="center">
      <TextField select size="small" label="Search in" value={scope} disabled={busy} onChange={e => onScopeChange(e.target.value as OracleScope)} sx={{ minWidth: 170 }}>
        {ORACLE_KINDS.map(k => <MenuItem key={k} value={k}>{scopeLabels[k]}</MenuItem>)}
      </TextField>
      <Box sx={{ flex: 1 }} />
      {conversation && <Typography variant="body2" color="text.secondary" noWrap sx={{ maxWidth: 260 }}>{conversation.title}</Typography>}
    </Stack>
    <MessageList messages={conversation?.messages ?? []} busy={busy} onCancel={onCancel} onOpenError={onError} />
    {error && <Alert severity="error" onClose={() => onError('')}>{error}</Alert>}
    <Stack direction="row" spacing={1} alignItems="flex-end">
      <TextField multiline minRows={1} maxRows={5} fullWidth placeholder="Ask EQ Oracle… (Enter to send, Shift+Enter for a new line)" value={draft}
        onChange={e => setDraft(e.target.value)}
        slotProps={{ htmlInput: { maxLength: 4000, 'data-testid': 'oracle-chat-input' } }}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void submit() } }} />
      <Button variant="contained" endIcon={<SendIcon />} disabled={busy || !draft.trim()} onClick={() => void submit()} data-testid="oracle-chat-send">Send</Button>
    </Stack>
  </Stack>
}
