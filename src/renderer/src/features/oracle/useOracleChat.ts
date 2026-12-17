import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import type { OracleScope } from '@shared/oracle'
import type { OracleChatAttachment, OracleChatTurnResult, OracleConversation, OracleConversationSummary } from '@shared/oracleChat'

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
 * Turn ownership (critic, 2026-12-17): every render-driving decision keys off ONE chat identity -
 * the thread id, or for the unsaved chat screen an identity from a counter that advances whenever
 * the pane becomes unsaved and NEVER resets, so no unsaved identity is ever reused. The pending echo and the completion adoption both compare that same
 * identity, so a question only ever renders in the chat instance it was asked from, and a late
 * reply can never take over a pane the user has moved to - including a second unsaved chat, which
 * a thread-id comparison alone cannot tell apart because both are null. The identity is STATE (not
 * a ref) precisely so navigating to a new unsaved chat forces the render that hides a stale echo.
 */
export interface UseOracleChat {
  conversation: OracleConversation | null
  conversations: OracleConversationSummary[]
  scope: OracleScope
  setScope: (scope: OracleScope) => void
  busy: boolean
  /** The question being answered, shown only in the chat instance it was asked from - never in a
   *  thread the user navigated to meanwhile, nor in a second unsaved chat. */
  pending: string | null
  pruned: number
  error: string
  setError: (message: string) => void
  send: (text: string, attachment?: OracleChatAttachment) => Promise<boolean>
  cancel: () => void
  /** The per-answer action bar: regenerate re-answers ONE answer in place (a turn, so it shares
   *  the busy guard and the cancel); branch forks a NEW thread at one answer and selects it. */
  regenerate: (upTo: number) => void
  branch: (upTo: number) => void
  /** Branch confirmation (owner, 2026-12-17: "it doesn't take you to that branch, it should"): a
   *  transient notice after a successful fork - the fork of the LAST answer is content-identical
   *  to the thread you were on, so the pane switch needs a word of confirmation. */
  notice: string
  clearNotice: () => void
  newChat: () => void
  select: (id: string) => void
  rename: (id: string, title: string) => void
  archive: (id: string) => void
  remove: (id: string) => void
}

/** The render-driving identity of the chat pane: a thread, or the unsaved screen (instance). */
interface ChatIdentity { threadId: string | null; instance: number }

function sameChat(a: ChatIdentity, b: ChatIdentity): boolean {
  return a.threadId === b.threadId && a.instance === b.instance
}

/** The echo the current pane is allowed to show: only the one asked from this very instance. */
function derivePendingEcho(pending: (ChatIdentity & { text: string }) | null, selection: ChatIdentity): string | null {
  return pending !== null && sameChat(pending, selection) ? pending.text : null
}

/**
 * Adopt a completed turn: the answer updates the thread it belongs to, and takes the selection only
 * when the pane still has the identity the question was asked from - a late reply never steals
 * focus, never lands in another thread, and never replaces a second unsaved chat (critic,
 * 2026-12-17). A null conversation means the thread was deleted mid-turn: nothing to select,
 * nothing to restore. The sidebar refresh shows the updated thread either way.
 */
function adoptCompletedTurn(result: OracleChatTurnResult, sentFrom: ChatIdentity, selected: ChatIdentity, apply: (conv: OracleConversation | null) => void): void {
  if (!result.conversation || !sameChat(sentFrom, selected)) return
  apply(result.conversation)
}

/**
 * The per-answer action bar's two thread edits (owner, 2026-12-17 - "after each answer you have
 * this - I want a similar bar with similar options"), split out of useOracleChat at the function's
 * line ceiling: regenerate re-answers one answer in place - the main-side edit replaces it and
 * everything after it - so it runs as a turn (busy guard, cancel support, updated thread adopted in
 * place); branch forks a NEW thread at one answer and selects it, and the sidebar refresh shows the
 * fork beside its parent. Both are main-side (Ruling 4); the pure helpers they ride are unit-tested
 * (regenerationTarget / branchSlice).
 */
function useOracleTurnActions(opts: {
  selectionRef: RefObject<ChatIdentity | null>
  busy: boolean
  setBusy: (busy: boolean) => void
  setError: (message: string) => void
  applySelection: (conv: OracleConversation | null) => void
  refreshList: () => Promise<void>
  setScope: (scope: OracleScope) => void
}): { regenerate: (upTo: number) => void; branch: (upTo: number) => void; notice: string; clearNotice: () => void } {
  const { selectionRef, busy, setBusy, setError, applySelection, refreshList, setScope } = opts
  // Branch confirmation (owner, 2026-12-17: "it doesn't take you to that branch, it should"): the
  // fork of the LAST answer is content-identical to the thread you were on, so the pane switch is
  // invisible without a word. The notice rides the same slot as the error Alert, self-clears, and
  // is dismissible; a failure never claims a branch that did not happen.
  const [notice, setNotice] = useState('')
  const noticeTimer = useRef(0)
  const clearNotice = useCallback((): void => { window.clearTimeout(noticeTimer.current); setNotice('') }, [])
  useEffect(() => () => { window.clearTimeout(noticeTimer.current) }, [])
  const regenerate = useCallback((upTo: number): void => {
    const threadId = selectionRef.current?.threadId ?? null
    if (!threadId || busy) return
    setBusy(true); setError('')
    void window.eq.regenerateOracleTurn(threadId, upTo)
      .then(conv => { if (conv) applySelection(conv); void refreshList() })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'The answer could not be regenerated.'))
      .finally(() => setBusy(false))
  }, [busy, refreshList, applySelection, selectionRef, setBusy, setError])
  const branch = useCallback((upTo: number): void => {
    const threadId = selectionRef.current?.threadId ?? null
    if (!threadId) return
    void window.eq.branchOracleConversation(threadId, upTo)
      .then(conv => {
        if (conv) {
          applySelection(conv); setScope(conv.scope); setError('')
          setNotice('Branched - you are in the new thread')
          window.clearTimeout(noticeTimer.current)
          noticeTimer.current = window.setTimeout(() => setNotice(''), 5000)
        }
        void refreshList()
      })
      .catch(() => setError('Could not branch that conversation.'))
  }, [refreshList, applySelection, selectionRef, setScope, setError])
  return { regenerate, branch, notice, clearNotice }
}

export function useOracleChat(): UseOracleChat {
  const [conversation, setConversation] = useState<OracleConversation | null>(null)
  const [conversations, setConversations] = useState<OracleConversationSummary[]>([])
  const [scope, setScope] = useState<OracleScope>('all')
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<(ChatIdentity & { text: string }) | null>(null)
  const [pruned, setPruned] = useState(0)
  const [error, setError] = useState('')
  // The pane's chat identity as STATE, with a ref mirror for reading the CURRENT identity when a
  // late reply completes. Only applySelection ever changes either, so they cannot drift.
  const [selection, setSelection] = useState<ChatIdentity>({ threadId: null, instance: 0 })
  const selectionRef = useRef(selection)
  // Unsaved-chat identities are allocated from this counter, and it NEVER resets: selecting a
  // saved thread must not rewind it, or a later unsaved pane would reuse an identity that an
  // in-flight turn already carries (critic, 2026-12-17 - the saved-thread detour).
  const unsavedCounterRef = useRef(0)

  const applySelection = useCallback((conv: OracleConversation | null): void => {
    // Becoming unsaved allocates the NEXT identity from the monotonic counter, so neither a stale
    // echo nor a late reply from any previous unsaved instance can be adopted by it - and no
    // unsaved identity is ever reused, whatever the selection did in between.
    const next: ChatIdentity = conv
      ? { threadId: conv.id, instance: -1 }
      : { threadId: null, instance: (unsavedCounterRef.current += 1) }
    selectionRef.current = next
    setSelection(next)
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

  const send = useCallback(async (text: string, attachment?: OracleChatAttachment): Promise<boolean> => {
    if (busy || !text.trim()) return false
    const sentFrom = selectionRef.current
    setBusy(true); setError(''); setPending({ ...sentFrom, text: text.trim() })
    try {
      const result = await window.eq.chatOracle({ conversationId: sentFrom.threadId, text: text.trim(), scope, attachment })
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
  }, [busy, scope, refreshList, applySelection])

  const cancel = useCallback((): void => { void window.eq.cancelOracleChat().catch(() => setError('Could not cancel the answer.')) }, [])
  const { regenerate, branch, notice, clearNotice } = useOracleTurnActions({ selectionRef, busy, setBusy, setError, applySelection, refreshList, setScope })
  const newChat = useCallback((): void => { applySelection(null); setError('') }, [applySelection])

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
        if (selectionRef.current.threadId === id) applySelection(null)
        void refreshList()
      })
      .catch(() => setError(archive ? 'Could not archive that conversation.' : 'Could not delete that conversation.'))
  }, [refreshList, applySelection])
  const archive = useCallback((id: string): void => forget(id, true), [forget])
  const remove = useCallback((id: string): void => forget(id, false), [forget])

  return { conversation, conversations, scope, setScope, busy, pending: derivePendingEcho(pending, selection), pruned, error, setError, send, cancel, regenerate, branch, notice, clearNotice, newChat, select, rename, archive, remove }
}
