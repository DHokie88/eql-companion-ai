import { useCallback, useEffect, useRef, useState } from 'react'
import type { OracleScope } from '@shared/oracle'
import type { OracleChatTurnResult, OracleConversation, OracleConversationSummary } from '@shared/oracleChat'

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
 *
 * Turn ownership (critic, 2026-12-17): an answer belongs to the thread it was asked from. A late
 * reply takes the selection only when the user has not moved elsewhere meanwhile, never overwrites
 * a draft typed ahead, and a thread deleted mid-turn is never re-selected. `pending` carries the
 * question being answered so the pane can echo it immediately; `pruned` carries the retention count
 * so the sidebar can make an eviction explicit.
 */
export interface UseOracleChat {
  conversation: OracleConversation | null
  conversations: OracleConversationSummary[]
  scope: OracleScope
  setScope: (scope: OracleScope) => void
  busy: boolean
  /** The question being answered, shown only in the transcript it was asked from (or the unsaved
   *  chat instance it started) - never in a thread the user navigated to meanwhile. */
  pending: string | null
  pruned: number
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

/**
 * Adopt a completed turn: the answer updates the thread it belongs to, and takes the selection only
 * when the user has not moved elsewhere meanwhile - a late reply never pulls them out of another
 * thread (critic, 2026-12-17). A null conversation means the thread was deleted mid-turn: nothing
 * to select, nothing to restore. The sidebar refresh shows the updated thread either way.
 */
function adoptCompletedTurn(result: OracleChatTurnResult, sentFrom: string | null, selectedId: string | null, apply: (conv: OracleConversation | null) => void): void {
  if (!result.conversation || selectedId !== sentFrom) return
  apply(result.conversation)
}

export function useOracleChat(): UseOracleChat {
  const [conversation, setConversation] = useState<OracleConversation | null>(null)
  const [conversations, setConversations] = useState<OracleConversationSummary[]>([])
  const [scope, setScope] = useState<OracleScope>('all')
  const [busy, setBusy] = useState(false)
  // The pending echo, keyed to the chat instance it was asked from: the originating thread, or
  // the unsaved-chat instance counter when the question started a new one. An echoed question
  // only ever shows in the transcript it belongs to - never one the user navigated to meanwhile
  // (critic, 2026-12-17).
  const [pending, setPending] = useState<{ threadId: string | null; instance: number; text: string } | null>(null)
  const [pruned, setPruned] = useState(0)
  const [error, setError] = useState('')
  // The thread the user is actually looking at, kept beside the state so a completing turn can
  // tell whether the selection moved while its answer was in flight.
  const selectionRef = useRef<string | null>(null)
  // Identifies the current unsaved-chat instance, so an echo keyed to "the new chat screen" does
  // not follow the user onto a different one.
  const instanceRef = useRef(0)

  const applySelection = useCallback((conv: OracleConversation | null): void => {
    selectionRef.current = conv?.id ?? null
    setConversation(conv)
  }, [])

  const refreshList = useCallback(async (): Promise<void> => {
    try {
      setConversations(await window.eq.listConversations())
    } catch {
      setError('Could not load your conversations.')
    }
  }, [])

  // On mount: resume the most recent thread (if any) so reopening the tab continues where the user
  // left off, load the list, and cancel any in-flight answer on unmount - leaving the tab ends the
  // turn, and the pending question is not carried anywhere (the documented tab-switch behavior).
  useEffect(() => {
    let live = true
    void (async (): Promise<void> => {
      try {
        const latest = await window.eq.getCurrentConversation()
        if (live && latest) { applySelection(latest); setScope(latest.scope) }
      } catch {
        /* a fresh chat is fine when there is nothing to resume */
      }
      if (live) void refreshList()
    })()
    return () => { live = false; void window.eq.cancelOracleChat().catch(() => undefined) }
  }, [refreshList, applySelection])

  // Background AI naming (phase 3) pushes a title when it lands; update the active thread and the
  // list in place. onConversationRenamed returns its own unsubscribe, which useEffect uses as cleanup.
  useEffect(() => window.eq.onConversationRenamed(({ conversationId, title }) => {
    setConversation(c => (c?.id === conversationId ? { ...c, title } : c))
    void refreshList()
  }), [refreshList])

  const send = useCallback(async (text: string): Promise<boolean> => {
    if (busy || !text.trim()) return false
    const sentFrom = conversation?.id ?? null
    setBusy(true); setError(''); setPending({ threadId: sentFrom, instance: instanceRef.current, text: text.trim() })
    try {
      const result = await window.eq.chatOracle({ conversationId: sentFrom, text: text.trim(), scope })
      if (result.prunedCount > 0) setPruned(result.prunedCount)
      adoptCompletedTurn(result, sentFrom, selectionRef.current, applySelection)
      // A double-clicked send can have main refuse the second copy AFTER this success landed; clear
      // any error that stale refusal left so a good answer never sits under a stale error line.
      setError('')
      void refreshList()
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The message could not be answered.')
      return false
    } finally {
      setPending(null)
      setBusy(false)
    }
  }, [busy, conversation, scope, refreshList, applySelection])

  const cancel = useCallback((): void => { void window.eq.cancelOracleChat().catch(() => setError('Could not cancel the answer.')) }, [])
  const newChat = useCallback((): void => { instanceRef.current += 1; applySelection(null); setError('') }, [applySelection])

  const select = useCallback((id: string): void => {
    void window.eq.getConversation(id)
      .then(conv => { if (conv) { applySelection(conv); setScope(conv.scope); setError('') } })
      .catch(() => setError('Could not open that conversation.'))
  }, [applySelection])

  const rename = useCallback((id: string, title: string): void => {
    void window.eq.renameConversation(id, title)
      .then(conv => {
        if (conv) setConversation(c => (c?.id === id ? { ...c, title: conv.title, titleSource: 'user' } : c))
        void refreshList()
      })
      .catch(() => setError('Could not rename that conversation.'))
  }, [refreshList])

  // Archive and delete share one shape: when the acted-on thread is the selected one, the pane
  // clears - a one-way archive must not leave a hidden thread on screen as if nothing happened.
  const forget = useCallback((id: string, archive: boolean): void => {
    const call = archive ? window.eq.archiveConversation(id, true) : window.eq.deleteConversation(id)
    void call
      .then(() => {
        if (selectionRef.current === id) applySelection(null)
        void refreshList()
      })
      .catch(() => setError(archive ? 'Could not archive that conversation.' : 'Could not delete that conversation.'))
  }, [refreshList, applySelection])
  const archive = useCallback((id: string): void => forget(id, true), [forget])
  const remove = useCallback((id: string): void => forget(id, false), [forget])

  // The echo the current selection is allowed to show: it belongs to this thread, or (when the
  // question started a new one) to this very unsaved-chat instance.
  const pendingEcho = pending !== null
    && pending.threadId === (conversation?.id ?? null)
    && (pending.threadId !== null || pending.instance === instanceRef.current)
    ? pending.text : null

  return { conversation, conversations, scope, setScope, busy, pending: pendingEcho, pruned, error, setError, send, cancel, newChat, select, rename, archive, remove }
}
