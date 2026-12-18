import { app } from 'electron'
import Store from 'electron-store'
import { effectiveEqRoot } from '../log/config'
import { getActiveCharacter } from '../session'
import { dataOptions, defaultOptions, type DataOptions } from '../../shared/oracleData'
import { workspaceScope } from './dataReport'
import { createWorkspace, type OracleWorkspace } from './workspace'
import { scopeDirectory } from './workspace/paths'
import { restore } from './mcpHost/install'
import { snapshotReady } from './mcpHost/snapshot'

let preferences: Store<DataOptions> | undefined
function settings(): Store<DataOptions> {
  return preferences ??= new Store<DataOptions>({ name: 'oracle-data', defaults: defaultOptions })
}
export function researchOptions(): DataOptions {
  try { return dataOptions(settings().store) } catch { return defaultOptions }
}
export function configure(options: unknown): void { settings().store = dataOptions(options) }
export function dataSubject() {
  const profile = app.getPath('userData')
  const character = getActiveCharacter()
  const root = effectiveEqRoot()
  const key = workspaceScope(root, character)
  return { profile, character, root, key, folder: scopeDirectory(profile, key) }
}
export async function withWorkspace<T>(subject: ReturnType<typeof dataSubject>, run: (workspace: OracleWorkspace) => Promise<T>): Promise<T> {
  const workspace = createWorkspace(subject.profile, subject.key)
  try { return await run(workspace) } finally { workspace.close() }
}
let restored: Promise<boolean> | undefined
export function ensureSnapshot(): Promise<boolean> {
  if (snapshotReady()) return Promise.resolve(true)
  return restored ??= restore(app.getPath('userData'))
}
export function initializeData(): void {
  void ensureSnapshot()
  void withWorkspace(dataSubject(), workspace => { workspace.initialize(); return Promise.resolve() }).catch(() => {
    // The settings status retries and exposes storage failures. Never prevent the app starting.
  })
}
