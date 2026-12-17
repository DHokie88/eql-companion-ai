import type { JSX } from 'react'
import { Box, Typography } from '@mui/material'
import { ConversationList } from './ConversationList'
import { ModelPicker } from './ModelPicker'
import { OracleChat } from './OracleChat'
import { useOracleChat } from './useOracleChat'

/**
 * The Ask EQ Oracle tab, laid out like a modern assistant: a conversation sidebar beside the chat
 * pane, so threads are one click away and the current one is always visible. useOracleChat owns the
 * state and hands each piece down, keeping sidebar and pane in sync. Under the chat sits the model
 * picker (phase 4): switch the active model here, manage the list in Preferences.
 */
export default function OracleView({ onManageModels }: { onManageModels: () => void }): JSX.Element {
  const chat = useOracleChat()
  return <Box sx={{ p: 2, height: '100%', display: 'flex', flexDirection: 'column', gap: 1 }} data-testid="oracle-view">
    <Typography variant="h5">Ask EQ Oracle</Typography>
    <Box sx={{ flex: 1, minHeight: 0, display: 'flex', gap: 1 }}>
      <ConversationList
        conversations={chat.conversations}
        activeId={chat.conversation?.id ?? null}
        pruned={chat.pruned}
        onSelect={chat.select}
        onNew={chat.newChat}
        onRename={chat.rename}
        onArchive={chat.archive}
        onDelete={chat.remove}
      />
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <OracleChat
          conversation={chat.conversation}
          scope={chat.scope}
          onScopeChange={chat.setScope}
          busy={chat.busy}
          pending={chat.pending}
          error={chat.error}
          onError={chat.setError}
          onSend={chat.send}
          onCancel={chat.cancel}
        />
      </Box>
    </Box>
    <ModelPicker onManageModels={onManageModels} />
    <Typography variant="caption" color="text.secondary">Sources are bundled snapshots. Answers are AI interpretations, and Discord claims remain unverified. If the model is offline, you can still search and read the matching reference excerpts.</Typography>
  </Box>
}
