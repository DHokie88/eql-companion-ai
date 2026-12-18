import { basename, dirname, resolve } from 'node:path'
import type { Worker } from 'node:worker_threads'
import type { CharacterRef } from '../../../shared/types'
import { parseArchiveQuestion, type ParsedQuestion } from './query'
import { noCharacterRecord } from './records'
import type { IndexRun } from './scan'
import { characterPrefix } from './sources'
import type { ArchiveCoverageInfo, ArchiveEvidenceRecord } from './types'

interface Snapshot {
  key: string
  character: Pick<CharacterRef, 'name' | 'server'>
  charId: string
  logsDir: string
}

export interface ArchiveJob extends Snapshot {
  databasePath: string
  parsed: ParsedQuestion | null
  now: number
}

export interface ArchiveReply {
  run: IndexRun
  records: ArchiveEvidenceRecord[]
  coverage: ArchiveCoverageInfo
}

export interface ArchiveBindings {
  active: () => CharacterRef | null
  logsDir: () => string
  databasePath: () => string
  generation: () => number
  characterId: (character: CharacterRef) => string
  spawn: (job: ArchiveJob) => Worker
}

/** Resolve everything on main: the worker must never read settings or session state. */
export function activeArchiveSnapshot(host: ArchiveBindings): Snapshot | null {
  const character = host.active()
  if (!character) return null
  const { name, server, logPath } = character
  const prefix = characterPrefix(name, server)
  if (!prefix || basename(logPath).toLowerCase() !== `${prefix}.txt`) return null
  const logsDir = resolve(host.logsDir())
  const parent = dirname(resolve(logPath))
  const sameRoot = process.platform === 'win32'
    ? parent.toLowerCase() === logsDir.toLowerCase() : parent === logsDir
  if (!sameRoot) return null
  const charId = host.characterId(character)
  const key = JSON.stringify([host.generation(), logsDir, logPath, charId])
  return { key, character: { name, server }, charId, logsDir }
}

function dispatch(worker: Worker, signal: AbortSignal): Promise<ArchiveReply> {
  return new Promise((resolveJob, reject) => {
    const cancel = (): void => { worker.postMessage('abort') }
    signal.addEventListener('abort', cancel, { once: true })
    const failed = (): void => { reject(new Error('Archive indexing stopped. Please try again.')) }
    worker.once('error', failed)
    worker.once('message', (reply: ArchiveReply) => { resolveJob(reply) })
    worker.once('exit', () => {
      signal.removeEventListener('abort', cancel)
      failed() // An exit without a reply must not strand the serial queue.
    })
  })
}

export function createArchiveLane(host: ArchiveBindings) {
  // One writer, even if a warm scan overlaps an ask. SQLite closes before the reply.
  let tail = Promise.resolve()
  let last: { key: string; coverage: ArchiveCoverageInfo } | undefined

  async function enqueue(pin: Snapshot, parsed: ParsedQuestion | null,
    now: number, signal: AbortSignal): Promise<ArchiveReply | null> {
    const job: ArchiveJob = { ...pin, parsed, now, databasePath: host.databasePath() }
    const result = tail.then(async () => {
      if (!signal.aborted && activeArchiveSnapshot(host)?.key === pin.key) {
        const reply = await dispatch(host.spawn(job), signal)
        signal.throwIfAborted()
        if (activeArchiveSnapshot(host)?.key === pin.key) {
          last = { key: pin.key, coverage: reply.coverage }
          return reply
        }
      }
      signal.throwIfAborted()
      return null
    })
    tail = result.then(() => undefined, () => undefined)
    return await result
  }

  async function archiveEvidence(question: string, signal: AbortSignal): Promise<ArchiveEvidenceRecord[]> {
    const now = Date.now()
    const parsed = parseArchiveQuestion(question, now)
    if (!parsed.relevant || signal.aborted) return []
    const pin = activeArchiveSnapshot(host)
    if (!pin) return [noCharacterRecord(new Date(now).toISOString())]
    return (await enqueue(pin, parsed, now, signal))?.records ?? []
  }

  async function indexArchives(signal: AbortSignal): Promise<IndexRun> {
    const pin = activeArchiveSnapshot(host)
    if (!pin || signal.aborted) return { outcomes: [], skipped: 0, aborted: signal.aborted }
    return (await enqueue(pin, null, Date.now(), signal))?.run
      ?? { outcomes: [], skipped: 0, aborted: true }
  }

  // Synchronous status; never opens the index on the log-tailing thread.
  function archiveIndexCoverage(): ArchiveCoverageInfo {
    const empty = { sourceCount: 0, missingSources: 0, skipped: 0,
      firstTs: null, lastTs: null, scannedBytes: 0, aborted: false }
    if (!last || last.key !== activeArchiveSnapshot(host)?.key) return empty
    return { ...last.coverage }
  }

  return { archiveEvidence, indexArchives, archiveIndexCoverage }
}
