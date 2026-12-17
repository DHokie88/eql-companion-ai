// IPC: the bundled EQL Discord channel feeds. One read channel and nothing to
// validate: the argument-less invoke answers with the normalized bundle (src/main/
// discordFeeds.ts) or null when it is missing or unreadable. Static committed data —
// there is no push channel, because the bundle only changes when the app is rebuilt.

import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipc'
import { discordFeeds } from '../discordFeeds'

export function registerDiscordFeedsIpc(): void {
  ipcMain.handle(IPC.discordFeedsGet, () => discordFeeds())
}