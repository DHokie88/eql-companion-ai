import { randomUUID } from 'node:crypto'
import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import type { OracleAnswer, OracleCitation, OracleScope } from '../../shared/oracle'
import {
  ORACLE_CHAT_IPC, branchSlice, branchTitle, followupCandidates, oracleChatRequest, oracleConversationId, oracleConversationTitle,
  oracleTurnPointRequest, regenerationTarget,
  type OracleChatAttachment, type OracleChatMessage, type OracleChatTurnResult, type OracleConversation, type OracleConversationSummary
} from '../../shared/oracleChat'
import { searchReferences } from '../oracle/client'
import { terms } from '../oracle/search'
import { connection } from '../oracle/connection'
import * as conversations from '../oracle/conversations'
import { completionText, requestLocalModel } from '../oracle/provider'
import { groundedAnswer, oracleChatMessages, sourcesAnswer } from '../oracle/prompt'
import { generateTitle } from '../oracle/titleNaming'
import { sendToMain } from '../windows'

// One in-flight answer per window, mirroring the one-shot ask handler: a second question while one
// is running is refused, and cancel aborts the running one. Keyed by the sender (webContents) id.
const active = new Map<number, AbortController>()
function mainFrame(event: IpcMainInvokeEvent): void {
  if (event.senderFrame !== event.sender.mainFrame) throw new Error('Assistant requests must come from the main window')
}
function assistantMessage(answer: OracleAnswer): OracleChatMessage {
  return { id: randomUUID(), role: 'assistant', text: answer.answer, citations: answer.citations, mode: answer.mode, model: answer.model, notice: answer.notice, createdAt: Date.now() }
}

// Retrieve-then-answer for one turn. Kept separate from chat() so each stays well under the
// complexity ceiling: the search/cancel flow here and the thread bookkeeping there.
// One retrieve-then-answer turn. The options object keeps the signature inside max-params now
// that a pasted screenshot can ride the turn (owner, 2026-12-17).
async function answerFor(turn: {
  history: OracleChatMessage[]; question: string; citations: OracleCitation[]
  abort: AbortController; attachment?: OracleChatAttachment
}): Promise<OracleAnswer> {
  const { history, question, citations, abort, attachment } = turn
  // A pasted screenshot is evidence even when the question retrieved nothing: the image turn
  // reaches the model, and groundedAnswer's image path stands the reading on the screenshot.
  if (!citations.length && !attachment) return sourcesAnswer([])
  try {
    const c = connection()
    const response = await requestLocalModel(c, {
      body: { model: c.model, messages: oracleChatMessages(history, question, citations, attachment), temperature: 0.15, max_tokens: 1200, chat_template_kwargs: { enable_thinking: false } }
    }, abort.signal)
    if (abort.signal.aborted) throw new Error('Answer cancelled.')
    return groundedAnswer(completionText(response), citations, c.model, Boolean(attachment))
  } catch (error) {
    if (abort.signal.aborted) throw new Error('Answer cancelled.')
    return sourcesAnswer(citations, error instanceof Error ? error.message : 'The local model is unavailable.')
  }
}

// How many of the thread's recent user questions a term-less follow-up may ride, newest first.
const FOLLOWUP_LOOKBACK = 3

/**
 * Retrieve this turn's citations. The question searches itself; a follow-up that carries NO
 * searchable terms of its own ("And what about that?" after "And what about it?") widens to the
 * thread's recent user questions, bounded, stopping at the first hit - so a pronoun chain keeps
 * the anchored subject (critic, 2026-12-17). A self-contained question that misses is a genuine
 * miss: a search miss alone is never permission to attach earlier evidence, and the widening
 * stays inside the scope the user picked. Citation numbering stays turn-local by construction.
 */
async function retrieveCitations(question: string, scope: OracleScope, history: OracleChatMessage[]): Promise<OracleCitation[]> {
  const direct = await searchReferences(question, scope)
  if (direct.length || !history.length || terms(question).length) return direct
  for (const widened of followupCandidates(question, history, FOLLOWUP_LOOKBACK)) {
    const results = await searchReferences(widened, scope)
    if (results.length) return results
  }
  return direct
}

// Name a thread in the background after its first exchange. Best-effort and non-blocking: the chat
// handler fires this with `void` and returns the answer immediately. A generated title is applied
// only while the thread is still auto-titled, then pushed to the renderer so the sidebar updates.
async function nameThread(conv: OracleConversation): Promise<void> {
  try {
    const title = await generateTitle(conv.messages, connection())
    if (!title) return
    const updated = conversations.applyAutoTitle(conv.id, title)
    if (updated) sendToMain(ORACLE_CHAT_IPC.renamed, { conversationId: conv.id, title: updated.title })
  } catch {
    /* naming is best-effort; the placeholder title stands */
  }
}

async function chat(event: IpcMainInvokeEvent, input: unknown): Promise<OracleChatTurnResult> {
  mainFrame(event)
  const req = oracleChatRequest(input)
  const sender = event.sender.id
  if (active.has(sender)) throw new Error('Wait for the current answer or cancel it first')
  const abort = new AbortController()
  const cancel = (): void => abort.abort()
  active.set(sender, abort)
  event.sender.once('destroyed', cancel)
  try {
    const existing = req.conversationId ? conversations.getConversation(req.conversationId) : undefined
    const history = existing?.messages ?? []
    const citations = await retrieveCitations(req.text, req.scope, history)
    if (abort.signal.aborted) throw new Error('Answer cancelled.')
    const assistant = await answerFor({ history, question: req.text, citations, abort, attachment: req.attachment })
    const userMessage: OracleChatMessage = { id: randomUUID(), role: 'user', text: req.text, citations: [], createdAt: Date.now() }
    // The turn commits against the LATEST stored record (critic, 2026-12-17): a rename, an archive
    // or an AI title that landed mid-turn survives the commit, and a thread deleted mid-turn is
    // never resurrected. The thread itself is created only here, after a successful answer, so a
    // cancelled or failed turn leaves no empty "New conversation" row for latestConversation() to
    // auto-resume. The header's scope picker is authoritative for this turn.
    const commit = conversations.commitTurn(req.conversationId, req.scope, [userMessage, assistantMessage(assistant)])
    // Phase 3: after the first real exchange (two messages), name the thread in the background so
    // the answer is never delayed for it. Only while auto-titled - a user rename is never overwritten.
    if (commit.conversation && commit.conversation.titleSource !== 'user' && commit.conversation.messages.length === 2) void nameThread(commit.conversation)
    return { conversation: commit.conversation, prunedCount: commit.prunedCount }
  } finally {
    active.delete(sender)
    event.sender.removeListener('destroyed', cancel)
  }
}

// The per-answer action bar (owner, 2026-12-17 - "after each answer you have this - I want a
// similar bar with similar options"): regenerate re-answers ONE answer in place - it is a turn, so
// it shares the one-answer-in-flight guard and the cancel - and branch forks a NEW thread at one
// answer. Both are main-side edits of the stored thread; the renderer never reassembles it (Ruling 4).
async function regenerate(event: IpcMainInvokeEvent, input: unknown): Promise<OracleConversation | null> {
  mainFrame(event)
  const { id, upTo } = oracleTurnPointRequest(input)
  const sender = event.sender.id
  if (active.has(sender)) throw new Error('Wait for the current answer or cancel it first')
  const conv = conversations.getConversation(id)
  if (!conv) return null
  const target = regenerationTarget(conv.messages, upTo)
  if (!target) throw new Error('Pick one of the answers to regenerate')
  const abort = new AbortController()
  const cancel = (): void => abort.abort()
  active.set(sender, abort)
  event.sender.once('destroyed', cancel)
  try {
    const citations = await retrieveCitations(target.question, conv.scope, target.history)
    if (abort.signal.aborted) throw new Error('Answer cancelled.')
    const assistant = await answerFor({ history: target.history, question: target.question, citations, abort })
    const updated: OracleConversation = { ...conv, messages: [...target.prefix, assistantMessage(assistant)], updatedAt: Date.now() }
    conversations.saveConversation(updated)
    return updated
  } finally {
    active.delete(sender)
    event.sender.removeListener('destroyed', cancel)
  }
}

function branch(event: IpcMainInvokeEvent, input: unknown): OracleConversation | null {
  mainFrame(event)
  const { id, upTo } = oracleTurnPointRequest(input)
  const conv = conversations.getConversation(id)
  if (!conv) return null
  const messages = branchSlice(conv.messages, upTo)
  if (!messages) return null
  const now = Date.now()
  // A branch keeps the source thread's scope but is its own record, titled with a "(branch)" marker
  // so the sidebar can never mistake a fork for its parent (owner, 2026-12-17 - four identical
  // rows made "which thread am I in" unanswerable). titleSource 'auto' lets background naming
  // refine it later, and a user rename of either thread never follows.
  // Retention eviction stays with commitTurn - a branch over the cap is reclaimed on the next turn.
  const branched: OracleConversation = { id: randomUUID(), title: branchTitle(conv.title), titleSource: 'auto', scope: conv.scope, messages, createdAt: now, updatedAt: now, archived: false }
  conversations.saveConversation(branched)
  return branched
}

function asObject(input: unknown): Record<string, unknown> {
  return (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
}

export function registerOracleChatIpc(): void {
  ipcMain.handle(ORACLE_CHAT_IPC.chat, chat)
  ipcMain.handle(ORACLE_CHAT_IPC.cancel, (event: IpcMainInvokeEvent): void => { mainFrame(event); active.get(event.sender.id)?.abort() })
  // The per-answer action bar: both hand back the whole thread (null when it is gone), so the pane
  // adopts the result and the sidebar refreshes from it.
  ipcMain.handle(ORACLE_CHAT_IPC.regenerate, regenerate)
  ipcMain.handle(ORACLE_CHAT_IPC.branch, branch)
  ipcMain.handle(ORACLE_CHAT_IPC.current, (event: IpcMainInvokeEvent): OracleConversation | null => {
    mainFrame(event)
    return conversations.latestConversation() ?? null
  })
  // Conversation management (phase 2): the sidebar list, and resume / rename / archive / delete.
  // There is no "create" channel (critic, 2026-12-17): the first successful send creates the
  // thread, so a cancelled or failed turn can never leave an empty row behind.
  ipcMain.handle(ORACLE_CHAT_IPC.list, (event: IpcMainInvokeEvent): OracleConversationSummary[] => {
    mainFrame(event)
    return conversations.listConversations()
  })
  ipcMain.handle(ORACLE_CHAT_IPC.get, (event: IpcMainInvokeEvent, input: unknown): OracleConversation | null => {
    mainFrame(event)
    return conversations.getConversation(oracleConversationId(input)) ?? null
  })
  ipcMain.handle(ORACLE_CHAT_IPC.rename, (event: IpcMainInvokeEvent, input: unknown): OracleConversation | null => {
    mainFrame(event)
    const o = asObject(input)
    return conversations.renameConversation(oracleConversationId(o.id), oracleConversationTitle(o.title)) ?? null
  })
  ipcMain.handle(ORACLE_CHAT_IPC.archive, (event: IpcMainInvokeEvent, input: unknown): OracleConversation | null => {
    mainFrame(event)
    const o = asObject(input)
    return conversations.setArchived(oracleConversationId(o.id), o.archived === true) ?? null
  })
  ipcMain.handle(ORACLE_CHAT_IPC.remove, (event: IpcMainInvokeEvent, input: unknown): boolean => {
    mainFrame(event)
    return conversations.deleteConversation(oracleConversationId(input))
  })
}
