import { useCallback, useEffect, useState } from 'react'
import type { OracleScope } from '@shared/oracle'
import type { OracleConversation, OracleConversationSummary } from '@shared/oracleChat'

/**
 * Owns the Ask EQ Oracle chat state for the whole tab: the active thread, the conversation list,
 * the scope, and the send / cancel / new / select / rename / archive / delete operations. The hook
 * is the single source of truth so the sidebar list and the chat pane never drift - OracleView runs
 * it once and passes pieces down. All persistence is main-side (window.eq); this only mirrors what
 * the IPC handlers return, so the renderer never assembles or sorts domain data itself (Ruling 4).
 *
 * The management operations (select / rename / archive / remove) are fire-and-forget: they return
 * void and report failure through `error`, because their only callers are click handlers. `send`
 * alone returns a promise so the chat pane can restore the draft when a turn fails.
 */
export interface UseOracleChat {
  conversation: OracleConversation | null
  conversations: OracleConversationSummary[]
  scope: OracleScope
  setScope: (scope: OracleScope) => void
  busy: boolean
  error: string
  setError: (message: string) => void
  send: (text: string) => Promise<boolean>
  cancel: () => void
  newChat: () => void
  select: (id: string) => void
  rename: (id: string, title: string) => void
  archive: (id: string) => void
  remove: (id: string) => void
}

export function useOracleChat(): UseOracleChat {
  const [conversation, setConversation] = useState<OracleConversation | null>(null)
  const [conversations, setConversations] = useState<OracleConversationSummary[]>([])
  const [scope, setScope] = useState<OracleScope>('all')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const refreshList = useCallback(async (): Promise<void> => {
    try {
      setConversations(await window.eq.listConversations())
    } catch {
      setError('Could not load your conversations.')
    }
  }, [])

  // On mount: resume the most recent thread (if any) so reopening the tab continues where the user
  // left off, load the list, and cancel any in-flight answer on unmount.
  useEffect(() => {
    let live = true
    void (async (): Promise<void> => {
      try {
        const latest = await window.eq.getCurrentConversation()
        if (live && latest) { setConversation(latest); setScope(latest.scope) }
      } catch {
        /* a fresh chat is fine when there is nothing to resume */
      }
      if (live) void refreshList()
    })()
    return () => { live = false; void window.eq.cancelOracleChat().catch(() => undefined) }
  }, [refreshList])

  // Background AI naming (phase 3) pushes a title when it lands; update the active thread and the
  // list in place. onConversationRenamed returns its own unsubscribe, which useEffect uses as cleanup.
  useEffect(() => window.eq.onConversationRenamed(({ conversationId, title }) => {
    setConversation(c => (c?.id === conversationId ? { ...c, title } : c))
    void refreshList()
  }), [refreshList])

  const send = useCallback(async (text: string): Promise<boolean> => {
    if (busy || !text.trim()) return false
    setBusy(true); setError('')
    try {
      const conv = await window.eq.chatOracle({ conversationId: conversation?.id ?? null, text: text.trim(), scope })
      setConversation(conv)
      // A double-clicked send can have main refuse the second copy AFTER this success landed; clear
      // any error that stale refusal left so a good answer never sits under a stale error line.
      setError('')
      void refreshList()
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The message could not be answered.')
      return false
    } finally {
      setBusy(false)
    }
  }, [busy, conversation, scope, refreshList])

  const cancel = useCallback((): void => { void window.eq.cancelOracleChat().catch(() => setError('Could not cancel the answer.')) }, [])
  const newChat = useCallback((): void => { setConversation(null); setError('') }, [])

  const select = useCallback((id: string): void => {
    void window.eq.getConversation(id)
      .then(conv => { if (conv) { setConversation(conv); setScope(conv.scope); setError('') } })
      .catch(() => setError('Could not open that conversation.'))
  }, [])

  const rename = useCallback((id: string, title: string): void => {
    void window.eq.renameConversation(id, title)
      .then(conv => {
        if (conv) setConversation(c => (c?.id === id ? { ...c, title: conv.title, titleSource: 'user' } : c))
        void refreshList()
      })
      .catch(() => setError('Could not rename that conversation.'))
  }, [refreshList])

  const archive = useCallback((id: string): void => {
    void window.eq.archiveConversation(id, true)
      .then(() => { setConversation(c => (c?.id === id ? null : c)); void refreshList() })
      .catch(() => setError('Could not archive that conversation.'))
  }, [refreshList])

  const remove = useCallback((id: string): void => {
    void window.eq.deleteConversation(id)
      .then(() => { setConversation(c => (c?.id === id ? null : c)); void refreshList() })
      .catch(() => setError('Could not delete that conversation.'))
  }, [refreshList])

  return { conversation, conversations, scope, setScope, busy, error, setError, send, cancel, newChat, select, rename, archive, remove }
}
