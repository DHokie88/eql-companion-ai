// preload/discordFeedsApi.ts — the bundled EQL Discord channel feeds on the app bridge.
//
// Nothing here fetches and nothing here parses: the feeds are committed data that main
// normalizes on first use (src/main/discordFeeds.ts), and this only carries the answer
// across. Its own module for the reason ./patchNotesApi.ts is one: index.ts sits at its
// file-size ceiling, so each bridge joins by name.

import { ipcRenderer } from 'electron'
import { IPC } from '../shared/ipc'
import type { DiscordFeedsBundle } from '../shared/discordFeeds'

export const discordFeedsBridge = {
  /** Both channel feeds, or null when the bundle is missing or unreadable. */
  getDiscordFeeds: (): Promise<DiscordFeedsBundle | null> => ipcRenderer.invoke(IPC.discordFeedsGet)
}