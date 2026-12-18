import type { OracleAnswer } from '../../shared/oracle'
import { followupCandidates, type OracleChatAttachment, type OracleChatMessage } from '../../shared/oracleChat'
import { gatherEvidence, historyFor, type EvidenceRequest, type Readers } from './evidenceBroker'
import { groundedAnswer, oracleChatMessages, sourcesAnswer } from './prompt'
import { terms } from './search'
import { classifyQuestion } from './personal/router'

export interface Context { binding: string; epoch: string }
export interface TurnInput extends EvidenceRequest {
  history: OracleChatMessage[]
  attachment?: OracleChatAttachment
  regenerateBinding?: string
}
export interface AnswerDependencies {
  context: () => Promise<Context>
  readers: Readers
  model: string | null
  complete: (messages: ReturnType<typeof oracleChatMessages>) => Promise<string>
}

function changed(): never { throw new Error('Character, source or model changed. Ask again in the current context.') }

/** Reject policy or subject changes that happen while the engine resolves the active combo. */
export async function stableContext(epoch: () => string, readBinding: () => Promise<string>): Promise<Context> {
  const before = epoch()
  const binding = await readBinding()
  if (before !== epoch()) changed()
  return { binding, epoch: before }
}

async function check(input: TurnInput, deps: AnswerDependencies, initial: Context): Promise<void> {
  input.signal.throwIfAborted()
  const current = await deps.context()
  input.signal.throwIfAborted()
  if (current.binding !== initial.binding || current.epoch !== initial.epoch) changed()
}

async function retrieve(input: TurnInput, deps: AnswerDependencies, initial: Context, history: OracleChatMessage[]) {
  const { question, signal, scope } = input
  const candidates = terms(question).length ? [] : followupCandidates(question, history)
  let result = await gatherEvidence({ question, scope, signal }, deps.readers)
  for (const next of candidates) {
    if (result.citations.length) break
    await check(input, deps, initial)
    result = await gatherEvidence({ question: next, scope, signal }, deps.readers)
  }
  return result
}

async function answer(input: TurnInput, deps: AnswerDependencies, history: OracleChatMessage[],
  evidence: Awaited<ReturnType<typeof gatherEvidence>>): Promise<OracleAnswer> {
  const { citations } = evidence
  if (!input.attachment && input.scope !== 'all' && input.scope !== 'character') {
    return answerFromModel(input, deps, history, citations)
  }
  const intent = classifyQuestion(input.question).intent
  if (!input.attachment && intent === 'clarification') {
    return { mode: 'local', citations: [], answer: 'Which next step do you mean: a quest, epic, level, AA, or gear upgrade?' }
  }
  if (!input.attachment && intent === 'combat-best-dps') {
    const personal = citations.find(c => c.id.startsWith('combat:personal-best:'))
    const gap = citations.find(c => c.attribution === 'personal oracle' && /data gap/i.test(c.title))
    const result = personal ?? gap
    if (result) return { mode: 'local', citations: [result], answer: `${result.text} [${result.number}]` }
    return { mode: 'local', citations: [], answer: 'I could not read enough of your combat history to determine your personal best DPS.' }
  }
  return answerFromModel(input, deps, history, citations)
}

async function answerFromModel(input: TurnInput, deps: AnswerDependencies, history: OracleChatMessage[], citations: Awaited<ReturnType<typeof gatherEvidence>>['citations']): Promise<OracleAnswer> {
  if (!citations.length && !input.attachment) return sourcesAnswer([])
  if (!deps.model) return sourcesAnswer(citations, 'Configure a trusted model in Preferences under Assistant for AI answers.')
  try {
    const text = await deps.complete(oracleChatMessages(history, input.question, citations, input.attachment))
    return groundedAnswer(text, citations, deps.model, Boolean(input.attachment))
  } catch (err) {
    return sourcesAnswer(citations, err instanceof Error ? err.message : 'The model is unavailable.')
  }
}

/** Validate before sending facts to the selected model AND before saving or displaying its reply. */
export async function answerTurn(input: TurnInput, deps: AnswerDependencies): Promise<{ answer: OracleAnswer; binding: string }> {
  input.signal.throwIfAborted()
  const initial = await deps.context()
  if ('regenerateBinding' in input && input.regenerateBinding !== initial.binding) changed()
  const history = historyFor(input.history, initial.binding)
  const evidence = await retrieve(input, deps, initial, history)
  await check(input, deps, initial)
  const result = await answer(input, deps, history, evidence)
  await check(input, deps, initial)
  if (evidence.notice) result.notice = [result.notice, evidence.notice].filter(Boolean).join(' ')
  return { answer: result, binding: initial.binding }
}
