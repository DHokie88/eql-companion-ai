/**
 * Agent chat for Ask EQ Oracle: multi-turn conversations and their saved threads. Kept apart from
 * ./oracle (the connection, the one-shot question box, the community feed) because the chat is a
 * distinct concern that grew out of it. These types are shared by main (store + IPC), preload
 * (bridge) and renderer (view); the validation lives here so one set of rules guards every entry
 * point rather than being re-implemented - and re-broken - per surface.
 */
import { ORACLE_KINDS, type OracleCitation, type OracleScope } from './oracle'

/**
 * One turn of the conversation. `citations`, `mode`, `model` and `notice` are assistant-side; a
 * user turn carries text only. The assistant fields mirror OracleAnswer's so a rendered turn and
 * the old one-shot answer draw from exactly the same data.
 */
export interface OracleChatMessage {
  /** Opaque context fingerprint, never an installation path. Legacy turns remain display-only. */
  binding?: string
  id: string
  role: 'user' | 'assistant'
  text: string
  citations: OracleCitation[]
  mode?: 'ai' | 'sources' | 'local'
  model?: string
  notice?: string
  createdAt: number
}

/**
 * A thread: the unit the user resumes, renames, archives and deletes. `titleSource` records how
 * the title got there - 'auto' (a placeholder or AI naming) or 'user' (a manual rename). A user
 * rename is permanent: automatic titling only ever writes over 'auto', never 'user'. This is the
 * provenance rule Hermes' session titles follow (set_auto_title refuses to overwrite TitleSource.USER).
 */
export interface OracleConversation {
  id: string
  title: string
  titleSource: 'user' | 'auto'
  scope: OracleScope
  messages: OracleChatMessage[]
  createdAt: number
  updatedAt: number
  archived: boolean
}

/**
 * The list-row projection: everything the conversation list needs without shipping whole threads.
 * `preview` is the first user message, trimmed, so a row is recognisable at a glance.
 */
export interface OracleConversationSummary {
  id: string
  title: string
  scope: OracleScope
  updatedAt: number
  archived: boolean
  messageCount: number
  preview: string
}

/** What the renderer sends for one chat turn: a thread id (null starts a new one), the message,
 *  the scope for a thread that does not exist yet, and - optionally - a pasted screenshot that
 *  rides this one turn (see OracleChatAttachment). */
export interface OracleChatInput {
  conversationId: string | null
  text: string
  scope?: OracleScope
  attachment?: OracleChatAttachment
}

/**
 * A pasted screenshot riding ONE turn (owner, 2026-12-17: "lets add just screenshots for now -
 * ability to direct paste them in the chat box - no + needed"). EPHEMERAL by design: the image
 * serves its turn - the provider sends it as multimodal content - and the stored thread stays
 * text-only, so the conversation store never carries megabytes of base64.
 */
export interface OracleChatAttachment {
  name: string
  mime: string
  dataUrl: string
}

const ATTACHMENT_MIMES: readonly string[] = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']
/** Screenshots do not exceed this, and the bound keeps the provider's SSH stdin payload sane (the
 *  request JSON is piped through ssh to the model host - provider.ts). */
export const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024

/** The base64 body of a data URL that matches the declared mime, or null when it does not. */
function imageDataUrlBody(dataUrl: string, mime: string): string | null {
  const prefix = `data:${mime};base64,`
  if (!dataUrl.startsWith(prefix)) return null
  const b64 = dataUrl.slice(prefix.length)
  return /^[A-Za-z0-9+/]+={0,2}$/.test(b64) && b64.length % 4 === 0 ? b64 : null
}

/** The chip's label: the file's own name when it has one, trimmed and bounded. */
function attachmentName(value: unknown): string {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 80) : 'Screenshot'
}

/**
 * Validate one turn's attachment: an allow-listed image mime, a data URL that matches it, and a
 * decoded size within the cap. undefined/null pass through; anything else throws with a
 * user-facing reason. Pure and shared so the same rules guard the IPC entry point (Ruling 4) -
 * the renderer's paste handler is a convenience, never the guard.
 */
export function oracleChatAttachment(value: unknown): OracleChatAttachment | undefined {
  if (value === undefined || value === null) return undefined
  if (!value || typeof value !== 'object') throw new Error('An attachment must be an image')
  const a = value as Record<string, unknown>
  const mime = typeof a.mime === 'string' ? a.mime : ''
  if (!ATTACHMENT_MIMES.includes(mime)) throw new Error('Paste a screenshot - images only')
  const dataUrl = typeof a.dataUrl === 'string' ? a.dataUrl : ''
  const body = imageDataUrlBody(dataUrl, mime)
  if (body === null) throw new Error('The screenshot could not be read')
  if (Math.floor((body.length * 3) / 4) > MAX_ATTACHMENT_BYTES) {
    throw new Error(`That screenshot is over the ${Math.round(MAX_ATTACHMENT_BYTES / (1024 * 1024))}MB limit`)
  }
  return { name: attachmentName(a.name), mime, dataUrl }
}

/**
 * What one send resolves to. `conversation` is null when the thread was deleted mid-turn: the
 * turn's messages were discarded and the thread is NOT resurrected (critic, 2026-12-17).
 * `prunedCount` reports the retention evictions this commit caused, so the sidebar can say so
 * instead of silently discarding conversations.
 */
export interface OracleChatTurnResult {
  conversation: OracleConversation | null
  prunedCount: number
}

export const ORACLE_CHAT_IPC = {
  chat: 'oracle:chat',
  cancel: 'oracle:chat:cancel',
  current: 'oracle:chat:current',
  list: 'oracle:chat:list',
  get: 'oracle:chat:get',
  rename: 'oracle:chat:rename',
  archive: 'oracle:chat:archive',
  remove: 'oracle:chat:delete',
  // The per-answer action bar (owner, 2026-12-17): regenerate re-answers one answer in place;
  // branch forks a new thread at one answer. Both take { id, upTo } and hand back the whole thread.
  regenerate: 'oracle:chat:regenerate',
  branch: 'oracle:chat:branch',
  // A main -> renderer push (not an invoke): fires when background AI naming lands a thread title,
  // so the sidebar and header update without the first answer waiting on the naming call.
  renamed: 'oracle:chat:renamed'
} as const

/** The payload of the `renamed` push: which thread got a new title, and the title. */
export interface ConversationRenamed {
  conversationId: string
  title: string
}

const MAX_MESSAGE = 4000
const MAX_TITLE = 80
const ID_RE = /^[a-zA-Z0-9-]{1,80}$/

/** The reference scope a thread searches in. Defaults to 'all' when the caller names none. */
export function oracleChatScope(value: unknown): OracleScope {
  const scope = value ?? 'all'
  if (!ORACLE_KINDS.includes(scope as OracleScope)) throw new Error('Unknown reference source')
  return scope as OracleScope
}

/**
 * One chat turn: an existing thread id (or null to start a new one), the message, the scope for a
 * thread that does not exist yet, and an optional pasted screenshot - validated HERE, because the
 * renderer's paste handler is a convenience, never the guard. Same bounded-message rule the
 * one-shot question box uses.
 */
export function oracleChatRequest(input: unknown): { conversationId: string | null; text: string; scope: OracleScope; attachment?: OracleChatAttachment } {
  if (!input || typeof input !== 'object') throw new Error('Enter a message')
  const q = input as Record<string, unknown>
  if (q.conversationId !== null && q.conversationId !== undefined && !validId(q.conversationId)) throw new Error('Invalid conversation')
  if (typeof q.text !== 'string' || !q.text.trim() || q.text.length > MAX_MESSAGE) {
    throw new Error(`Enter a message of up to ${MAX_MESSAGE} characters`)
  }
  const attachment = oracleChatAttachment(q.attachment)
  // The attachment key is present only when one rides the turn: the request's shape stays exactly
  // as the pinned tests expect for ordinary turns.
  return {
    conversationId: typeof q.conversationId === 'string' ? q.conversationId : null,
    text: q.text.trim(),
    scope: oracleChatScope(q.scope),
    ...(attachment ? { attachment } : {})
  }
}

/** A conversation id, for the get / rename / archive / delete handlers. */
export function oracleConversationId(input: unknown): string {
  if (!validId(input)) throw new Error('Invalid conversation')
  return input as string
}

/** A user-chosen thread title. Bounded and trimmed; empty is rejected so a rename cannot blank one. */
export function oracleConversationTitle(input: unknown): string {
  if (typeof input !== 'string' || !input.trim() || input.length > MAX_TITLE) {
    throw new Error(`The title is limited to ${MAX_TITLE} characters`)
  }
  return input.trim()
}

/**
 * A thread id plus the index of one of its messages: the point a regenerate re-answers or a branch
 * forks from. Shape-only here - the handlers validate the index against the thread's actual
 * messages with the pure edits below, so one set of rules guards both operations.
 */
export function oracleTurnPointRequest(input: unknown): { id: string; upTo: number } {
  if (!input || typeof input !== 'object') throw new Error('Invalid conversation')
  const q = input as Record<string, unknown>
  const id = oracleConversationId(q.id)
  if (typeof q.upTo !== 'number' || !Number.isInteger(q.upTo) || q.upTo < 0) throw new Error('Invalid message')
  return { id, upTo: q.upTo }
}

/**
 * Regenerate's pure edit: the question an answer replies to, the history before it, and the prefix
 * the new answer replaces (everything up to and including the question). Null when `index` is not
 * an answer that follows a question. Linear-thread semantics: regenerating an answer replaces it
 * AND everything after it.
 */
export function regenerationTarget(messages: readonly OracleChatMessage[], index: number): { question: string; history: OracleChatMessage[]; prefix: OracleChatMessage[] } | null {
  if (index <= 0 || index >= messages.length) return null
  if (messages[index].role !== 'assistant' || messages[index - 1].role !== 'user') return null
  return { question: messages[index - 1].text, history: messages.slice(0, index - 1), prefix: messages.slice(0, index) }
}

/**
 * Branch's pure edit: the thread up to AND INCLUDING `upTo`, which must be an answer - a branch
 * forks a conversation AT an answer, never mid-question. Null for any invalid point.
 */
export function branchSlice(messages: readonly OracleChatMessage[], upTo: number): OracleChatMessage[] | null {
  if (upTo < 0 || upTo >= messages.length) return null
  if (messages[upTo].role !== 'assistant') return null
  return messages.slice(0, upTo + 1)
}

/**
 * The whole thread as plain text for the action bar's COPY FULL THREAD: a readable You/Oracle
 * transcript, one blank line between turns, citations left out (the text IS the answer). Pure and
 * shared so the format is unit-testable, the way combat's copy serializers are.
 */
export function threadTranscript(messages: readonly OracleChatMessage[]): string {
  return messages.map(m => `${m.role === 'user' ? 'You' : 'Oracle'}: ${m.text}`).join('\n\n')
}

/**
 * A branch thread's title: the source title marked "(branch)", so the sidebar row and the pane can
 * never mistake a fork for its parent - four identical rows made "which thread am I in"
 * unanswerable (owner, 2026-12-17: "the original thread I'm still in - or at least that's what
 * highlighted on the left"). The marker never stacks: branching a branch re-marks the base title.
 */
export function branchTitle(source: string): string {
  return `${source.trim().replace(/\s*\(branch\)$/, '')} (branch)`
}

const TITLE_INVISIBLE_RE = /[\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/

// A code-point test rather than a regex, so eslint's no-control-regex stays quiet. Whitespace
// controls (tab, newline, CR) survive so the \s+ collapse turns them into single spaces instead of
// deleting a word boundary.
function isControlChar(ch: string): boolean {
  if (ch === '\t' || ch === '\n' || ch === '\r') return false
  const cp = ch.codePointAt(0) ?? 0
  return cp <= 0x1f || cp === 0x7f
}

/**
 * The stored form of a title: drop control characters and zero-width / bidi / object-replacement
 * code points, collapse whitespace runs, trim, and cap the length. Borrowed from Hermes'
 * sanitize_title so a thread name is always one clean line. It lives here - pure and shared - rather
 * than in the store, so it is unit-testable without Electron.
 */
export function sanitizeTitle(title: string): string {
  const kept = Array.from(title).filter(ch => !isControlChar(ch) && !TITLE_INVISIBLE_RE.test(ch))
  const cleaned = kept.join('').replace(/\s+/g, ' ').trim()
  return cleaned.length > MAX_TITLE ? cleaned.slice(0, MAX_TITLE).trim() : cleaned
}

/**
 * The retention cap for saved threads. Exported so the sidebar can state the bound in copy instead
 * of hiding a silent eviction (critic, 2026-12-17).
 */
export const ORACLE_MAX_CONVERSATIONS = 200

/**
 * Retention with a declared order: when the store is over the cap, evict archived threads first
 * (oldest among them - the user set them aside), then open threads (oldest first), so the most
 * recently active work is the last thing standing. Returns the ids to remove; the caller commits
 * the turn first and excludes the committing thread from the candidates.
 */
export function orderedEvictions(threads: { id: string; archived: boolean; updatedAt: number }[], max: number): string[] {
  const over = threads.length - max
  if (over <= 0) return []
  const queue = [
    ...threads.filter(t => t.archived).sort((a, b) => a.updatedAt - b.updatedAt),
    ...threads.filter(t => !t.archived).sort((a, b) => a.updatedAt - b.updatedAt)
  ]
  return queue.slice(0, over).map(t => t.id)
}

/**
 * Resolve dependent follow-ups before retrieval. A follow-up that carries no searchable terms of
 * its own ("And what about that?" after "And what about it?") rides the thread's recent user
 * questions - newest first, bounded - so a pronoun chain keeps the anchored subject instead of
 * losing it after one turn. Returns the widened queries to try, in order; the caller stops at the
 * first that retrieves, and the scope is never widened past the one the user picked. A search
 * miss alone is never permission to attach earlier evidence: a self-contained question that
 * misses is a genuine miss (critic, 2026-12-17).
 */
export function followupCandidates(text: string, history: OracleChatMessage[], limit = 3): string[] {
  const questions: string[] = []
  for (let i = history.length - 1; i >= 0 && questions.length < limit; i--) {
    const m = history[i]
    if (m?.role === 'user' && m.text.trim()) questions.push(m.text)
  }
  return questions.map(q => `${q} ${text}`)
}

function validId(value: unknown): boolean {
  return typeof value === 'string' && ID_RE.test(value)
}
