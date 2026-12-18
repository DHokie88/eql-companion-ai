import { DATA_IPC, type DataOptions, type DataStatus, type SaveRequest } from '../shared/oracleData'
import { ipcRenderer } from 'electron'
import { ORACLE_IPC, type CommunityFeed, type CommunityQuery, type OracleAnswer, type OracleQuestion } from '../shared/oracle'
import { ORACLE_MODELS_IPC, type OracleModelForm, type OracleModelList, type OracleModelTestResult } from '../shared/oracleModels'
import { ORACLE_REFRESH_IPC, type OracleRefreshStatus } from '../shared/oracleRefresh'
import { ORACLE_CHAT_IPC, type ConversationRenamed, type OracleChatInput, type OracleChatTurnResult, type OracleConversation, type OracleConversationSummary } from '../shared/oracleChat'

export const oracleApi = {
  oracleDataStatus: (): Promise<DataStatus> => ipcRenderer.invoke(DATA_IPC.status),
  configureOracleData: (options: DataOptions): Promise<DataStatus> => ipcRenderer.invoke(DATA_IPC.options, options),
  saveOracleData: (request: SaveRequest): Promise<string> => ipcRenderer.invoke(DATA_IPC.save, request),
  installOracleSnapshot: (): Promise<DataStatus> => ipcRenderer.invoke(DATA_IPC.install),
  openOracleFolder: (): Promise<void> => ipcRenderer.invoke(DATA_IPC.folder),
  rebuildOracleData: (): Promise<DataStatus> => ipcRenderer.invoke(DATA_IPC.rebuild),
  getOracleRefreshStatus: (): Promise<OracleRefreshStatus> => ipcRenderer.invoke(ORACLE_REFRESH_IPC.status),
  requestOracleRefresh: (): Promise<OracleRefreshStatus> => ipcRenderer.invoke(ORACLE_REFRESH_IPC.request),
  onOracleRefresh: (listener: (status: OracleRefreshStatus) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, status: OracleRefreshStatus): void => listener(status)
    ipcRenderer.on(ORACLE_REFRESH_IPC.changed, handler)
    return () => { ipcRenderer.removeListener(ORACLE_REFRESH_IPC.changed, handler) }
  },
  getCommunityFeed: (query: CommunityQuery = {}): Promise<CommunityFeed> => ipcRenderer.invoke(ORACLE_IPC.feed, query),
  askOracle: (question: OracleQuestion): Promise<OracleAnswer> => ipcRenderer.invoke(ORACLE_IPC.ask, question),
  cancelOracle: (id: string): Promise<void> => ipcRenderer.invoke(ORACLE_IPC.cancel, id),
  // Assistant models (phase 4): the picker's list and the Settings Assistant section's management.
  // Every mutating call returns the whole list, so no card has to guess its own next state.
  listOracleModels: (): Promise<OracleModelList> => ipcRenderer.invoke(ORACLE_MODELS_IPC.list),
  saveOracleModel: (form: OracleModelForm): Promise<OracleModelList> => ipcRenderer.invoke(ORACLE_MODELS_IPC.save, form),
  deleteOracleModel: (id: string): Promise<OracleModelList> => ipcRenderer.invoke(ORACLE_MODELS_IPC.delete, id),
  setActiveOracleModel: (id: string): Promise<OracleModelList> => ipcRenderer.invoke(ORACLE_MODELS_IPC.setActive, id),
  testOracleModel: (id: string): Promise<OracleModelTestResult> => ipcRenderer.invoke(ORACLE_MODELS_IPC.test, id),
  openOracleSource: (url: string): Promise<void> => ipcRenderer.invoke(ORACLE_IPC.open, url),
  // Ask EQ Oracle chat: multi-turn conversations, persisted main-side (Ruling 4 - the renderer only
  // ever sees what these hand it). chat/cancel/current drive the thread; the rest manage the list.
  // A thread is created lazily by the first successful send, so there is no "create" call to make.
  chatOracle: (input: OracleChatInput): Promise<OracleChatTurnResult> => ipcRenderer.invoke(ORACLE_CHAT_IPC.chat, input),
  cancelOracleChat: (): Promise<void> => ipcRenderer.invoke(ORACLE_CHAT_IPC.cancel),
  getCurrentConversation: (): Promise<OracleConversation | null> => ipcRenderer.invoke(ORACLE_CHAT_IPC.current),
  listConversations: (): Promise<OracleConversationSummary[]> => ipcRenderer.invoke(ORACLE_CHAT_IPC.list),
  getConversation: (id: string): Promise<OracleConversation | null> => ipcRenderer.invoke(ORACLE_CHAT_IPC.get, id),
  renameConversation: (id: string, title: string): Promise<OracleConversation | null> => ipcRenderer.invoke(ORACLE_CHAT_IPC.rename, { id, title }),
  archiveConversation: (id: string, archived: boolean): Promise<OracleConversation | null> => ipcRenderer.invoke(ORACLE_CHAT_IPC.archive, { id, archived }),
  deleteConversation: (id: string): Promise<boolean> => ipcRenderer.invoke(ORACLE_CHAT_IPC.remove, id),
  // The per-answer action bar: regenerate re-answers one answer in place; branch forks a new thread
  // at one answer. Both hand back the whole thread (null when it is gone), so the pane adopts it.
  regenerateOracleTurn: (id: string, upTo: number): Promise<OracleConversation | null> => ipcRenderer.invoke(ORACLE_CHAT_IPC.regenerate, { id, upTo }),
  branchOracleConversation: (id: string, upTo: number): Promise<OracleConversation | null> => ipcRenderer.invoke(ORACLE_CHAT_IPC.branch, { id, upTo }),
  // Background AI naming pushes the new title when it lands, so the sidebar and header update
  // without waiting on a reload. Returns its own unsubscribe, for useEffect cleanup.
  onConversationRenamed: (cb: (e: ConversationRenamed) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, e: ConversationRenamed): void => cb(e)
    ipcRenderer.on(ORACLE_CHAT_IPC.renamed, listener)
    return () => { ipcRenderer.removeListener(ORACLE_CHAT_IPC.renamed, listener) }
  }
}
