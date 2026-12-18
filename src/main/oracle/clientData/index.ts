import { throwIfAborted } from './abort'
import { parseQuestion } from './question'
import { runRoute } from './routes'
import type { ClientEvidenceQuery, ClientEvidenceRecord } from './types'

export type { ClientEvidenceIntent, ClientEvidenceKind, ClientEvidenceQuery, ClientEvidenceRecord, ClientEvidenceRoute, SpellNameQuery } from './types'
export { DEFAULT_EVALUATION_LEVEL, DETAIL_CANDIDATE_CAP, MAX_PAGES, PAGE_SIZE, SEARCH_CAP, SPELL_ATTRIBUTION } from './types'

/** Injected seam: targeted tests drive the real in-process query engine; production passes the live service. */
export function createClientEvidence(query: ClientEvidenceQuery): (question: string, signal: AbortSignal) => Promise<ClientEvidenceRecord[]> {
  return async (question: string, signal: AbortSignal): Promise<ClientEvidenceRecord[]> => {
    throwIfAborted(signal)
    const intent = parseQuestion(question)
    if (!intent.relevant) return []
    return await runRoute(query, intent, signal)
  }
}

/**
 * Production entry. Irrelevant questions and aborted signals are answered BEFORE the
 * Spell Library module (and with it Electron) is imported, and the service is
 * resolved exactly once per relevant question.
 */
export async function clientEvidence(question: string, signal: AbortSignal): Promise<ClientEvidenceRecord[]> {
  throwIfAborted(signal)
  if (!parseQuestion(question).relevant) return []
  const { spellLibrary } = await import('../../spellLibrary')
  const library = spellLibrary()
  const seam: ClientEvidenceQuery = async <T>(method: string, query: object): Promise<T> => library.query<T>(method, query)
  return createClientEvidence(seam)(question, signal)
}