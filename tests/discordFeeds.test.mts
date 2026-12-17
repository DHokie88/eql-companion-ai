// discordFeeds.test.mts — what the bundled EQL Discord feeds mean when they are read back
// (src/shared/discordFeeds.ts). Pure: synthetic bundles, no files, no network — the same
// convention patchNotesCache.test.mts states for the website cache's decisions.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isAfter, latestMessageId, normalizeDiscordFeeds } from '../src/shared/discordFeeds'

// ---- fixtures ---------------------------------------------------------------------------------

const NEWS_URL = 'https://discord.com/channels/1435786469968183456/1483562439982452756'
const STATUS_URL = 'https://discord.com/channels/1435786469968183456/1522045871137493072'
const GUILD_RAIDS_URL = 'https://discord.com/channels/1528946134381367347/1529042551816851597'
const GUILD_NEWS_URL = 'https://discord.com/channels/1528946134381367347/1528946134918234304'

function rawMessage(id: string, over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    author: 'Angeliana',
    authorBot: false,
    timestamp: '2026-12-16T23:18:13.319000+00:00',
    date: '2026-12-16',
    // Distinct per fixture id: two default posts must not collide with each other under
    // the content rule — the same-article-twice tests below say what SHOULD collide.
    text: `Merry Frostfell! (${id})`,
    attachments: [],
    url: `${NEWS_URL}/${id}`,
    missing: [],
    ...over
  }
}

function rawChannel(which: 'news' | 'status', messages: unknown[], count = messages.length): Record<string, unknown> {
  return which === 'news'
    ? {
        channelId: '1483562439982452756',
        guildId: '1435786469968183456',
        slug: 'news-and-updates',
        label: 'Official News & Updates',
        count,
        messages
      }
    : {
        channelId: '1522045871137493072',
        guildId: '1435786469968183456',
        slug: 'server-status',
        label: 'Server Status & Downtime',
        count,
        messages
      }
}

/** The Guild tab's two channels (owner, 2026-12-17), same envelope as the EQL ones. */
function rawGuildChannel(which: 'raids' | 'news', messages: unknown[], count = messages.length): Record<string, unknown> {
  return which === 'raids'
    ? {
        channelId: '1529042551816851597',
        guildId: '1528946134381367347',
        slug: 'afterlife-raid-chat',
        label: 'Raids',
        count,
        messages
      }
    : {
        channelId: '1528946134918234304',
        guildId: '1528946134381367347',
        slug: 'afterlife-announcements',
        label: 'Guild News',
        count,
        messages
      }
}

function rawBundle(channels: Record<string, unknown>, over: Record<string, unknown> = {}): Record<string, unknown> {
  return { schemaVersion: 1, generatedAt: '2026-12-17T00:00:00Z', source: 'test harvest', channels, ...over }
}

const BOTH: Record<string, unknown> = {
  newsAndUpdates: rawChannel('news', [rawMessage('100'), rawMessage('200')]),
  serverStatus: rawChannel('status', [rawMessage('300', { url: `${STATUS_URL}/300` })])
}

// ---- the bundle ---------------------------------------------------------------------------------

test('a valid bundle normalizes: both channels, ids and urls intact', () => {
  const bundle = normalizeDiscordFeeds(rawBundle(BOTH))
  assert.ok(bundle !== null, 'a valid bundle must survive')
  assert.equal(bundle.schemaVersion, 1)
  assert.equal(bundle.generatedAt, '2026-12-17T00:00:00Z')
  const nu = bundle.channels.newsAndUpdates
  const ss = bundle.channels.serverStatus
  assert.ok(nu !== undefined && ss !== undefined)
  assert.equal(nu.count, 2)
  assert.equal(nu.messages[0].id, '200')
  assert.equal(nu.messages[0].url, `${NEWS_URL}/200`)
  assert.equal(ss.messages[0].id, '300')
})

test('messages are ordered newest first, and the file count is never trusted', () => {
  // 19-digit snowflakes: a Number compare would tie the last two, a lexicographic one would
  // not even see 150. Both are wrong, so the normalizer orders by BigInt and recomputes.
  const bundle = normalizeDiscordFeeds(
    rawBundle({
      newsAndUpdates: rawChannel(
        'news',
        [rawMessage('1582899683158925463'), rawMessage('1582899683158925464'), rawMessage('150')],
        99
      ),
      serverStatus: rawChannel('status', [rawMessage('300', { url: `${STATUS_URL}/300` })])
    })
  )
  assert.ok(bundle !== null)
  const nu = bundle.channels.newsAndUpdates
  assert.ok(nu !== undefined)
  assert.equal(nu.count, 3, 'count is recomputed from the messages, not read from the file')
  assert.deepEqual(
    nu.messages.map((m) => m.id),
    ['1582899683158925464', '1582899683158925463', '150']
  )
})

test('a duplicate id is one message', () => {
  const bundle = normalizeDiscordFeeds(
    rawBundle({
      newsAndUpdates: rawChannel('news', [rawMessage('100'), rawMessage('100', { text: 'edited' }), rawMessage('200')]),
      serverStatus: rawChannel('status', [rawMessage('300', { url: `${STATUS_URL}/300` })])
    })
  )
  assert.ok(bundle !== null)
  const nu = bundle.channels.newsAndUpdates
  assert.ok(nu !== undefined)
  assert.equal(nu.count, 2)
})

test('the same article posted twice under a new id is one message — the newest wins', () => {
  // A repost, a bot retry, a harvest that overlapped: same text, same author, same
  // attachment links is one article to the reader, whatever snowflake it arrived on.
  // Owner, 2026-12-17: "a check so the same article does not get posted twice".
  const same = { text: 'Frostfell begins tonight!', author: 'Angeliana', attachments: [] }
  const bundle = normalizeDiscordFeeds(
    rawBundle({
      newsAndUpdates: rawChannel('news', [rawMessage('300', same), rawMessage('200', same), rawMessage('100', same)]),
      // The same article in the OTHER channel is that channel's own message: dedupe is per
      // channel, so each feed says what it carries and the merged All view can name both.
      serverStatus: rawChannel('status', [rawMessage('300', { ...same, url: `${STATUS_URL}/300` })])
    })
  )
  assert.ok(bundle !== null)
  const nu = bundle.channels.newsAndUpdates
  assert.ok(nu !== undefined)
  assert.equal(nu.count, 1, 'three snowflakes, one article')
  assert.equal(nu.messages[0].id, '300', 'the newest occurrence wins')
  const ss = bundle.channels.serverStatus
  assert.ok(ss !== undefined)
  assert.equal(ss.count, 1, 'the other channel keeps its own copy — dedupe is per channel')
})

test('same words from a different author, or with a different attachment, is not a duplicate', () => {
  const bundle = normalizeDiscordFeeds(
    rawBundle({
      newsAndUpdates: rawChannel('news', [
        rawMessage('100', { text: 'Same words' }),
        rawMessage('200', { text: 'Same words', author: 'Brasse' }),
        rawMessage('300', { text: 'Same words', attachments: [{ name: 'a.png', url: 'https://cdn.discordapp.com/a.png' }] })
      ]),
      serverStatus: rawChannel('status', [rawMessage('300', { url: `${STATUS_URL}/300` })])
    })
  )
  assert.ok(bundle !== null)
  const nu = bundle.channels.newsAndUpdates
  assert.ok(nu !== undefined)
  assert.equal(nu.count, 3, 'author and attachment links are part of what makes an article the same')
})

test('the same words hours apart are separate events — only close-in-time reposts collapse', () => {
  // The real #server-status case (owner, 2026-12-17): "Servers are unlocked!" recurs after
  // every maintenance window — five of them in the harvest, weeks apart. Each is its own
  // event; identical content minutes apart is a retry or a repost.
  const mk = (id: string, ts: string): Record<string, unknown> =>
    rawMessage(id, { text: 'Servers are unlocked!', timestamp: ts, date: ts.slice(0, 10) })
  const bundle = normalizeDiscordFeeds(
    rawBundle({
      newsAndUpdates: rawChannel('news', [
        mk('900', '2026-12-16T18:00:00.000000+00:00'),
        mk('800', '2026-12-16T17:40:00.000000+00:00'),
        mk('700', '2026-12-16T12:00:00.000000+00:00')
      ]),
      serverStatus: rawChannel('status', [rawMessage('300', { url: `${STATUS_URL}/300` })])
    })
  )
  assert.ok(bundle !== null)
  const nu = bundle.channels.newsAndUpdates
  assert.ok(nu !== undefined)
  assert.equal(nu.count, 2, 'the 20-minute repost collapses; the 6-hours-apart event stays')
  assert.deepEqual(
    nu.messages.map((m) => m.id),
    ['900', '700'],
    'newest first; 800 was a repost of 900'
  )
})

test('the guild channels ride along: four channels, each standing on its own', () => {
  // The Guild tab (owner, 2026-12-17): two more channels on the guild's server, bundled
  // and normalized by the same rules — a channel absent from the file is absent, not empty.
  const bundle = normalizeDiscordFeeds(
    rawBundle({
      newsAndUpdates: rawChannel('news', [rawMessage('100')]),
      serverStatus: rawChannel('status', [rawMessage('300', { url: `${STATUS_URL}/300` })]),
      guildRaids: rawGuildChannel('raids', [rawMessage('400', { url: `${GUILD_RAIDS_URL}/400` })]),
      guildNews: rawGuildChannel('news', [rawMessage('500', { url: `${GUILD_NEWS_URL}/500` })])
    })
  )
  assert.ok(bundle !== null)
  assert.equal(Object.keys(bundle.channels).length, 4, 'all four channels survive')
  const raids = bundle.channels.guildRaids
  const news = bundle.channels.guildNews
  assert.ok(raids !== undefined)
  assert.ok(news !== undefined)
  assert.equal(raids.messages[0].url, `${GUILD_RAIDS_URL}/400`)
  assert.equal(news.count, 1)
})

test('a bundle that is not schema 1, or has no channels object, is no bundle', () => {
  assert.equal(normalizeDiscordFeeds(rawBundle(BOTH, { schemaVersion: 2 })), null)
  assert.equal(normalizeDiscordFeeds(rawBundle(BOTH, { channels: 'nope' })), null)
  assert.equal(normalizeDiscordFeeds(null), null)
  assert.equal(normalizeDiscordFeeds(undefined), null)
})

test('one corrupt channel kills only its own pane', () => {
  const bundle = normalizeDiscordFeeds(
    rawBundle({
      newsAndUpdates: rawChannel('news', [rawMessage('100')]),
      // A channel whose header cannot be a channel: absent from the bundle, not empty.
      serverStatus: { channelId: 'nope', guildId: '1435786469968183456', slug: 'server-status', label: 'x', count: 0, messages: [] }
    })
  )
  assert.ok(bundle !== null)
  assert.ok(bundle.channels.newsAndUpdates !== undefined, 'the healthy channel survives')
  assert.equal(bundle.channels.serverStatus, undefined, 'the corrupt one is absent, not empty')
})

test('a bundle where neither channel survived is no bundle', () => {
  assert.equal(normalizeDiscordFeeds(rawBundle({ newsAndUpdates: 'x', serverStatus: 'y' })), null)
  assert.equal(normalizeDiscordFeeds(rawBundle({})), null)
})

// ---- the message --------------------------------------------------------------------------------

test('a message is dropped, not guessed: bad id, foreign url, empty post', () => {
  const bundle = normalizeDiscordFeeds(
    rawBundle({
      newsAndUpdates: rawChannel('news', [
        rawMessage('abc'),
        rawMessage('200', { url: 'https://evil.example/channels/1/2/200' }),
        rawMessage('300', { text: '', attachments: [] }),
        rawMessage('400', { text: '', attachments: [{ name: 'a.png', url: 'https://cdn.discordapp.com/a.png' }] }),
        rawMessage('500')
      ]),
      serverStatus: rawChannel('status', [rawMessage('300', { url: `${STATUS_URL}/300` })])
    })
  )
  assert.ok(bundle !== null)
  const nu = bundle.channels.newsAndUpdates
  assert.ok(nu !== undefined)
  assert.deepEqual(
    nu.messages.map((m) => m.id),
    ['500', '400'],
    'newest first; the empty post with an attachment stays, the rest are dropped'
  )
})

test('missing provenance is explicit, and the date falls back to the timestamp', () => {
  const bundle = normalizeDiscordFeeds(
    rawBundle({
      newsAndUpdates: rawChannel('news', [
        rawMessage('100', { author: null }),
        rawMessage('200', { date: null, timestamp: '2026-11-01T12:00:00.000000+00:00' }),
        rawMessage('300', { date: null, timestamp: 'garbage' })
      ]),
      serverStatus: rawChannel('status', [rawMessage('300', { url: `${STATUS_URL}/300` })])
    })
  )
  assert.ok(bundle !== null)
  const nu = bundle.channels.newsAndUpdates
  assert.ok(nu !== undefined)
  const byId = new Map(nu.messages.map((m) => [m.id, m]))
  assert.deepEqual(byId.get('100')?.missing, ['author'])
  assert.equal(byId.get('200')?.date, '2026-11-01', 'a missing date is derived from the timestamp')
  assert.deepEqual(byId.get('300')?.missing, ['date'])
})

test('text is capped, and only https attachments survive', () => {
  const bundle = normalizeDiscordFeeds(
    rawBundle({
      newsAndUpdates: rawChannel('news', [
        rawMessage('100', {
          text: 'x'.repeat(5000),
          attachments: Array.from({ length: 10 }, (_unused, i) => ({
            name: `a${String(i)}.png`,
            url: `https://cdn.discordapp.com/a${String(i)}.png`
          }))
        }),
        rawMessage('200', {
          attachments: [
            { name: 'b.png', url: 'http://cdn.discordapp.com/b.png' },
            'nope',
            { name: 'c.png', url: 'https://cdn.discordapp.com/c.png' }
          ]
        })
      ]),
      serverStatus: rawChannel('status', [rawMessage('300', { url: `${STATUS_URL}/300` })])
    })
  )
  assert.ok(bundle !== null)
  const nu = bundle.channels.newsAndUpdates
  assert.ok(nu !== undefined)
  const byId = new Map(nu.messages.map((m) => [m.id, m]))
  assert.equal(byId.get('100')?.text.length, 4000)
  assert.equal(byId.get('100')?.attachments.length, 8, 'the attachment cap holds')
  assert.deepEqual(
    byId.get('200')?.attachments,
    [{ name: 'c.png', url: 'https://cdn.discordapp.com/c.png' }],
    'a non-https link and a malformed entry are dropped'
  )
})

// ---- the snowflake helpers ----------------------------------------------------------------------

test('isAfter compares snowflakes as BigInt and fails closed on garbage', () => {
  // Lexicographic order would say '99' > '100'; a Number compare would tie these two.
  assert.equal(isAfter('100', '99'), true)
  assert.equal(isAfter('99', '100'), false)
  assert.equal(isAfter('1582899683158925464', '1582899683158925463'), true)
  assert.equal(isAfter('1582899683158925464', '1582899683158925464'), false)
  assert.equal(isAfter('abc', '1'), false)
  assert.equal(isAfter('1', 'abc'), false)
  assert.equal(isAfter('', ''), false)
})

test('latestMessageId is the read horizon target', () => {
  assert.equal(latestMessageId([]), null)
  const bundle = normalizeDiscordFeeds(
    rawBundle({
      newsAndUpdates: rawChannel('news', [rawMessage('150'), rawMessage('1582899683158925464'), rawMessage('99')]),
      serverStatus: rawChannel('status', [rawMessage('300', { url: `${STATUS_URL}/300` })])
    })
  )
  assert.ok(bundle !== null)
  const nu = bundle.channels.newsAndUpdates
  assert.ok(nu !== undefined)
  assert.equal(latestMessageId(nu.messages), '1582899683158925464')
})