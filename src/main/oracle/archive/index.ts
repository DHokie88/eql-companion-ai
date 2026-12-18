import { app } from 'electron'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { characterId, eqLogsDir } from '../../log/config'
import { getActiveCharacter } from '../../session'
import { switchGeneration } from '../../switchController'
import { createArchiveLane } from './client'

export type { ParsedQuestion, TopicAnswer } from './query'
export type {
  ArchiveCoverageInfo,
  ArchiveEvidenceKind,
  ArchiveEvidenceRecord,
  ArchiveFact,
  ScanResult
} from './types'

export const { archiveEvidence, indexArchives, archiveIndexCoverage } = createArchiveLane({
  active: () => getActiveCharacter(),
  generation: () => switchGeneration(),
  characterId,
  logsDir: eqLogsDir,
  databasePath: () => join(app.getPath('userData'), 'oracle', 'archive-index.sqlite'),
  spawn: job => new Worker(join(__dirname, 'oracleArchiveWorker.js'), { workerData: job })
})
