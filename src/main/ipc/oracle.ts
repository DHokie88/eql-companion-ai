import { app, ipcMain, shell, type IpcMainInvokeEvent } from 'electron'
import { ORACLE_IPC, oracleQuestion, oracleSourceUrl, type CommunityQuery } from '../../shared/oracle'
import { closeOracleWorker, communityFeed, searchReferences } from '../oracle/client'
import { connection } from '../oracle/connection'
import { completionText, requestLocalModel } from '../oracle/provider'
import { groundedAnswer, oracleMessages, sourcesAnswer } from '../oracle/prompt'
import { registerOracleRefresh } from '../oracle/refresh'

const active = new Map<number, { id: string; abort: AbortController }>()
function mainFrame(event: IpcMainInvokeEvent): void {
  if (event.senderFrame !== event.sender.mainFrame) throw new Error('Assistant requests must come from the main window')
}
function feedQuery(input: unknown): CommunityQuery {
  const q = (input ?? {}) as CommunityQuery
  if (!q || typeof q !== 'object') throw new Error('Invalid news filters')
  if (q.scope && !['all', 'official', 'guild'].includes(q.scope)) throw new Error('Invalid server filter')
  if (q.category && !['all', 'patches', 'highlights', 'issues', 'classes', 'guides', 'events'].includes(q.category)) throw new Error('Invalid news category')
  if (q.query !== undefined && (typeof q.query !== 'string' || q.query.length > 200)) throw new Error('Search is limited to 200 characters')
  validatePages(q)
  return { scope: q.scope, category: q.category, query: q.query, offset: q.offset, limit: q.limit }
}
function validatePages(q: CommunityQuery): void {
  for (const n of [q.offset, q.limit]) if (n !== undefined && (!Number.isSafeInteger(n) || n < 0)) throw new Error('Invalid news page')
}
async function ask(event: IpcMainInvokeEvent, input: unknown): Promise<import('../../shared/oracle').OracleAnswer> {
  mainFrame(event)
  const q = oracleQuestion(input)
  const sender = event.sender.id
  if (active.has(sender)) throw new Error('Wait for the current answer or cancel it first')
  const abort = new AbortController()
  const cancel = (): void => abort.abort()
  active.set(sender, { id: q.id, abort })
  event.sender.once('destroyed', cancel)
  try {
    const citations = await searchReferences(q.question, q.scope)
    if (abort.signal.aborted) throw new Error('Question cancelled.')
    if (!citations.length) return sourcesAnswer([])
    try {
      const c = connection()
      const response = await requestLocalModel(c, { body: { model: c.model, messages: oracleMessages(q.question, citations),
        temperature: 0.15, max_tokens: 1200, chat_template_kwargs: { enable_thinking: false } } }, abort.signal)
      if (abort.signal.aborted) throw new Error('Question cancelled.')
      return groundedAnswer(completionText(response), citations, c.model)
    } catch (error) {
      if (abort.signal.aborted) throw new Error('Question cancelled.')
      return sourcesAnswer(citations, error instanceof Error ? error.message : 'The local model is unavailable.')
    }
  } finally { active.delete(sender); event.sender.removeListener('destroyed', cancel) }
}

export function registerOracleIpc(): void {
  registerOracleRefresh(connection)
  ipcMain.handle(ORACLE_IPC.feed, (event, input: unknown) => { mainFrame(event); return communityFeed(feedQuery(input)) })
  ipcMain.handle(ORACLE_IPC.ask, ask)
  ipcMain.handle(ORACLE_IPC.cancel, (event, id: unknown) => {
    mainFrame(event)
    const job = active.get(event.sender.id)
    if (job && job.id === id) job.abort.abort()
  })
  // The status/configure/test trio is gone (phase 4, owner 2026-12-17): one saved connection became
  // a list of models, and managing + probing them lives in ipc/oracleModels.ts behind the picker.
  ipcMain.handle(ORACLE_IPC.open, async (event, input: unknown) => {
    mainFrame(event)
    const url = oracleSourceUrl(input)
    if (!url) throw new Error('This source link is unavailable')
    await shell.openExternal(url)
  })
  app.once('will-quit', () => { for (const job of active.values()) job.abort.abort(); closeOracleWorker() })
}
