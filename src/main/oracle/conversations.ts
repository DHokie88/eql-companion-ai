/**
 * Conversation persistence for the Ask EQ Oracle chat. Threads live in an electron-store file
 * outside the repo (userData), the same pattern as the oracle-connection store: main owns the data
 * and the renderer only ever sees what an IPC handler hands it (Ruling 4 - the renderer never
 * touches the store). Title hygiene lives in shared/oracleChat (pure, testable) and is imported
 * from here. This is the full store API: the chat commits turns against the latest stored record, and the
 * conversation list reads and manages them (list/get/rename/archive/delete).
 */
import { randomUUID } from 'node:crypto'
import Store from 'electron-store'
import type { OracleScope } from '../../shared/oracle'
import { ORACLE_MAX_CONVERSATIONS, orderedEvictions, sanitizeTitle, type OracleChatMessage, type OracleChatTurnResult, type OracleConversation, type OracleConversationSummary } from '../../shared/oracleChat'

const PLACEHOLDER_TITLE = 'New conversation'
const TITLE_SNIPPET = 40
const PREVIEW_LENGTH = 120

type ConversationStore = Store<{ conversations: OracleConversation[] }>
let store: ConversationStore | undefined
function conversationStore(): ConversationStore {
  return store ??= new Store<{ conversations: OracleConversation[] }>({ name: 'oracle-conversations', defaults: { conversations: [] } })
}

/** The list-row projection: a thread reduced to what the sidebar needs, never the whole message set. */
function toSummary(c: OracleConversation): OracleConversationSummary {
  const first = c.messages.find(m => m.role === 'user')
  return {
    id: c.id,
    title: c.title,
    scope: c.scope,
    updatedAt: c.updatedAt,
    archived: c.archived,
    messageCount: c.messages.length,
    preview: first ? first.text.slice(0, PREVIEW_LENGTH) : ''
  }
}

/** Threads newest-first. Archived threads are hidden unless asked for, so the sidebar shows live work. */
export function listConversations(includeArchived = false): OracleConversationSummary[] {
  return conversationStore().get('conversations')
    .filter(c => includeArchived || !c.archived)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map(toSummary)
}

export function getConversation(id: string): OracleConversation | undefined {
  return conversationStore().get('conversations').find(c => c.id === id)
}

/** The most recently active open thread, so reopening the tab resumes where the user left off. */
export function latestConversation(): OracleConversation | undefined {
  const open = conversationStore().get('conversations').filter(c => !c.archived)
  return open.length ? open.reduce((a, b) => (a.updatedAt >= b.updatedAt ? a : b)) : undefined
}

/**
 * Commit one completed turn - the only path that creates or grows a thread. The messages land
 * against the LATEST stored record, so a rename, an archive, or an AI title that landed mid-turn
 * survives the commit, and a thread deleted mid-turn stays deleted: its id is never upserted back
 * (critic, 2026-12-17). A null conversationId starts a new thread, created only now, so a cancelled
 * or failed turn leaves no empty row for latestConversation() to auto-resume. Retention is declared
 * and reported: over the cap, archived threads are evicted first (oldest among them), then open
 * threads oldest-first, and prunedCount lets the sidebar say so instead of discarding silently.
 */
export function commitTurn(conversationId: string | null, scope: OracleScope, messages: OracleChatMessage[]): OracleChatTurnResult {
  const all = conversationStore().get('conversations')
  let conv: OracleConversation
  if (conversationId !== null) {
    const latest = all.find(c => c.id === conversationId)
    if (!latest) return { conversation: null, prunedCount: 0 }
    conv = latest
    conv.scope = scope
  } else {
    const now = Date.now()
    conv = { id: randomUUID(), title: PLACEHOLDER_TITLE, titleSource: 'auto', scope, messages: [], createdAt: now, updatedAt: now, archived: false }
    all.push(conv)
  }
  conv.messages.push(...messages)
  conv.updatedAt = Date.now()
  // An untilted thread takes a placeholder title from its first question. A user rename
  // (titleSource 'user') and any later title are never overwritten by this.
  if (conv.titleSource !== 'user' && conv.title === PLACEHOLDER_TITLE) {
    const first = conv.messages.find(m => m.role === 'user')
    if (first) conv.title = sanitizeTitle(first.text.slice(0, TITLE_SNIPPET)) || PLACEHOLDER_TITLE
  }
  const evictions = new Set(orderedEvictions(all, ORACLE_MAX_CONVERSATIONS).filter(id => id !== conv.id))
  conversationStore().set('conversations', evictions.size ? all.filter(c => !evictions.has(c.id)) : all)
  return { conversation: conv, prunedCount: evictions.size }
}

export function saveConversation(conv: OracleConversation): void {
  const all = conversationStore().get('conversations')
  const idx = all.findIndex(c => c.id === conv.id)
  if (idx >= 0) all[idx] = conv
  else all.push(conv)
  conversationStore().set('conversations', all)
}

/**
 * Rename a thread. A user-provenance title: it is stored cleaned, and every later automatic title
 * (the placeholder above, AI naming in a later phase) leaves a 'user' titleSource alone - the rule
 * Hermes' session titles follow, so a name the user chose is never silently replaced.
 */
export function renameConversation(id: string, title: string): OracleConversation | undefined {
  const conv = getConversation(id)
  if (!conv) return undefined
  conv.title = sanitizeTitle(title) || conv.title
  conv.titleSource = 'user'
  // updatedAt is deliberately not stamped, the rule applyAutoTitle follows: a rename is title
  // metadata, not activity, so the sidebar keeps ordering by use and the row updates in place.
  saveConversation(conv)
  return conv
}

/**
 * Apply an AI-generated title while a thread is still automatically titled. A user rename
 * (titleSource 'user') is never overwritten - the provenance rule Hermes' session titles follow.
 * updatedAt is deliberately not stamped: auto-naming is metadata, not activity, so the thread keeps
 * its place in the list. Returns the updated thread, or undefined when it is gone or the user renamed
 * it while naming was in flight.
 */
export function applyAutoTitle(id: string, title: string): OracleConversation | undefined {
  const conv = getConversation(id)
  if (!conv || conv.titleSource === 'user') return undefined
  const cleaned = sanitizeTitle(title)
  if (!cleaned) return undefined
  conv.title = cleaned
  saveConversation(conv)
  return conv
}

/** Archive is a soft hide (the thread stays on disk, out of the default list); delete is permanent. */
export function setArchived(id: string, archived: boolean): OracleConversation | undefined {
  const conv = getConversation(id)
  if (!conv) return undefined
  conv.archived = archived
  conv.updatedAt = Date.now()
  saveConversation(conv)
  return conv
}

export function deleteConversation(id: string): boolean {
  const all = conversationStore().get('conversations')
  const next = all.filter(c => c.id !== id)
  if (next.length === all.length) return false
  conversationStore().set('conversations', next)
  return true
}
