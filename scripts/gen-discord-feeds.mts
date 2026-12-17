// scripts/gen-discord-feeds.mts — GENERATES the bundled EQL Discord channel feeds
// (src/main/data/discordFeeds.json) from raw harvest JSONL. This is the EXTRACT stage
// of the discord-data-harvest pipeline and it makes no network calls and holds no
// credential: the harvest (GET-only, rate-limited, staged OUTSIDE this repo) writes
// raw message files, and this script turns them into the bundle the app reads.
// Re-running it over unchanged inputs is re-extraction, never re-harvesting.
//
// Usage:
//   npm run gen:discord-feeds -- --archive <dir> --extra <dir> [--out <file>]
//     --archive  dir holding the archived per-channel JSONL (<slug>.jsonl)
//     --extra    dir holding the incremental fetches: <slug>-gap.jsonl and, for the
//                server-status probe, <slug>-pre.jsonl (either optional per channel)
//     --out      output file; default src/main/data/discordFeeds.json
//
// THE CHANNEL TABLE BELOW IS PART OF WHAT THE BUNDLE MEANS and lives here rather than
// in a config file: four channels on two servers, one per surface in the app (owner,
// 2026-12-17) — two of the official EverQuest Legends server, two of the guild's.
// A channel that moves changes here and here only — the app's shared module types the
// same names.
//
// Every extracted message keeps its provenance as a structure: author, timestamp and
// permalink when they exist, and an explicit `missing` list when one genuinely does
// not — never silently omitted, never under a synonym (the export contract's rule 1).

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
// THE REPOST RULE lives in the shared module — one definition, and the reader applies the
// same rule to whatever it loads, so generator and app can never disagree about what a
// duplicate is. The feed names come from the same module for the same reason.
import { dropReposts, type DiscordFeedName } from '../src/shared/discordFeeds'

interface ChannelSpec {
  /** The bundle key — the name src/shared/discordFeeds.ts types. */
  name: DiscordFeedName
  slug: string
  guildId: string
  channelId: string
  label: string
}

const CHANNELS: readonly ChannelSpec[] = [
  {
    name: 'newsAndUpdates',
    slug: 'news-and-updates',
    guildId: '1435786469968183456',
    channelId: '1483562439982452756',
    label: 'Official News & Updates'
  },
  {
    name: 'serverStatus',
    slug: 'server-status',
    guildId: '1435786469968183456',
    channelId: '1522045871137493072',
    label: 'Server Status & Downtime'
  },
  // The guild's server (owner, 2026-12-17): the Guild tab's two streams. The slugs are the
  // archived harvest's own file names, so the generator reads the same JSONL shape the EQL
  // channels come from — one format, one rule set.
  {
    name: 'guildRaids',
    slug: 'afterlife-raid-chat',
    guildId: '1528946134381367347',
    channelId: '1529042551816851597',
    label: 'Raids'
  },
  {
    name: 'guildNews',
    slug: 'afterlife-announcements',
    guildId: '1528946134381367347',
    channelId: '1528946134918234304',
    label: 'Guild News'
  }
]

const TEXT_CAP = 4000
const MAX_ATTACHMENTS = 8
const ID_RE = /^\d{1,20}$/

interface OutAttachment {
  name: string
  url: string
}

interface OutMessage {
  id: string
  author: string | null
  authorBot: boolean
  timestamp: string | null
  date: string | null
  text: string
  attachments: OutAttachment[]
  url: string
  missing: ('url' | 'author' | 'date')[]
}

interface OutChannel {
  channelId: string
  guildId: string
  slug: string
  label: string
  count: number
  messages: OutMessage[]
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v !== '' ? v : null
}

/** One embed's contribution to the text: title, description, then its fields, in order. */
function embedText(emb: unknown): string[] {
  if (!isObj(emb)) return []
  const parts: string[] = []
  const title = str(emb.title)?.trim()
  const desc = str(emb.description)?.trim()
  if (title) parts.push(`**${title}**`)
  if (desc) parts.push(desc)
  for (const fld of Array.isArray(emb.fields) ? emb.fields : []) {
    const field = fieldText(fld)
    if (field !== '') parts.push(field)
  }
  return parts
}

function fieldText(fld: unknown): string {
  if (!isObj(fld)) return ''
  const fn = str(fld.name)?.trim() ?? ''
  const fv = str(fld.value)?.trim() ?? ''
  if (fn === '' && fv === '') return ''
  return `- **${fn}**: ${fv}`
}

/** The same text assembly the daily signal watcher uses: content, then embed fields, in order. */
function extractText(msg: Record<string, unknown>): string {
  const parts: string[] = []
  const content = typeof msg.content === 'string' ? msg.content.trim() : ''
  if (content !== '') parts.push(content)
  for (const emb of Array.isArray(msg.embeds) ? msg.embeds : []) parts.push(...embedText(emb))
  return parts.join('\n').trim()
}

/** Attachments are kept as links, NOT folded into the text: a reader wants the file, not markdown noise. */
function extractAttachments(msg: Record<string, unknown>): OutAttachment[] {
  const out: OutAttachment[] = []
  for (const att of Array.isArray(msg.attachments) ? msg.attachments : []) {
    if (!isObj(att)) continue
    const url = str(att.url)
    if (!url?.startsWith('https://')) continue
    const name = (str(att.filename) ?? 'attachment').slice(0, 120)
    out.push({ name, url })
    if (out.length >= MAX_ATTACHMENTS) break
  }
  return out
}

/**
 * The author, from EITHER harvest shape: the archived JSONL flattens it (`author` a
 * string beside `author_bot`/`author_username`), while the incremental fetch writes raw
 * Discord API messages (an `author` object with `global_name`/`username`/`bot`). Both are
 * the same fact; the bundle carries one shape.
 */
function extractAuthor(msg: Record<string, unknown>): { author: string | null; bot: boolean } {
  const raw = msg.author
  if (typeof raw === 'string') return { author: raw === '' ? null : raw, bot: msg.author_bot === true }
  if (isObj(raw)) {
    const name = str(raw.global_name) ?? str(raw.username)
    return { author: name, bot: raw.bot === true }
  }
  return { author: str(msg.author_username), bot: msg.author_bot === true }
}

function normalizeMessage(raw: unknown, spec: ChannelSpec): OutMessage | null {
  if (!isObj(raw)) return null
  const id = str(raw.id)
  if (id === null || !ID_RE.test(id)) return null
  const { author, bot } = extractAuthor(raw)
  const timestamp = str(raw.timestamp)
  const date = timestamp !== null && /^\d{4}-\d{2}-\d{2}/.test(timestamp) ? timestamp.slice(0, 10) : null
  const text = extractText(raw).slice(0, TEXT_CAP)
  const attachments = extractAttachments(raw)
  // An empty post carries nothing a reader can use — the same rule the signal watcher applies.
  if (text === '' && attachments.length === 0) return null
  const missing: ('url' | 'author' | 'date')[] = []
  if (author === null) missing.push('author')
  if (date === null) missing.push('date')
  return {
    id,
    author,
    authorBot: bot,
    timestamp,
    date,
    text,
    attachments,
    url: `https://discord.com/channels/${spec.guildId}/${spec.channelId}/${id}`,
    missing
  }
}

function readJsonl(path: string): unknown[] {
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch {
    return []
  }
  const out: unknown[] = []
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (trimmed === '') continue
    try {
      out.push(JSON.parse(trimmed) as unknown)
    } catch {
      // A torn line is counted, not fatal: the export refuses to write a file with
      // undeclared gaps, and the summary below counts what did not parse.
      out.push(null)
    }
  }
  return out
}

interface ChannelSummary {
  name: string
  kept: number
  skipped: number
  /** Identical posts (same text, author, attachment links) dropped at extraction. */
  dupes: number
  missingAuthor: number
  missingDate: number
  oldest: string | null
  newest: string | null
}

function buildChannel(spec: ChannelSpec, archiveDir: string, extraDir: string): { channel: OutChannel; summary: ChannelSummary } {
  const files = [
    join(archiveDir, `${spec.slug}.jsonl`),
    join(extraDir, `${spec.slug}-pre.jsonl`),
    join(extraDir, `${spec.slug}-gap.jsonl`)
  ]
  const byId = new Map<string, OutMessage>()
  let skipped = 0
  let torn = 0
  for (const file of files) {
    for (const raw of readJsonl(file)) {
      if (raw === null) {
        torn++
        continue
      }
      const msg = normalizeMessage(raw, spec)
      if (msg === null) {
        skipped++
        continue
      }
      byId.set(msg.id, msg)
    }
  }
  // Newest first: snowflakes are digit strings, so they order as BigInt, not lexicographically.
  const ordered = [...byId.values()].sort((a, b) => (BigInt(a.id) > BigInt(b.id) ? -1 : BigInt(a.id) < BigInt(b.id) ? 1 : 0))
  // The same article twice is one article (owner, 2026-12-17) — the reader's rule lives in
  // src/shared/discordFeeds.ts (dropReposts: identical content within 30 minutes is a
  // repost; the same words far apart are separate events), and this applies it at
  // extraction so the committed bundle never carries a repost. The summary counts what
  // it caught.
  const messages = dropReposts(ordered)
  const dupes = ordered.length - messages.length
  const channel: OutChannel = {
    channelId: spec.channelId,
    guildId: spec.guildId,
    slug: spec.slug,
    label: spec.label,
    count: messages.length,
    messages
  }
  const summary: ChannelSummary = {
    name: spec.name,
    kept: messages.length,
    skipped: skipped + torn,
    dupes,
    missingAuthor: messages.filter((m) => m.missing.includes('author')).length,
    missingDate: messages.filter((m) => m.missing.includes('date')).length,
    oldest: messages.length === 0 ? null : messages[messages.length - 1].date,
    newest: messages.length === 0 ? null : messages[0].date
  }
  return { channel, summary }
}

function arg(name: string): string | null {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : null
}

function main(): void {
  const archiveDir = arg('archive')
  const extraDir = arg('extra')
  if (archiveDir === null || extraDir === null) {
    throw new Error('Usage: tsx scripts/gen-discord-feeds.mts --archive <dir> --extra <dir> [--out <file>]')
  }
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const outArg = arg('out')
  const out = outArg === null ? join(root, 'src', 'main', 'data', 'discordFeeds.json') : resolve(outArg)
  const channels: Record<string, OutChannel> = {}
  const summaries: ChannelSummary[] = []
  for (const spec of CHANNELS) {
    const { channel, summary } = buildChannel(spec, archiveDir, extraDir)
    channels[spec.name] = channel
    summaries.push(summary)
  }
  const bundle = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    source:
      'GET-only harvest of four Discord channels on two servers — two of the official EverQuest Legends server and two of the guild: ' +
      'archived raw messages plus incremental fetches. Attributed posts, not verified facts; every message links to Discord.',
    channels
  }
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, `${JSON.stringify(bundle)}\n`, 'utf8')
  for (const s of summaries) {
    console.log(
      `${s.name}: ${String(s.kept)} message(s)${s.oldest === null ? '' : ` (${s.oldest} .. ${s.newest})`}, ` +
        `skipped ${String(s.skipped)}, dupes ${String(s.dupes)}, missing author/date ${String(s.missingAuthor)}/${String(s.missingDate)}`
    )
  }
  console.log(`Wrote ${out}`)
}

main()