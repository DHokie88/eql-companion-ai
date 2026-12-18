import { useState, type JSX } from 'react'
import {
  Box, Button, ButtonBase, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, IconButton, Menu,
  MenuItem, Paper, Select, Stack, TextField, Typography
} from '@mui/material'
import { alpha } from '@mui/material/styles'
import AddIcon from '@mui/icons-material/Add'
import CallSplitIcon from '@mui/icons-material/CallSplit'
import MoreVertIcon from '@mui/icons-material/MoreVert'
import DriveFileRenameOutlineIcon from '@mui/icons-material/DriveFileRenameOutline'
import ArchiveIcon from '@mui/icons-material/Archive'
import DeleteIcon from '@mui/icons-material/Delete'
import { ORACLE_KINDS, type OracleScope } from '@shared/oracle'
import { ORACLE_MAX_CONVERSATIONS, type OracleConversationSummary } from '@shared/oracleChat'
import { PALETTE } from '@shared/palette'
import { faintScrollbarSx, quietPillSx, scopeLabels, scopeShortLabels } from './oracleUi'

interface RowActions {
  onRename: (id: string, title: string) => void
  onArchive: (id: string) => void
  onDelete: (id: string) => void
}

/**
 * One row in the conversation list: title plus a preview of the first question, click to resume, and
 * a menu for rename / archive / delete. The title area is a real ButtonBase - focusable, Enter /
 * Space to open, and named for assistive tech - because a div with onClick is a mouse-only control
 * (critic, 2026-12-17). Rename happens in place (Enter commits, Escape backs out); delete is routed
 * up to a confirm dialog rather than firing from the row, so a permanent action is never one
 * misclick away.
 */
function ConversationRow({ convo, active, onSelect, onRename, onArchive, onDelete }: RowActions & { convo: OracleConversationSummary; active: boolean; onSelect: () => void }): JSX.Element {
  const [editing, setEditing] = useState(false)
  const [editValue, setEditValue] = useState(convo.title)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)

  // Opening an auto-focus field while the menu still owns focus causes an immediate blur/save.
  const [renamePending, setRenamePending] = useState(false)
  const startRename = (): void => { setRenamePending(true); setAnchor(null) }
  const menuClosed = (): void => {
    if (!renamePending) return
    setRenamePending(false)
    setEditValue(convo.title)
    setEditing(true)
  }
  const commitRename = (): void => {
    setEditing(false)
    const title = editValue.trim()
    if (title && title !== convo.title) onRename(convo.id, title)
  }

  return <Paper variant="outlined" onClick={onSelect} data-testid="oracle-conversation-row"
    onContextMenu={e => {
      // Right-click = the kebab menu (owner, 2026-12-17: "Right click should = left click the
      // hamburger menu dots in functionality imo") - the same Menu, same three actions. While the
      // rename field is open the NATIVE context menu wins: blocking it would kill paste.
      if (editing) return
      e.preventDefault()
      setAnchor(e.currentTarget)
    }}
    sx={{ p: 1, cursor: 'pointer', borderColor: active ? (theme) => alpha(theme.palette.primary.main, 0.55) : 'divider', bgcolor: active ? 'action.selected' : 'transparent', '&:hover': { bgcolor: active ? 'action.selected' : 'action.hover' } }}>
    {editing ? <TextField size="small" fullWidth autoFocus value={editValue} onClick={e => e.stopPropagation()}
      onChange={e => setEditValue(e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commitRename() } else if (e.key === 'Escape') { e.preventDefault(); setEditing(false) } }}
      onBlur={commitRename} slotProps={{ htmlInput: { maxLength: 80, 'data-testid': 'oracle-rename-input' } }} />
      : <Stack direction="row" alignItems="center" spacing={0.5}>
        <ButtonBase disableRipple onClick={onSelect} aria-current={active ? 'true' : undefined} aria-label={`Open conversation: ${convo.title}`}
          sx={{ flex: 1, minWidth: 0, p: 0, borderRadius: 1, textAlign: 'left', display: 'block' }}>
          <Box sx={{ minWidth: 0 }}>
            {/* The "(branch)" title suffix can truncate in a narrow row, so a forked thread also
                carries a small gold fork glyph - the marker survives any title length (owner,
                2026-12-17: four identical rows made "which thread am I in" unanswerable). */}
            <Stack direction="row" alignItems="center" spacing={0.5} sx={{ minWidth: 0 }}>
              {convo.title.endsWith('(branch)') && (
                <CallSplitIcon sx={{ fontSize: 14, color: 'primary.main', flexShrink: 0 }} aria-label="Branched thread" />
              )}
              <Typography variant="body2" noWrap sx={{ fontWeight: active ? 600 : 400, minWidth: 0 }}>{convo.title}</Typography>
            </Stack>
            <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>{convo.preview || scopeLabels[convo.scope]}</Typography>
          </Box>
        </ButtonBase>
        <IconButton size="small" aria-label={`Conversation actions for ${convo.title}`} data-testid="oracle-conversation-menu" onClick={e => { e.stopPropagation(); setAnchor(e.currentTarget) }}>
          <MoreVertIcon fontSize="small" />
        </IconButton>
      </Stack>}
    <Menu anchorEl={anchor} open={anchor !== null} onClose={() => setAnchor(null)}
      onClick={e => e.stopPropagation()} slotProps={{ transition: { onExited: menuClosed } }}>
      <MenuItem onClick={startRename}><DriveFileRenameOutlineIcon fontSize="small" sx={{ mr: 1 }} />Rename</MenuItem>
      <MenuItem onClick={() => { setAnchor(null); onArchive(convo.id) }}><ArchiveIcon fontSize="small" sx={{ mr: 1 }} />Archive</MenuItem>
      <MenuItem onClick={() => { setAnchor(null); onDelete(convo.id) }}><DeleteIcon fontSize="small" sx={{ mr: 1 }} />Delete</MenuItem>
    </Menu>
  </Paper>
}

export interface ConversationListProps extends RowActions {
  conversations: OracleConversationSummary[]
  activeId: string | null
  /** Retention evictions reported by the last committed turn; the note makes a removal explicit. */
  pruned: number
  /** The "who to ask" scope picker lives HERE now (owner, 2026-12-17): beside the New chat
   *  button, which keeps the composer's control row to model + send - one line, like the
   *  reference app. */
  scope: OracleScope
  onScopeChange: (scope: OracleScope) => void
  scopeBusy: boolean
  onSelect: (id: string) => void
  onNew: () => void
}

/** The sidebar rail: the New chat button with the "who to ask" scope picker beside it (owner,
 *  2026-12-17), over the thread list, newest first. A hairline divider and inner padding set the
 *  rail apart from the chat pane, so the column reads as deliberate structure rather than dead
 *  space (owner review of the live app, 2026-12-17). */
export function ConversationList({ conversations, activeId, pruned, scope, onScopeChange, scopeBusy, onSelect, onNew, onRename, onArchive, onDelete }: ConversationListProps): JSX.Element {
  const [pendingDelete, setPendingDelete] = useState<OracleConversationSummary | null>(null)
  const askDelete = (id: string): void => setPendingDelete(conversations.find(c => c.id === id) ?? null)
  const confirmDelete = (): void => { if (pendingDelete) onDelete(pendingDelete.id); setPendingDelete(null) }
  return <Stack direction="column" spacing={1} sx={{ width: 280, flexShrink: 0, borderRight: '1px solid', borderColor: 'divider', paddingRight: 2 }} data-testid="oracle-conversations">
    {/* "Who to ask" up top (owner, 2026-12-17 - "the new chat button shoud go to 50-60% of width
        and then a drop down beside it for 'who to ask'"): the New chat button takes half the rail,
        the scope picker sits beside it, and the composer's control row is then model + send only -
        one line, like the reference app. The select shows the short closed-state label (the narrow
        row cannot fit "All EQL references"); the menu keeps the full labels. */}
    <Stack direction="row" spacing={1} alignItems="center" useFlexGap>
      <Button variant="contained" startIcon={<AddIcon />} onClick={onNew} data-testid="oracle-new-chat"
        sx={{ flex: '1 1 50%', minWidth: 0, bgcolor: (theme) => alpha(theme.palette.primary.main, 0.16),
          // The button text wears the palette's accent HIGHLIGHT. The owner asked for "more
          // contrast" and delegated the tone; measured: accentHi is ~9.3:1 at rest and ~7.3:1 on
          // the hover wash, while a dimmed accent (alpha 0.85) reads 5.5:1 / 4.3:1 - under WCAG AA
          // on hover. Champagne-gold, same hue family: the confident accent, not a louder one.
          color: PALETTE.accentHi,
          boxShadow: 'none', '&:hover': { bgcolor: (theme) => alpha(theme.palette.primary.main, 0.26) }, '&:active': { bgcolor: (theme) => alpha(theme.palette.primary.main, 0.32) } }}>New chat</Button>
      <Select size="small" value={scope} onChange={e => onScopeChange(e.target.value as OracleScope)} disabled={scopeBusy}
        inputProps={{ 'aria-label': 'Who to ask' }} data-testid="oracle-scope-select"
        renderValue={v => scopeShortLabels[v]}
        sx={{ flex: '1 1 50%', minWidth: 0, ...quietPillSx }}>
        {ORACLE_KINDS.map(k => <MenuItem key={k} value={k}>{scopeLabels[k]}</MenuItem>)}
      </Select>
    </Stack>
    <Box sx={{ flex: 1, minHeight: 0, overflow: 'auto', overscrollBehavior: 'contain', display: 'flex', flexDirection: 'column', gap: 1, ...faintScrollbarSx }}>
      {conversations.length === 0 && <Typography variant="body2" color="text.secondary" sx={{ p: 1 }}>No conversations yet. Ask EQ Oracle a question to start one.</Typography>}
      {conversations.map(c => <ConversationRow key={c.id} convo={c} active={c.id === activeId} onSelect={() => onSelect(c.id)} onRename={onRename} onArchive={onArchive} onDelete={askDelete} />)}
    </Box>
    {pruned > 0 && <Typography variant="caption" color="text.secondary" sx={{ px: 0.5 }} data-testid="oracle-retention-note">
      {pruned} older {pruned === 1 ? 'conversation was' : 'conversations were'} removed to keep the list at {ORACLE_MAX_CONVERSATIONS}.
    </Typography>}
    <Dialog open={pendingDelete !== null} onClose={() => setPendingDelete(null)} maxWidth="sm" fullWidth>
      <DialogTitle>Delete this conversation?</DialogTitle>
      <DialogContent>
        <DialogContentText sx={{ whiteSpace: 'pre-line' }}>{pendingDelete ? `"${pendingDelete.title}" and its messages will be permanently removed. This cannot be undone.` : ''}</DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setPendingDelete(null)}>Cancel</Button>
        <Button color="error" variant="contained" onClick={confirmDelete} data-testid="oracle-delete-confirm">Delete</Button>
      </DialogActions>
    </Dialog>
  </Stack>
}
