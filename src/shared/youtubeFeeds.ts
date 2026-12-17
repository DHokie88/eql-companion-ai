// youtubeFeeds.ts — the EQL YouTube feed: recent videos from two EverQuest Legends creators,
// pulled at RUNTIME from YouTube's public channel RSS (owner, 2026-12-17).
//
// This is unlike the Discord feeds (committed bundles, regenerated offline by a generator):
// YouTube is fetched LIVE by main, in the BACKGROUND, and never delays startup — see
// src/main/youtubeFeeds. What lives HERE is every PURE decision about the feed: what a
// channel is, what one video row is, the Atom parser that turns one channel's RSS into rows,
// and the cache/view shaping. Zero imports, node-testable — the parser is driven directly by
// tests/youtubeFeeds.test.mts against committed fixture XML, exactly as the discordFeeds
// normalizer is.
//
// WHY THE URL AND THUMBNAIL ARE DERIVED, NOT PARSED: a YouTube video id fully determines both
// (`watch?v=<id>` and `i.ytimg.com/vi/<id>/hqdefault.jpg`), so the parser only ever reads the
// id, title, publish time and view count out of the feed. Fewer fields parsed, fewer ways to
// be wrong about a link the whole feature exists to carry.

export type YouTubeChannelKey = 'higherThoughtGaming' | 'zegzag'

export interface YouTubeChannel {
  key: YouTubeChannelKey
  /** Display name as YouTube shows it. */
  name: string
  /** The channel's handle — the honest label and the link-out. */
  handle: string
  /** The stable channel id the RSS feed is keyed by (resolved 2026-12-17). */
  channelId: string
}

/**
 * The two channels the feed carries (owner, 2026-12-17). A channel that joins or leaves is a
 * edit HERE and nowhere else — main fetches exactly these, in this order.
 */
export const YOUTUBE_CHANNELS: readonly YouTubeChannel[] = [
  { key: 'higherThoughtGaming', name: 'HigherThoughtGaming', handle: '@MoProduktions', channelId: 'UCST38DWZEL5YS8qjOl_tzsA' },
  { key: 'zegzag', name: 'Zegzag__', handle: '@Zegzag-offical', channelId: 'UCgX26DDC5KoIjV-LISvmViA' }
]

/** The one outbound origin the feed uses. GET only, from main only. */
export const YOUTUBE_ORIGIN = 'https://www.youtube.com'

export function channelRssUrl(channel: YouTubeChannel): string {
  return `${YOUTUBE_ORIGIN}/feeds/videos.xml?channel_id=${channel.channelId}`
}

export function channelUrl(channel: YouTubeChannel): string {
  return `${YOUTUBE_ORIGIN}/channel/${channel.channelId}`
}

/** One video row: everything the YouTube filter and its detail draw, and nothing else. */
export interface YouTubeVideo {
  /** The YouTube video id — the stable key and the row's whole purpose (it links to the watch URL). */
  id: string
  title: string
  /** The watch link. */
  url: string
  /** The hqdefault thumbnail, derived from the id. */
  thumbnailUrl: string
  /** Epoch ms of the video's publish time, or null when the feed did not carry a readable one. */
  publishedAt: number | null
  channelKey: YouTubeChannelKey
  channelName: string
  /** View count when the feed carried one; YouTube omits it on some entries. */
  views: number | null
}

/** Everything the YouTube filter draws. Built by main from the two channels' feeds. */
export interface YouTubeFeedsView {
  /** Both channels' videos, newest first. Empty until the first fetch lands. */
  videos: YouTubeVideo[]
  /** Epoch ms of the last successful fetch, or null. */
  fetchedAt: number | null
  /** A sentence for the last fetch that failed, or null. */
  error: string | null
  /** True while a fetch is in flight and nothing is cached yet — the pane says so plainly. */
  loading: boolean
}

const TITLE_CAP = 300
/** A YouTube video id is 11 characters of [A-Za-z0-9_-]. Anything else is not one. */
const VIDEO_ID_SHAPE = /^[A-Za-z0-9_-]{11}$/

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** Decode the XML entities a video title can carry. Unknown/invalid ones are left verbatim. */
function decodeXml(s: string): string {
  return s.replace(/&(#[0-9]+|#x[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g, (whole, ent: string) => {
    if (ent === 'amp') return '&'
    if (ent === 'lt') return '<'
    if (ent === 'gt') return '>'
    if (ent === 'quot') return '"'
    if (ent === 'apos') return "'"
    const cp = ent[1] === 'x' || ent[1] === 'X' ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10)
    return Number.isInteger(cp) && cp >= 32 && cp <= 0x10ffff ? String.fromCodePoint(cp) : whole
  })
}

const ENTRY_RE = /<entry>([\s\S]*?)<\/entry>/g
const VIDEO_ID_RE = /<yt:videoId>\s*([^<\s]+)\s*<\/yt:videoId>/
const TITLE_RE = /<title>([\s\S]*?)<\/title>/
const PUBLISHED_RE = /<published>\s*([^<]+?)\s*<\/published>/
const VIEWS_RE = /<media:statistics[^>]*\bviews="([0-9]+)"/

/**
 * Parse ONE channel's Atom feed into video rows, newest-first as YouTube sends them. An entry
 * without a well-formed video id is skipped (it could not be linked to anyway); a duplicate id
 * within one feed is kept once. Pure — the caller supplies the fetched XML text.
 */
export function parseYouTubeFeed(xml: string, channel: YouTubeChannel): YouTubeVideo[] {
  const out: YouTubeVideo[] = []
  const seen = new Set<string>()
  for (const m of xml.matchAll(ENTRY_RE)) {
    const entry = m[1]
    const idm = VIDEO_ID_RE.exec(entry)
    if (idm === null || !VIDEO_ID_SHAPE.test(idm[1]) || seen.has(idm[1])) continue
    const id = idm[1]
    seen.add(id)
    const tm = TITLE_RE.exec(entry)
    const title = tm === null ? '' : decodeXml(tm[1]).trim()
    const pm = PUBLISHED_RE.exec(entry)
    const parsed = pm === null ? Number.NaN : Date.parse(pm[1])
    const vm = VIEWS_RE.exec(entry)
    out.push({
      id,
      title: title === '' ? 'Untitled video' : title.slice(0, TITLE_CAP),
      url: `https://www.youtube.com/watch?v=${id}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      publishedAt: Number.isFinite(parsed) ? parsed : null,
      channelKey: channel.key,
      channelName: channel.name,
      views: vm === null ? null : Number(vm[1])
    })
  }
  return out
}

/** Newest first. A video with no readable publish time sorts as the oldest rather than crashing. */
export function sortVideosNewestFirst(videos: readonly YouTubeVideo[]): YouTubeVideo[] {
  return [...videos].sort((a, b) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0))
}

/** A non-empty string field, or null. A module helper so normalizeVideo's checks stay under the branch ceiling. */
function fieldStr(v: unknown): string | null {
  return typeof v === 'string' && v !== '' ? v : null
}

/** A finite number field, or null. */
function fieldNum(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

/** Re-validate one video read back from the disk cache. Every field re-checked; null if not one. */
export function normalizeVideo(raw: unknown): YouTubeVideo | null {
  if (!isObj(raw)) return null
  const id = fieldStr(raw.id)
  if (id === null || !VIDEO_ID_SHAPE.test(id)) return null
  const channel = YOUTUBE_CHANNELS.find((c) => c.key === raw.channelKey)
  if (channel === undefined) return null
  const thumb = fieldStr(raw.thumbnailUrl)
  const title = fieldStr(raw.title)
  return {
    id,
    title: (title ?? 'Untitled video').slice(0, TITLE_CAP),
    url: `https://www.youtube.com/watch?v=${id}`,
    thumbnailUrl: thumb?.startsWith('https://') ? thumb : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    publishedAt: fieldNum(raw.publishedAt),
    channelKey: channel.key,
    channelName: channel.name,
    views: fieldNum(raw.views)
  }
}

/** The disk cache, whole. Videos newest-first; empty until the first successful fetch. */
export interface YouTubeCache {
  v: 1
  videos: YouTubeVideo[]
  fetchedAt: number | null
}

export const EMPTY_YOUTUBE_CACHE: YouTubeCache = { v: 1, videos: [], fetchedAt: null }

/** A cache read back from disk, every video re-checked and de-duplicated by id. */
export function normalizeYouTubeCache(raw: unknown): YouTubeCache {
  if (!isObj(raw)) return EMPTY_YOUTUBE_CACHE
  const rows = Array.isArray(raw.videos) ? raw.videos.map(normalizeVideo).filter((v): v is YouTubeVideo => v !== null) : []
  const seen = new Set<string>()
  const videos: YouTubeVideo[] = []
  for (const v of sortVideosNewestFirst(rows)) {
    if (seen.has(v.id)) continue
    seen.add(v.id)
    videos.push(v)
  }
  const fetchedAt = typeof raw.fetchedAt === 'number' && Number.isFinite(raw.fetchedAt) ? raw.fetchedAt : null
  return { v: 1, videos, fetchedAt }
}

/** The view the renderer draws, from a cached/merged video list and the fetch state. */
export function buildYouTubeView(
  videos: readonly YouTubeVideo[],
  state: { fetchedAt: number | null; error: string | null; loading: boolean }
): YouTubeFeedsView {
  return { videos: sortVideosNewestFirst(videos), ...state }
}