// preload/youtubeFeedsApi.ts — the EQL YouTube feed on the app bridge.
//
// Nothing here fetches and nothing here parses: main pulls the two channels' public RSS in the
// background (src/main/youtubeFeeds) and this only carries the answer across, plus the push
// subscription so a fetch landing later reaches an open tab. Its own module for the reason
// ./patchNotesApi.ts is one: index.ts sits at its file-size ceiling, so each bridge joins by name.

import { ipcRenderer } from 'electron'
import { IPC } from '../shared/ipc'
import type { YouTubeFeedsView } from '../shared/youtubeFeeds'

export const youtubeFeedsBridge = {
  /** The current YouTube view: cached videos, newest first, plus the fetch state. */
  getYoutubeFeeds: (): Promise<YouTubeFeedsView> => ipcRenderer.invoke(IPC.youtubeFeedsGet),
  /** Trigger a background refresh; resolves with the resulting view. */
  refreshYoutubeFeeds: (): Promise<YouTubeFeedsView> => ipcRenderer.invoke(IPC.youtubeFeedsRefresh),
  /** Subscribe to view changes (a fetch landing pushes the new view). Returns the unsubscribe. */
  onYoutubeFeeds: (cb: (view: YouTubeFeedsView) => void): (() => void) => {
    const listener = (_e: unknown, view: YouTubeFeedsView): void => cb(view)
    ipcRenderer.on(IPC.onYoutubeFeeds, listener)
    return () => ipcRenderer.removeListener(IPC.onYoutubeFeeds, listener)
  }
}