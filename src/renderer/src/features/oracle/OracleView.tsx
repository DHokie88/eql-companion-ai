import type { JSX } from 'react'
import { Box, Stack, Typography } from '@mui/material'
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome'
import { ConversationList } from './ConversationList'
import { OracleChat } from './OracleChat'
import { useOracleChat } from './useOracleChat'

/**
 * The Ask EQ Oracle tab, laid out like a modern assistant: a conversation sidebar beside the chat
 * pane, so threads are one click away and the current one is always visible. useOracleChat owns the
 * state and hands each piece down, keeping sidebar and pane in sync. The composer under the chat is
 * ONE box (owner, 2026-12-17): the question input with the model picker and the send button in the
 * same surface (manage-models lives at the bottom of the model dropdown); the "who to ask" scope
 * picker lives in the sidebar beside the New chat button (owner, 2026-12-17), which keeps the
 * composer's control row to one line. The model list is managed in Preferences.
 *
 * The tab ABSOLUTELY FILLS the shell's content box (owner report, 2026-12-17 - the heading had
 * scrolled out of view and a phantom scrollbar sat at the window edge): `position: absolute` +
 * `inset: 0` makes the view exactly app-content's box, so it can neither overflow the shell
 * nor be scrolled out of itself. The RIGHT padding is 0 (owner, 2026-12-17: "scroll bar isn't out
 * on window edge like yours") so the message list's faint scrollbar sits flush at the window edge;
 * the other three sides keep the 36px frame. `overflow: hidden` caps it for good: CDP measurement
 * on the
 * owner's machine showed a structural +88px phantom scroll-height on this absolutely-positioned
 * view (subtree-invariant - hiding every child left it), which gave the shell scroller a phantom
 * scrollbar and let scroll anchoring drift the heading out of view. Clipped at the tab, both are
 * impossible; the thread scrolls inside itself. The 4.5 padding keeps the same total 36px margins
 * the old 2.5 padding produced inside the shell's own 2px.
 */
export default function OracleView({ onManageModels }: { onManageModels: () => void }): JSX.Element {
  const chat = useOracleChat()
  return <Box sx={{ p: '36px 0 36px 36px', position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', gap: 2.5, overflow: 'hidden' }} data-testid="oracle-view">
    {/* The tab's magic wand in the heading - the same sparkle the nav and every answer wear
        (owner, 2026-12-17: "no cute little magic icon beside ask eq oracle?"). */}
    <Stack direction="row" spacing={1} alignItems="center">
      <AutoAwesomeIcon color="primary" />
      <Typography variant="h5">Ask EQ Oracle</Typography>
    </Stack>
    <Box sx={{ flex: 1, minHeight: 0, display: 'flex', gap: 2 }}>
      <ConversationList
        conversations={chat.conversations}
        activeId={chat.conversation?.id ?? null}
        pruned={chat.pruned}
        scope={chat.scope}
        onScopeChange={chat.setScope}
        scopeBusy={chat.busy}
        onSelect={chat.select}
        onNew={chat.newChat}
        onRename={chat.rename}
        onArchive={chat.archive}
        onDelete={chat.remove}
      />
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <OracleChat
          conversation={chat.conversation}
          busy={chat.busy}
          pending={chat.pending}
          error={chat.error}
          onError={chat.setError}
          onSend={chat.send}
          onCancel={chat.cancel}
          onRegenerate={chat.regenerate}
          onBranch={chat.branch}
          notice={chat.notice}
          onClearNotice={chat.clearNotice}
          onManageModels={onManageModels}
        />
      </Box>
    </Box>
  </Box>
}
