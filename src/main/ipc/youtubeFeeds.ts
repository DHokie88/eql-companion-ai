// IPC: the EQL YouTube feed. Two reads and nothing to validate: the argument-less invoke answers
// with the current view (cached videos + fetch state, src/main/youtubeFeeds/index.ts), and the
// second triggers a background refresh and answers with the resulting view. The push channel
// (onYoutubeFeeds) tells every window when a fetch lands, so an open tab updates without a reload.

import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipc'
import { loadedYoutubeFeedsView, refreshYoutubeFeeds } from '../youtubeFeeds'

export function registerYoutubeFeedsIpc(): void {
  ipcMain.handle(IPC.youtubeFeedsGet, () => loadedYoutubeFeedsView())
  ipcMain.handle(IPC.youtubeFeedsRefresh, () => refreshYoutubeFeeds())
}