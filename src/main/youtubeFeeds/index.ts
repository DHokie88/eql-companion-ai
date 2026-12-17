// youtubeFeeds/index.ts — the EQL YouTube feed in main: the disk cache, the background fetch, and
// the view every window is told about.
//
// BACKGROUND, NEVER STARTUP (owner, 2026-12-17): `initYoutubeFeeds()` runs once the main window
// exists and schedules the fetch a few seconds later with `.unref()` — the first paint never shares
// the process with a download, and nothing here can hold the app open or delay a window. The tab
// draws from the disk cache the whole time (instant, and it works offline), so it opens on the
// last fetch's videos and the push lands whenever this one does.
//
// ONE FETCH AT A TIME: a refresh during a running fetch joins it rather than starting a second.
// Cache writes are chained so two never race for the same temp file.
//
// The fetch is `Promise.allSettled` over the channels: one channel failing (a 403, a timeout) does
// not blank the other — whatever answered is cached, and `error` says how many did not.
//
// UNDER `EQ_E2E` THE FETCH IS SKIPPED ENTIRELY: the headless suite never reaches the live site, so
// init is a no-op there. The parser and normalizer are unit-tested against fixture XML instead.

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import { E2E } from '../e2e'
import { logError } from '../errorLog'
import { sendToMain } from '../windows'
import { writeFileDurableAsync } from '../telemetry/durableWrite'
import { IPC } from '../../shared/ipc'
import {
  YOUTUBE_CHANNELS,
  buildYouTubeView,
  channelRssUrl,
  normalizeYouTubeCache,
  parseYouTubeFeed,
  sortVideosNewestFirst,
  type YouTubeCache,
  type YouTubeChannelKey,
  type YouTubeFeedsView,
  type YouTubeVideo
} from '../../shared/youtubeFeeds'
import { fetchFeedText } from './net'

const CACHE_FILE = 'youtube-feeds.json'
/** After the window is up, before the first request — long after first paint, never blocking it. */
const LAUNCH_DELAY_MS = 6_000

let cache: YouTubeCache | null = null
let loading: Promise<YouTubeCache> | null = null
let fetching: Promise<void> | null = null
let lastError: string | null = null
let writes: Promise<void> = Promise.resolve()

function cachePath(): string {
  return join(app.getPath('userData'), CACHE_FILE)
}

async function readCacheFile(): Promise<YouTubeCache> {
  try {
    return normalizeYouTubeCache(JSON.parse(await readFile(cachePath(), 'utf8')))
  } catch {
    return { v: 1, videos: [], fetchedAt: null }
  }
}

/** The cache, read from disk on first use. */
function loadCache(): Promise<YouTubeCache> {
  if (cache) return Promise.resolve(cache)
  loading ??= readCacheFile().then((c) => {
    cache ??= c
    return cache
  })
  return loading
}

function saveCache(next: YouTubeCache): Promise<void> {
  cache = next
  const data = JSON.stringify(next)
  writes = writes
    .then(() => writeFileDurableAsync(app.getPath('userData'), cachePath(), data))
    .catch((err: unknown) => logError('main:youtubeFeeds', { message: 'failed writing the YouTube cache', err }))
  return writes
}

export function youtubeFeedsView(): YouTubeFeedsView {
  const c = cache ?? { v: 1, videos: [], fetchedAt: null }
  return buildYouTubeView(c.videos, {
    fetchedAt: c.fetchedAt,
    error: lastError,
    // "Loading" only means something while there is nothing cached to show instead.
    loading: fetching !== null && c.videos.length === 0
  })
}

function push(): void {
  sendToMain(IPC.onYoutubeFeeds, youtubeFeedsView())
}

/**
 * Fetch every channel and merge PER CHANNEL, so a fetch that half-failed never destroys the
 * last good list: a channel that answered replaces its own videos, one that did not keeps what
 * was already cached. A 200 with zero entries (an HTML error page, or a channel that emptied)
 * counts as NOT answered, for the same reason — it must not silently drop a channel's cache. A
 * total failure leaves the cache untouched rather than overwriting it with nothing and a fresh
 * fetchedAt. Never throws.
 */
async function doFetch(): Promise<void> {
  // Merge against the cache as it stands, so read it first.
  await loadCache()
  const settled = await Promise.allSettled(
    YOUTUBE_CHANNELS.map(async (channel) => ({
      channel,
      videos: parseYouTubeFeed(await fetchFeedText(channelRssUrl(channel)), channel)
    }))
  )
  const answered = new Set<YouTubeChannelKey>()
  const fresh: YouTubeVideo[] = []
  let failures = 0
  for (const r of settled) {
    if (r.status === 'fulfilled' && r.value.videos.length > 0) {
      answered.add(r.value.channel.key)
      fresh.push(...r.value.videos)
    } else {
      failures++
    }
  }
  // Only stamp a save when at least one channel answered; a total failure keeps the last good cache.
  if (failures < YOUTUBE_CHANNELS.length) {
    const kept = (cache?.videos ?? []).filter((v) => !answered.has(v.channelKey))
    await saveCache({ v: 1, videos: sortVideosNewestFirst([...kept, ...fresh]), fetchedAt: Date.now() })
  }
  lastError =
    failures === 0
      ? null
      : failures === YOUTUBE_CHANNELS.length
        ? 'The YouTube feeds could not be reached.'
        : `${String(failures)} of ${String(YOUTUBE_CHANNELS.length)} YouTube channels did not answer.`
}

/** Fetch now, or join the fetch already running. Resolves once it is over. */
export async function refreshYoutubeFeeds(): Promise<YouTubeFeedsView> {
  if (E2E) return youtubeFeedsView()
  fetching ??= doFetch()
    .catch((err: unknown) => {
      lastError = 'The YouTube feeds could not be reached.'
      logError('main:youtubeFeeds', err)
    })
    .finally(() => {
      fetching = null
      push()
    })
  push()
  await fetching
  return youtubeFeedsView()
}

/** Called once the main window exists. Never blocks; under E2E it does nothing at all. */
export function initYoutubeFeeds(): void {
  if (E2E) return
  // Show the last fetch's videos the moment the cache is read, then refresh in the background.
  void loadCache().then(push)
  setTimeout(() => {
    void refreshYoutubeFeeds().catch((err: unknown) => logError('main:youtubeFeeds', err))
  }, LAUNCH_DELAY_MS).unref()
}

/** For the view getter: make sure the disk cache has been read first. */
export async function loadedYoutubeFeedsView(): Promise<YouTubeFeedsView> {
  await loadCache()
  return youtubeFeedsView()
}