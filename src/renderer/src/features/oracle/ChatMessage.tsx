import { useEffect, useRef, type JSX } from 'react'
import { Box, Button, Chip, CircularProgress, Stack, Typography } from '@mui/material'
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome'
import type { OracleChatMessage } from '@shared/oracleChat'
import { OracleCitations } from './OracleCitations'

/** One user turn: a right-aligned bubble, the way every modern chatbot draws the person asking. */
export function UserMessage({ text }: { text: string }): JSX.Element {
  return <Box data-testid="oracle-msg-user" sx={{ alignSelf: 'flex-end', maxWidth: '85%', bgcolor: 'primary.main', color: 'primary.contrastText', borderRadius: 2, px: 1.5, py: 1 }}>
    <Typography sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{text}</Typography>
  </Box>
}

/**
 * One assistant turn: a mode chip (which model answered, or that this is reference-only), the text,
 * the standing disclaimer when present, then the citations. Kept apart from OracleChat so the chat
 * component stays well under the complexity ceiling. Width comes from the shared content column,
 * not a per-message cap, so text, citations and the composer box share one set of edges (owner
 * alignment review, 2026-12-17).
 */
export function AssistantMessage({ message, onOpenError }: { message: OracleChatMessage; onOpenError: (message: string) => void }): JSX.Element {
  return <Box data-testid="oracle-msg-assistant" sx={{ alignSelf: 'flex-start' }}>
    <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
      <AutoAwesomeIcon fontSize="small" color="primary" />
      <Chip size="small" variant="outlined" label={message.mode === 'ai' ? `Answer · ${message.model ?? 'local model'}` : 'Reference search'} />
    </Stack>
    <Typography sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{message.text}</Typography>
    {message.notice && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>{message.notice}</Typography>}
    {message.citations.length > 0 && <Box sx={{ mt: 0.5 }}><OracleCitations citations={message.citations} onOpenError={onOpenError} /></Box>}
  </Box>
}

/**
 * The scrolling message column: empty hint, the thread, and the waiting row with its Stop button.
 * Owns the auto-scroll (the list's OWN scrollTop pinned to its bottom whenever the thread grows) so
 * the newest turn is always in sight - and so the pin can never yank an ancestor scroller the way
 * scrollIntoView does (owner report, 2026-12-17).
 */
export function MessageList({ messages, busy, onCancel, onOpenError }: {
  messages: OracleChatMessage[]; busy: boolean; onCancel: () => void; onOpenError: (message: string) => void
}): JSX.Element {
  const listRef = useRef<HTMLDivElement>(null)
  // Scroll THIS list only. scrollIntoView would walk every scrollable ancestor and yank the shell
  // (owner report, 2026-12-17: "the whole screen scrolls") - an answer landing could shift the
  // entire view whenever any ancestor scroller had overflow, and the shift then persisted.
  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length])
  return <Box ref={listRef} sx={{ flex: 1, minHeight: 0, overflow: 'auto', overscrollBehavior: 'contain', display: 'flex', flexDirection: 'column', gap: 2 }} data-testid="oracle-messages">
    {messages.length === 0 && !busy && <Typography color="text.secondary" sx={{ mt: 1 }}>Ask about EQL. Answers use saved references and cite the evidence. Your live character, inventory and combat state are not included.</Typography>}
    {messages.map(m => m.role === 'user'
      ? <UserMessage key={m.id} text={m.text} />
      : <AssistantMessage key={m.id} message={m} onOpenError={onOpenError} />)}
    {busy && <Stack direction="row" spacing={1} alignItems="center" role="status" data-testid="oracle-chat-waiting">
      <CircularProgress size={16} />
      <Typography variant="body2" color="text.secondary">Searching references and asking the local model…</Typography>
      <Button size="small" onClick={onCancel}>Stop</Button>
    </Stack>}
  </Box>
}
