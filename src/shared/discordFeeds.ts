// discordFeeds.ts — the Discord channel feeds bundled with the app: four channels on
// two servers, harvested GET-only and baked in at build time by scripts/gen-discord-feeds.mts
// (owner directive, 2026-12-17):
//
//   Official EverQuest Legends server (guild 1435786469968183456):
//     * newsAndUpdates — channel 1483562439982452756, folded into the EQL News hub's News filter.
//     * serverStatus   — channel 1522045871137493072, the hub's Downtime filter.
//   The guild's server (guild 1528946134381367347):
//     * guildRaids — channel 1529042551816851597, the hub's Guild filter (Raids stream).
//     * guildNews  — channel 1528946134918234304, the hub's Guild filter (Guild News stream).
//
// The bundle (src/main/data/discordFeeds.json) is generated data. This file is every
// DECISION about what the bundle means when it is read back: every field re-checked (a
// hand edit or a bad copy must never crash a pane), empty records skipped, messages
// deduped by id AND by content (the same article twice is one article), ordered newest
// first by snowflake, and counts RECOMPUTED — the same law patchNotes.ts states for the
// website cache. PURE — zero imports — so node tests can drive it and renderer and main
// share one definition.

export type DiscordFeedName = 'newsAndUpdates' | 'serverStatus' | 'guildRaids' | 'guildNews'

/** One attachment on a post: the file name as posted, and its (time-limited) CDN link. */
export interface DiscordFeedAttachment {
  name: string
  url: string
}

export interface DiscordFeedMessage {
  /** Discord snowflake. Ordered by `isAfter`; the stable key for read tracking. */
  id: string
  /** Display name. Null only when Discord gave neither global_name nor username. */
  author: string | null
  authorBot: boolean
  /** ISO instant from Discord, or null when it could not be read. */
  timestamp: string | null
  /** UTC calendar day (YYYY-MM-DD) of `timestamp`, or null. */
  date: string | null
  /** The post text: content plus embed titles/descriptions/fields, in order, capped. */
  text: string
  attachments: DiscordFeedAttachment[]
  /** Permalink to the message on Discord. */
  url: string
  /** Required provenance fields that genuinely do not exist — explicit, never silent. */
  missing: ('url' | 'author' | 'date')[]
}

export interface DiscordChannelFeed {
  channelId: string
  guildId: string
  slug: string
  label: string
  /** RECOMPUTED from `messages` on read; the file's own value is never trusted. */
  count: number
  /** Newest first. */
  messages: DiscordFeedMessage[]
}

export interface DiscordFeedsBundle {
  schemaVersion: 1
  generatedAt: string | null
  source: string | null
  /**
   * Either channel may be absent: a corrupt partial copy kills its own pane only, and
   * the other keeps working. A bundle where NEITHER survived is null, not this.
   */
  channels: Partial<Record<DiscordFeedName, DiscordChannelFeed>>
}

/** The four bundled channels, in the order the app names them. */
export const DISCORD_FEED_NAMES: readonly DiscordFeedName[] = ['newsAndUpdates', 'serverStatus', 'guildRaids', 'guildNews']

const ID_RE = /^\d{1,20}$/
const TEXT_CAP = 4000
const MAX_ATTACHMENTS = 8
const URL_PREFIX = 'https://discord.com/channels/'

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function str(v: unknown, max: number): string | null {
  return typeof v === 'string' && v !== '' ? v.slice(0, max) : null
}

/**
 * Snowflake order. Ids are digit strings up to 20 characters — too large for a Number
 * to compare exactly — so they are compared as BigInt. An id that is not one fails
 * closed ("not after"), like every other check in this file.
 */
export function isAfter(id: string, other: string): boolean {
  if (!ID_RE.test(id) || !ID_RE.test(other)) return false
  return BigInt(id) > BigInt(other)
}

/** The newest message's id, or null when the list is empty. The read horizon's target. */
export function latestMessageId(messages: readonly DiscordFeedMessage[]): string | null {
  let best: string | null = null
  for (const m of messages) if (best === null || isAfter(m.id, best)) best = m.id
  return best
}

function normalizeAttachment(raw: unknown): DiscordFeedAttachment | null {
  if (!isObj(raw)) return null
  const name = str(raw.name, 120)
  const url = str(raw.url, 500)
  if (name === null || !url?.startsWith('https://')) return null
  return { name, url }
}

/**
 * The post's calendar day: the recorded date when there is one, else the UTC day of the
 * timestamp, else null — the caller records that in `missing` rather than guessing.
 */
function resolveDate(raw: Record<string, unknown>): string | null {
  const given = str(raw.date, 10)
  if (given !== null) return given
  const timestamp = str(raw.timestamp, 40)
  return timestamp !== null && /^\d{4}-\d{2}-\d{2}/.test(timestamp) ? timestamp.slice(0, 10) : null
}

function normalizeAttachments(raw: unknown): DiscordFeedAttachment[] {
  if (!Array.isArray(raw)) return []
  const out: DiscordFeedAttachment[] = []
  for (const item of raw.slice(0, MAX_ATTACHMENTS)) {
    const attachment = normalizeAttachment(item)
    if (attachment !== null) out.push(attachment)
  }
  return out
}

function normalizeMessage(raw: unknown): DiscordFeedMessage | null {
  if (!isObj(raw)) return null
  const id = str(raw.id, 20)
  if (id === null || !ID_RE.test(id)) return null
  const url = str(raw.url, 300)
  // A message whose permalink is not a Discord permalink is corrupt beyond repair: the
  // row would have nothing honest to link to, so it is dropped rather than guessed at.
  if (!url?.startsWith(URL_PREFIX)) return null
  const author = str(raw.author, 200)
  const timestamp = str(raw.timestamp, 40)
  const date = resolveDate(raw)
  const text = typeof raw.text === 'string' ? raw.text.slice(0, TEXT_CAP) : ''
  const attachments = normalizeAttachments(raw.attachments)
  // An empty post carries nothing a reader can use. The generator already skips these;
  // this catches a hand edit that puts one back.
  if (text === '' && attachments.length === 0) return null
  const missing: ('url' | 'author' | 'date')[] = []
  if (author === null) missing.push('author')
  if (date === null) missing.push('date')
  return { id, author, authorBot: raw.authorBot === true, timestamp, date, text, attachments, url, missing }
}

/**
 * What makes two posts the same article: text, author and attachment links, exact.
 * Exported so the generator applies THE SAME rule at extraction — one definition,
 * two layers (owner, 2026-12-17: "a check so the same article does not get posted
 * twice, esp for the news feeds").
 */
export function contentKey(message: DiscordFeedMessage): string {
  return [message.text, message.author ?? '', ...message.attachments.map((a) => a.url)].join('\u0000')
}

/** Identical content closer than this is one post; farther apart is a new event. */
const REPOST_WINDOW_MS = 30 * 60 * 1000

/**
 * The same article twice is one article — WHEN IT IS CLOSE IN TIME. An identical post
 * (same text, author, attachment links) arriving minutes after its twin is a repost: a
 * bot retry, a manual double-post, a harvest that overlapped. The same words FAR apart
 * are separate events: #server-status posts "Servers are unlocked!" after every
 * maintenance window, and those weeks-apart recurrences are the Downtime filter's history,
 * not duplicates (the real harvest has five of them — verified 2026-12-17). The newest
 * occurrence of a burst wins; an undated post next to a dated one cannot be placed in
 * time and counts as the same. PER CHANNEL: the same announcement in two feeds stays
 * two — each feed says what it carries, and the merged All view groups by feed.
 */
export function dropReposts(messages: readonly DiscordFeedMessage[]): DiscordFeedMessage[] {
  // key → the timestamp of the newest KEPT occurrence (null = undated).
  const keptAt = new Map<string, number | null>()
  const out: DiscordFeedMessage[] = []
  for (const message of messages) {
    const key = contentKey(message)
    const parsed = message.timestamp === null ? NaN : Date.parse(message.timestamp)
    const at = Number.isFinite(parsed) ? parsed : null
    const prev = keptAt.get(key)
    // A kept twin exists (prev !== undefined): undated on either side cannot be placed in
    // time, so it counts as the same; dated on both compares against the newest kept one.
    if (prev !== undefined && (at === null || prev === null || Math.abs(at - prev) <= REPOST_WINDOW_MS)) continue
    keptAt.set(key, at)
    out.push(message)
  }
  return out
}

function normalizeChannel(raw: unknown): DiscordChannelFeed | null {
  if (!isObj(raw)) return null
  const channelId = str(raw.channelId, 20)
  const guildId = str(raw.guildId, 20)
  const slug = str(raw.slug, 60)
  const label = str(raw.label, 120)
  if (channelId === null || !ID_RE.test(channelId)) return null
  if (guildId === null || !ID_RE.test(guildId)) return null
  if (slug === null || label === null) return null
  if (!Array.isArray(raw.messages)) return null
  // Dedupe by id (the same message in two files is one message), then order newest first,
  // then drop reposts (the same article under a new snowflake is one article).
  const byId = new Map<string, DiscordFeedMessage>()
  for (const rawMessage of raw.messages) {
    const message = normalizeMessage(rawMessage)
    if (message !== null) byId.set(message.id, message)
  }
  const ordered = [...byId.values()].sort((a, b) => (isAfter(a.id, b.id) ? -1 : isAfter(b.id, a.id) ? 1 : 0))
  const messages = dropReposts(ordered)
  return { channelId, guildId, slug, label, count: messages.length, messages }
}

/**
 * The bundle as read back from disk: every field re-checked, messages deduped and
 * ordered, counts recomputed. Null when the file is not a schema-1 bundle with at least
 * one survivable channel — the renderer then says the feeds are unavailable instead of
 * drawing an empty list and calling it news.
 */
export function normalizeDiscordFeeds(raw: unknown): DiscordFeedsBundle | null {
  if (!isObj(raw) || raw.schemaVersion !== 1) return null
  const rawChannels = isObj(raw.channels) ? raw.channels : null
  if (rawChannels === null) return null
  const channels: Partial<Record<DiscordFeedName, DiscordChannelFeed>> = {}
  for (const name of DISCORD_FEED_NAMES) {
    const feed = normalizeChannel(rawChannels[name])
    if (feed !== null) channels[name] = feed
  }
  if (Object.keys(channels).length === 0) return null
  return {
    schemaVersion: 1,
    generatedAt: str(raw.generatedAt, 40),
    source: str(raw.source, 500),
    channels
  }
}