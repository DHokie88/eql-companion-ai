// youtubeFeeds.test.mts — the EQL YouTube feed's PURE decisions (src/shared/youtubeFeeds.ts): the
// Atom parser, the cache re-validation, the sort and the view shaping. Pure and synthetic — no
// files, no network — the same convention discordFeeds.test.mts states for the bundle. The parser
// is driven against a real-shaped Atom feed here so the one thing that must never be wrong (a link
// to the video) is pinned before main ever reaches the live site.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildYouTubeView,
  EMPTY_YOUTUBE_CACHE,
  normalizeVideo,
  normalizeYouTubeCache,
  parseYouTubeFeed,
  sortVideosNewestFirst,
  YOUTUBE_CHANNELS,
  type YouTubeVideo
} from '../src/shared/youtubeFeeds'

const CHANNEL = YOUTUBE_CHANNELS[0]

// A real-shaped Atom feed: two well-formed entries, one with no <yt:videoId> (skipped — it could
// not be linked to), one that repeats the first entry's id (deduped), and one whose id is not a
// video id at all (skipped). Titles carry XML entities the parser must decode.
const FEED = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/feeds/2016" xmlns:media="http://search.yahoo.com/mrss/">
  <title>Uploads from HigherThoughtGaming</title>
  <entry>
    <id>yt:video:EHYDtw30Kss</id>
    <yt:videoId>EHYDtw30Kss</yt:videoId>
    <yt:channelId>UCST38DWZEL5YS8qjOl_tzsA</yt:channelId>
    <title>Talking EQL #22 &amp; Kunark Unique Items</title>
    <link rel="alternate" href="https://www.youtube.com/watch?v=EHYDtw30Kss"/>
    <author><name>HigherThoughtGaming</name></author>
    <published>2026-12-15T18:30:00+00:00</published>
    <media:group>
      <media:thumbnail url="https://i2.ytimg.com/vi/EHYDtw30Kss/hqdefault.jpg" width="480" height="360"/>
      <media:community><media:statistics views="5700"/></media:community>
    </media:group>
  </entry>
  <entry>
    <yt:videoId>abc12345678</yt:videoId>
    <title>No views element, older post</title>
    <published>2026-12-10T12:00:00+00:00</published>
  </entry>
  <entry>
    <id>yt:video:NOVIDEOIDHERE</id>
    <title>No yt:videoId element at all</title>
    <published>2026-12-11T12:00:00+00:00</published>
  </entry>
  <entry>
    <yt:videoId>EHYDtw30Kss</yt:videoId>
    <title>Repost of the first entry</title>
    <published>2026-12-15T19:00:00+00:00</published>
  </entry>
  <entry>
    <yt:videoId>not-a-valid-id</yt:videoId>
    <title>Id is not an 11-character video id</title>
    <published>2026-12-12T12:00:00+00:00</published>
  </entry>
</feed>`

// ---- the parser ---------------------------------------------------------------------------------

test('a real-shaped feed parses to one row per well-formed, unseen video id', () => {
  const videos = parseYouTubeFeed(FEED, CHANNEL)
  assert.equal(videos.length, 2, 'the no-id, the duplicate and the malformed-id entries are all out')
  assert.deepEqual(
    videos.map((v) => v.id),
    ['EHYDtw30Kss', 'abc12345678'],
    'feed order is preserved; the parser does not sort (that is the view builder’s job)'
  )
})

test('a parsed row links to its video, decodes its title, and is tagged with the channel it came from', () => {
  const [first] = parseYouTubeFeed(FEED, CHANNEL)
  assert.ok(first !== undefined)
  assert.equal(first.title, 'Talking EQL #22 & Kunark Unique Items', '&amp; is decoded')
  assert.equal(first.url, 'https://www.youtube.com/watch?v=EHYDtw30Kss', 'the watch link is derived from the id')
  assert.equal(first.thumbnailUrl, 'https://i.ytimg.com/vi/EHYDtw30Kss/hqdefault.jpg', 'the thumbnail is derived, not parsed')
  assert.equal(first.views, 5700)
  assert.equal(first.publishedAt, Date.parse('2026-12-15T18:30:00+00:00'))
  assert.equal(first.channelKey, CHANNEL.key)
  assert.equal(first.channelName, CHANNEL.name)
})

test('a missing view count is null, and a missing publish time is null rather than a wrong number', () => {
  const videos = parseYouTubeFeed(FEED, CHANNEL)
  const second = videos[1]
  assert.ok(second !== undefined)
  assert.equal(second.views, null, 'no media:statistics element')
  assert.equal(second.publishedAt, Date.parse('2026-12-10T12:00:00+00:00'))
  const noDate = parseYouTubeFeed('<feed><entry><yt:videoId>zz9zz9zz9zz</yt:videoId><title>Undated</title></entry></feed>', CHANNEL)
  assert.equal(noDate[0]?.publishedAt, null)
})

test('an empty title becomes "Untitled video", and a long one is capped', () => {
  const videos = parseYouTubeFeed(
    `<feed><entry><yt:videoId>aa11aa11aa1</yt:videoId><title></title></entry><entry><yt:videoId>bb22bb22bb2</yt:videoId><title>${'x'.repeat(400)}</title></entry></feed>`,
    CHANNEL
  )
  assert.equal(videos[0]?.title, 'Untitled video')
  assert.equal(videos[1]?.title.length, 300)
})

// ---- the cache re-validation ---------------------------------------------------------------------

const VALID_RAW: YouTubeVideo = {
  id: 'EHYDtw30Kss',
  title: 'A video',
  url: 'https://www.youtube.com/watch?v=EHYDtw30Kss',
  thumbnailUrl: 'https://i.ytimg.com/vi/EHYDtw30Kss/hqdefault.jpg',
  publishedAt: 1_765_823_400_000,
  channelKey: 'higherThoughtGaming',
  channelName: 'HigherThoughtGaming',
  views: 100
}

test('normalizeVideo re-checks every field and takes the channel name from the config, not the row', () => {
  const v = normalizeVideo(VALID_RAW)
  assert.ok(v !== null)
  assert.equal(v.id, 'EHYDtw30Kss')
  assert.equal(v.channelName, CHANNEL.name, 'the name comes from YOUTUBE_CHANNELS, so a stale cache cannot rename a channel')
  assert.equal(v.url, 'https://www.youtube.com/watch?v=EHYDtw30Kss')
})

test('normalizeVideo refuses a bad id, an unknown channel, or a non-object', () => {
  assert.equal(normalizeVideo({ ...VALID_RAW, id: 'short' }), null, 'an id that is not an 11-character video id')
  assert.equal(normalizeVideo({ ...VALID_RAW, channelKey: 'nope' }), null, 'a channel the config does not carry')
  assert.equal(normalizeVideo(null), null)
  assert.equal(normalizeVideo('x'), null)
  assert.equal(normalizeVideo([]), null)
})

test('normalizeVideo fills honest defaults for a missing title, a non-https thumbnail, or garbage numbers', () => {
  assert.equal(normalizeVideo({ ...VALID_RAW, title: '' })?.title, 'Untitled video')
  assert.equal(
    normalizeVideo({ ...VALID_RAW, thumbnailUrl: 'http://insecure/x.jpg' })?.thumbnailUrl,
    'https://i.ytimg.com/vi/EHYDtw30Kss/hqdefault.jpg',
    'a non-https thumbnail is replaced by the derived one'
  )
  assert.equal(normalizeVideo({ ...VALID_RAW, publishedAt: 'yesterday' })?.publishedAt, null)
  assert.equal(normalizeVideo({ ...VALID_RAW, views: Number.NaN })?.views, null)
})

test('normalizeYouTubeCache de-duplicates by id, sorts newest first, and refuses anything else', () => {
  const older: YouTubeVideo = { ...VALID_RAW, id: 'olderolder1', publishedAt: 1 }
  const newer: YouTubeVideo = { ...VALID_RAW, id: 'newernewer1', publishedAt: 2 }
  const cache = normalizeYouTubeCache({ v: 1, videos: [older, newer, { ...newer }], fetchedAt: 123 })
  assert.deepEqual(
    cache.videos.map((v) => v.id),
    ['newernewer1', 'olderolder1'],
    'newest first, the duplicate collapsed'
  )
  assert.equal(cache.fetchedAt, 123)
  assert.deepEqual(normalizeYouTubeCache(null), EMPTY_YOUTUBE_CACHE)
  assert.deepEqual(normalizeYouTubeCache({ videos: 'nope' }).videos, [])
})

// ---- the sort and the view -----------------------------------------------------------------------

test('sortVideosNewestFirst puts a missing publish time at the back rather than crashing', () => {
  const mk = (id: string, publishedAt: number | null): YouTubeVideo => ({ ...VALID_RAW, id, publishedAt })
  const sorted = sortVideosNewestFirst([mk('a', 100), mk('b', null), mk('c', 300), mk('d', 200)])
  assert.deepEqual(
    sorted.map((v) => v.id),
    ['c', 'd', 'a', 'b']
  )
})

test('buildYouTubeView sorts the merged list and carries the fetch state through', () => {
  const mk = (id: string, publishedAt: number): YouTubeVideo => ({ ...VALID_RAW, id, publishedAt })
  const view = buildYouTubeView([mk('a', 100), mk('b', 300)], { fetchedAt: 5, error: null, loading: false })
  assert.deepEqual(
    view.videos.map((v) => v.id),
    ['b', 'a']
  )
  assert.equal(view.fetchedAt, 5)
  assert.equal(view.error, null)
  assert.equal(view.loading, false)
})