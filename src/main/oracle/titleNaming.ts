import { completionText, requestLocalModel } from './provider'
import { sanitizeTitle, type OracleChatMessage } from '../../shared/oracleChat'
import type { OracleConnection } from '../../shared/oracle'

const TITLE_SYSTEM = 'You generate concise thread titles for a chat assistant. Reply with the title only.'

/**
 * Clean a raw model response into a storable title: first line only, surrounding quotes and
 * whitespace stripped, then the shared title hygiene. Pure and separate from the model call so the
 * naming contract is unit-testable without a live model.
 */
export function cleanGeneratedTitle(text: string): string {
  const newline = text.indexOf('\n')
  const firstLine = newline === -1 ? text : text.slice(0, newline)
  return sanitizeTitle(firstLine.trim().replace(/^["'\s]+/, '').replace(/["'\s]+$/, ''))
}

/**
 * Ask the local model for a short title for a thread, from its first user question. Best-effort by
 * design: returns null when there is nothing to name from or the model does not answer, and the
 * caller keeps the placeholder title. Naming refines the placeholder - it is never a gate on the
 * answer, and a user rename always wins (the caller applies it through applyAutoTitle, which refuses
 * to overwrite a 'user' titleSource).
 */
export async function generateTitle(history: OracleChatMessage[], connection: OracleConnection): Promise<string | null> {
  const firstUser = history.find(m => m.role === 'user')
  if (!firstUser) return null
  const response = await requestLocalModel(connection, {
    body: {
      model: connection.model,
      messages: [
        { role: 'system', content: TITLE_SYSTEM },
        { role: 'user', content: `Give this conversation a short title (3 to 7 words). The user asked: ${firstUser.text.slice(0, 600)}` }
      ],
      temperature: 0.2,
      max_tokens: 24,
      chat_template_kwargs: { enable_thinking: false }
    }
  })
  return cleanGeneratedTitle(completionText(response)) || null
}
