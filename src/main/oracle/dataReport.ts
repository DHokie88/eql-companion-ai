import { createHash } from 'node:crypto'
import type { CharacterRef } from '../../shared/types'
import type { SaveRequest } from '../../shared/oracleData'
import type { OracleChatMessage } from '../../shared/oracleChat'

/** Deliberate saves survive a model/scope change; chat history has stricter isolation. */
export function workspaceScope(root: string, character: CharacterRef | null): string {
  return createHash('sha256').update(JSON.stringify([root, character?.name, character?.server])).digest('hex')
}
export function savedReport(request: Extract<SaveRequest, { kind: 'report' }>, messages: OracleChatMessage[], binding: string) {
  const reply = messages[request.index]
  if (reply?.role !== 'assistant' || reply.id !== request.message || reply.binding !== binding) {
    throw new Error('Answer changed or belongs to another context. Ask again before saving.')
  }
  const sources = reply.citations.map(c => [`[${c.number}] ${c.title}`, c.date, c.attribution, c.url, c.text].filter(Boolean).join('\n'))
  const date = new Date(reply.createdAt).toISOString()
  const topic = reply.citations[0]?.title ?? 'Answer'
  const text = [date, reply.text, reply.notice, ...sources].filter(Boolean).join('\n\n')
  return { title: `Report - ${topic.slice(0, 72)} - ${date.slice(0, 10)}`, text }
}
