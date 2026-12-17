import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { ORACLE_MODELS_IPC } from '../../shared/oracleModels'
import * as models from '../oracle/models'

function mainFrame(event: IpcMainInvokeEvent): void {
  if (event.senderFrame !== event.sender.mainFrame) throw new Error('Assistant requests must come from the main window')
}

/** The model list behind the Oracle tab's picker and the Settings "Assistant" section. */
export function registerOracleModelsIpc(): void {
  ipcMain.handle(ORACLE_MODELS_IPC.list, (event) => { mainFrame(event); return models.listModels() })
  ipcMain.handle(ORACLE_MODELS_IPC.save, (event, input: unknown) => { mainFrame(event); return models.saveModel(input) })
  ipcMain.handle(ORACLE_MODELS_IPC.delete, (event, input: unknown) => { mainFrame(event); return models.deleteModel(input) })
  ipcMain.handle(ORACLE_MODELS_IPC.setActive, (event, input: unknown) => { mainFrame(event); return models.setActiveModel(input) })
  ipcMain.handle(ORACLE_MODELS_IPC.test, (event, input: unknown) => { mainFrame(event); return models.testModel(input) })
}
