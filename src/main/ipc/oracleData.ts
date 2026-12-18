import { ipcMain, shell, type IpcMainInvokeEvent } from 'electron'
import { DATA_IPC, saveRequest, type DataStatus } from '../../shared/oracleData'
import { getMainWindow } from '../windows'
import { context } from '../oracle/answerRuntime'
import { archiveIndexCoverage, indexArchives } from '../oracle/archive'
import { connection } from '../oracle/connection'
import { getConversation } from '../oracle/conversations'
import { savedReport } from '../oracle/dataReport'
import { configure, dataSubject, ensureSnapshot, initializeData, researchOptions, withWorkspace } from '../oracle/dataSession'
import { coverage } from '../oracle/gameFiles'
import { install } from '../oracle/mcpHost/install'

function trusted(event: IpcMainInvokeEvent): void {
  if (event.sender !== getMainWindow()?.webContents || event.senderFrame !== event.sender.mainFrame) {
    throw new Error('Oracle data requires the main window.')
  }
}
function sameSubject(key: string): void {
  if (key !== dataSubject().key) throw new Error('Active character changed. Refresh coverage and retry.')
}
async function status(): Promise<DataStatus> {
  const subject = dataSubject()
  const { character, key, root, folder } = subject
  await withWorkspace(subject, db => { db.initialize(); return Promise.resolve() })
  const [report, snapshot] = await Promise.all([coverage(AbortSignal.timeout(20000)), ensureSnapshot()])
  sameSubject(key)
  const options = researchOptions()
  const history = archiveIndexCoverage()
  const model = connection()
  const counts = report.formats.map(f => `${f.format}: ${f.count}`).join(' · ')
  return {
    key, options, snapshot, workspace: folder,
    subject: character ? `${character.name} on ${character.server}` : 'No active character - installation notes',
    model: model?.model ?? 'Sources only',
    search: options.discovery === 'aw' ? 'SearXNG enabled' : 'Discovery off',
    coverage: [
      `EQL directory (read-only): ${root}`,
      `${report.walk.filesVisited} files inspected. ${counts}`,
      `${history.sourceCount} logs indexed; ${history.scannedBytes} bytes scanned. History updates on demand.`,
      ...report.dumps.filter(d => d.ownership === 'owned').map(d => `${d.fileKind} ${d.token ?? ''} - ${d.updatedAt ?? 'undated'}`),
      ...report.gaps
    ]
  }
}
async function save(input: unknown): Promise<string> {
  const request = saveRequest(input)
  const subject = dataSubject()
  if (request.kind === 'note') {
    sameSubject(request.subject)
    return withWorkspace(subject, db => db.save(request.title, request.text))
  }
  const thread = getConversation(request.thread)
  if (!thread) throw new Error('Conversation not found.')
  const { binding } = await context(thread.scope)
  sameSubject(subject.key)
  const latest = getConversation(request.thread)
  if (latest?.scope !== thread.scope) throw new Error('Conversation changed.')
  const report = savedReport(request, latest.messages, binding)
  return withWorkspace(subject, db => db.save(report.title, report.text))
}
let installing: Promise<void> | undefined
export function registerOracleData(): void {
  ipcMain.handle(DATA_IPC.status, async event => { trusted(event); return status() })
  ipcMain.handle(DATA_IPC.options, (event, input: unknown) => { trusted(event); configure(input); return status() })
  ipcMain.handle(DATA_IPC.save, (event, input: unknown) => { trusted(event); return save(input) })
  ipcMain.handle(DATA_IPC.install, async event => {
    trusted(event)
    installing ??= install(dataSubject().profile).finally(() => { installing = undefined })
    await installing
    return status()
  })
  ipcMain.handle(DATA_IPC.folder, async event => {
    trusted(event)
    const subject = dataSubject()
    await withWorkspace(subject, db => { db.initialize(); return Promise.resolve() })
    if (await shell.openPath(subject.folder)) throw new Error('Could not open Oracle folder.')
  })
  ipcMain.handle(DATA_IPC.rebuild, async event => {
    trusted(event)
    const subject = dataSubject()
    await withWorkspace(subject, db => db.rebuild())
    sameSubject(subject.key)
    await indexArchives(AbortSignal.timeout(180000))
    return status()
  })
  setImmediate(initializeData)
}
