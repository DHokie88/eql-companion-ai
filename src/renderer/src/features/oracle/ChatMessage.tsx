import { useEffect, type JSX, type RefObject } from 'react'
import { Box, Button, Chip, CircularProgress, Stack, Typography } from '@mui/material'
import { alpha, type CSSObject, type Theme } from '@mui/material/styles'
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { OracleChatMessage } from '@shared/oracleChat'
import { OracleCitations } from './OracleCitations'
import { contentColumnSx, faintScrollbarSx } from './oracleUi'

/** One user turn: a right-aligned bubble, the way every modern chatbot draws the person asking.
 *  TONAL gold, not a solid slab (owner's harsh review, 2026-12-17: gold in five places "stops
 *  feeling premium and feels decorative"; a solid bubble cropped by the scroll top read as a stray
 *  gold bar). The confident accents stay on the send button and the composer hairline.
 *  `index` anchors this message's tick on the thread tracker rail. */
export function UserMessage({ text, index }: { text: string; index: number }): JSX.Element {
  return <Box data-testid="oracle-msg-user" data-msg-index={index} sx={{ alignSelf: 'flex-end', maxWidth: '85%', bgcolor: (theme) => alpha(theme.palette.primary.main, 0.14), color: 'text.primary', border: '1px solid', borderColor: (theme) => alpha(theme.palette.primary.main, 0.22), borderRadius: 2, px: 1.5, py: 1 }}>
    <Typography sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{text}</Typography>
  </Box>
}

/**
 * The typographic bridge for rendered markdown: the tokens the model actually writes - headings,
 * bold, lists, code, quotes, tables - get the hierarchy the plain-text dump lacked. (Owner's
 * side-by-side review, 2026-12-17: literal `##` and `**` leaking into prose was "the single
 * biggest tell of an unfinished UI".) Gold lives on the accents only: quote bars and links.
 */
const markdownBodySx: CSSObject = {
  fontSize: '0.875rem',
  lineHeight: 1.65,
  overflowWrap: 'anywhere',
  '& p': { margin: '0 0 10px', '&:last-child': { marginBottom: 0 } },
  '& h1, & h2, & h3, & h4, & h5, & h6': { fontWeight: 700, lineHeight: 1.3, margin: '18px 0 8px', '&:first-child': { marginTop: 0 } },
  '& h1': { fontSize: '1.25rem' },
  '& h2': { fontSize: '1.125rem' },
  '& h3': { fontSize: '1rem' },
  '& h4, & h5, & h6': { fontSize: '0.9375rem' },
  '& strong': { fontWeight: 700 },
  '& ul, & ol': { margin: '0 0 10px', paddingLeft: '22px' },
  '& ul': { listStyle: 'disc' },
  '& ol': { listStyle: 'decimal' },
  '& li': { marginBottom: '4px' },
  '& ul li::marker, & ol li::marker': { color: (theme: Theme) => alpha(theme.palette.primary.main, 0.55) },
  '& code': { fontFamily: 'ui-monospace, SFMono-Regular, monospace', fontSize: '0.8125rem', bgcolor: 'action.hover', px: 0.5, borderRadius: 0.5 },
  '& pre': { bgcolor: 'action.hover', p: 1.25, borderRadius: 1, overflowX: 'auto', margin: '0 0 10px', '& code': { bgcolor: 'transparent', p: 0 } },
  '& blockquote': { borderLeft: '3px solid', borderColor: 'primary.main', pl: 1.5, py: 0.25, margin: '0 0 10px', color: 'text.secondary' },
  '& a': { color: 'primary.main', textDecoration: 'none', '&:hover': { textDecoration: 'underline' } },
  '& table': { borderCollapse: 'collapse', width: '100%', margin: '0 0 10px', fontSize: '0.8125rem' },
  '& th, & td': { border: '1px solid', borderColor: 'divider', px: 1, py: 0.5, textAlign: 'left' },
  '& th': { bgcolor: 'action.hover', fontWeight: 600 },
  '& hr': { border: 'none', borderTop: '1px solid', borderColor: 'divider', margin: '14px 0' }
}

/**
 * One assistant answer rendered as the markdown the model actually writes. react-markdown builds
 * React elements - no dangerouslySetInnerHTML, no raw HTML ever - the repo's standing rule for
 * untrusted rich text (PatchNoteBody's law, applied to model output).
 */
function AssistantText({ text }: { text: string }): JSX.Element {
  return <Box data-testid="oracle-msg-text" sx={markdownBodySx}>
    <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
  </Box>
}

/**
 * One assistant turn: a mode chip (which model answered, or that this is reference-only), the text,
 * the standing disclaimer when present, then the citations. Kept apart from OracleChat so the chat
 * component stays well under the complexity ceiling. Width comes from the shared content column,
 * not a per-message cap, so text, citations and the composer box share one set of edges (owner
 * alignment review, 2026-12-17).
 */
export function AssistantMessage({ message, onOpenError, index }: { message: OracleChatMessage; onOpenError: (message: string) => void; index: number }): JSX.Element {
  return <Box data-testid="oracle-msg-assistant" data-msg-index={index} sx={{ alignSelf: 'flex-start' }}>
    <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
      <AutoAwesomeIcon fontSize="small" color="primary" />
      <Chip size="small" variant="outlined" label={message.mode === 'ai' ? `Answer · ${message.model ?? 'local model'}` : 'Reference search'} />
    </Stack>
    <AssistantText text={message.text} />
    {message.notice && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.25 }}>{message.notice}</Typography>}
    {message.citations.length > 0 && <Box sx={{ mt: 0.5 }}><OracleCitations citations={message.citations} onOpenError={onOpenError} /></Box>}
  </Box>
}

/**
 * The scrolling message column: empty hint, the thread, and the waiting row with its Stop button.
 * Owns the auto-scroll (the list's OWN scrollTop pinned to its bottom whenever the thread grows) so
 * the newest turn is always in sight - and so the pin can never yank an ancestor scroller the way
 * scrollIntoView does (owner report, 2026-12-17).
 */
export function MessageList({ messages, busy, onCancel, onOpenError, listRef }: {
  messages: OracleChatMessage[]; busy: boolean; onCancel: () => void; onOpenError: (message: string) => void
  /** The list element, owned by OracleChat so the ThreadTracker can measure and jump within it -
   *  every jump is this list's OWN scrollTo; no ancestor scroller is ever touched. */
  listRef: RefObject<HTMLDivElement | null>
}): JSX.Element {
  // Scroll THIS list only. scrollIntoView would walk every scrollable ancestor and yank the shell
  // (owner report, 2026-12-17: "the whole screen scrolls") - an answer landing could shift the
  // entire view whenever any ancestor scroller had overflow, and the shift then persisted.
  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length, listRef])
  // The list spans the FULL pane width so its faint scrollbar sits flush at the window edge - the
  // Hermes arrangement (owner, 2026-12-17: "your scroll bar is on the OUTSIDE of the ticker near
  // window edge? See how the ticker is out there as well?"). The messages ride a centered column
  // INSIDE the scroller, sharing one geometry with the title and the composer; the 40px side
  // padding keeps text clear of the edge bars on narrow windows.
  return <Box ref={listRef} sx={{ flex: 1, minHeight: 0, overflow: 'auto', overscrollBehavior: 'contain', position: 'relative', ...faintScrollbarSx }} data-testid="oracle-messages">
    <Box sx={{ ...contentColumnSx, display: 'flex', flexDirection: 'column', gap: 2 }}>
      {messages.length === 0 && !busy && <Typography color="text.secondary" sx={{ mt: 1 }}>Ask about EQL. Answers use saved references and cite the evidence. Your live character, inventory and combat state are not included.</Typography>}
      {messages.map((m, index) => m.role === 'user'
        ? <UserMessage key={m.id} text={m.text} index={index} />
        : <AssistantMessage key={m.id} message={m} onOpenError={onOpenError} index={index} />)}
      {busy && <Stack direction="row" spacing={1} alignItems="center" role="status" data-testid="oracle-chat-waiting">
        <CircularProgress size={16} />
        <Typography variant="body2" color="text.secondary">Searching references and asking the local model…</Typography>
        <Button size="small" onClick={onCancel}>Stop</Button>
      </Stack>}
    </Box>
  </Box>
}
