// youtubeFeeds/net.ts — the one outbound origin the YouTube feed uses, and the GET that reaches
// it. A DELIBERATE OUTBOUND ORIGIN (AGENTS.md "Cloud"): `https://www.youtube.com`, GET only, from
// main only, 15 s per request, a plain browser User-Agent and nothing else in the request. No
// cookie, no id, no version, no key: the feed is public RSS, so YouTube learns only that somebody
// read its public channel feeds — which is what a browser visit tells it too. Nothing secret ever
// leaves this process.
//
// It mirrors patchNotes/net.ts deliberately: the same timeout, the same size cap, the same origin
// discipline, so the one outbound shape this app has is stated once per origin and not re-derived.
// UNDER `EQ_E2E` the fetch is skipped entirely (see index.ts), so the headless suite never reaches
// the live site; the parser is unit-tested against committed fixture XML instead.

import { YOUTUBE_ORIGIN } from '../../shared/youtubeFeeds'

export const REQUEST_TIMEOUT_MS = 15_000
/** A channel RSS feed is ~50 kB; anything past this is not one. */
export const MAX_FEED_BYTES = 4 * 1024 * 1024
/** A browser's, because the site serves browsers. It names nothing about this app or its user. */
export const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'

/** The origins a YouTube feed response may come from: the feed host, and its bare apex. */
const OK_ORIGINS = new Set([YOUTUBE_ORIGIN, 'https://youtube.com'])

/**
 * GET one channel's RSS feed as text. Rejects on a network error, the timeout, a non-2xx status, a
 * redirect that leaves YouTube, or a body over the size cap.
 */
export async function fetchFeedText(url: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const res = await fetchImpl(url, {
    method: 'GET',
    redirect: 'follow',
    credentials: 'omit',
    headers: { 'User-Agent': BROWSER_UA, Accept: 'application/atom+xml, application/xml, text/xml' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  })
  if (res.url !== '' && !OK_ORIGINS.has(new URL(res.url).origin)) throw new Error('redirected off the YouTube origin')
  if (!res.ok) throw new Error(`HTTP ${String(res.status)}`)
  return new TextDecoder('utf-8').decode(await readCapped(res, MAX_FEED_BYTES))
}

/** The body, read chunk by chunk and abandoned the moment it passes `cap`: never buffered whole first. */
export async function readCapped(res: Response, cap: number): Promise<Uint8Array> {
  if (res.body === null) return new Uint8Array(0)
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > cap) {
      await reader.cancel().catch(() => undefined)
      throw new Error('feed too large')
    }
    chunks.push(value)
  }
  const out = new Uint8Array(total)
  let at = 0
  for (const c of chunks) {
    out.set(c, at)
    at += c.byteLength
  }
  return out
}