// One pass per worker. Never load Electron, settings or session state in this thread.
import { parentPort, workerData } from 'node:worker_threads'
import type { ArchiveJob, ArchiveReply } from './client'
import { answerQuestion, coverageOf } from './query'
import { archiveEvidenceRecords } from './records'
import { indexCharacter } from './scan'
import { realSourceFs } from './sourceFs'
import { archiveInstallId, ArchiveStore } from './store'

async function execute(job: ArchiveJob, signal: AbortSignal): Promise<ArchiveReply> {
  const { logsDir, character, charId, parsed, now } = job
  const scope = { installId: archiveInstallId(logsDir), charId }
  const store = new ArchiveStore(job.databasePath)
  try {
    const run = await indexCharacter({ ...scope, store, logsDir, character, fs: realSourceFs, signal, now })
    const coverage = coverageOf(run, store, scope)
    const records = parsed && !signal.aborted ? archiveEvidenceRecords({
      parsed, answers: answerQuestion(store, parsed, scope), coverage, nowIso: new Date(now).toISOString()
    }) : []
    return { run, records, coverage }
  } finally {
    store.close()
  }
}

if (parentPort) {
  const port = parentPort
  const controller = new AbortController()
  port.once('message', () => { controller.abort() })
  void execute(workerData as ArchiveJob, controller.signal)
    .then(reply => { port.postMessage(reply) })
    .catch(() => { process.exitCode = 1 })
    .finally(() => { port.close() })
}
