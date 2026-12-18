/**
 * Defensive HTTP(S) GET transport.
 *
 * The public entry point resolves and validates a URL, resolves DNS to public
 * addresses only, pins the socket connection to one validated address through a
 * custom lookup, and repeats that whole sequence for every redirect. Response
 * bodies are bounded and only text-like content is returned as raw text.
 */
import type { IncomingHttpHeaders } from 'node:http'
import type { Readable } from 'node:stream'
import { RequestGate } from './gate'
import {
  isSafeAddress,
  normalizeAddress,
  PublicWebError,
  validatePublicUrl,
  type PublicUrl,
  type ResolvedAddress
} from './policy'

export interface PinnedRequestPlan {
  protocol: 'http:' | 'https:'
  hostname: string
  port: string
  path: string
  address: string
  family: 4 | 6
}

export interface AttemptResponse {
  statusCode: number
  headers: IncomingHttpHeaders
  body: Readable
}

export interface PublicTextResult {
  text: string
  url: string
}

export interface PublicWebDeps {
  lookup(hostname: string, signal: AbortSignal): Promise<ResolvedAddress[]>
  request(plan: PinnedRequestPlan, signal: AbortSignal): Promise<AttemptResponse>
  gate: RequestGate
  maxBodyBytes?: number
  maxRedirects?: number
  maxAttempts?: number
  attemptTimeoutMs?: number
}

export const DEFAULT_MAX_BODY_BYTES = 1_000_000
export const DEFAULT_MAX_REDIRECTS = 3
export const DEFAULT_MAX_ATTEMPTS = 3
export const DEFAULT_ATTEMPT_TIMEOUT_MS = 15_000
const MAX_RETRY_AFTER_MS = 30_000
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])

function abortError(signal: AbortSignal): Error {
  return signal.reason instanceof Error ? signal.reason : new Error('The request was cancelled.')
}

export function matchesPinnedHost(plan: PinnedRequestPlan, hostname: string): boolean {
  const unbracket = (value: string): string => value.replace(/^\[|\]$/g, '').toLowerCase()
  return unbracket(plan.hostname) === unbracket(hostname)
}

export async function resolvePinnedAddress(
  hostname: string,
  lookup: PublicWebDeps['lookup'],
  signal: AbortSignal
): Promise<ResolvedAddress> {
  signal.throwIfAborted()
  const literal = normalizeAddress(hostname)
  if (literal !== undefined) {
    if (!isSafeAddress(literal)) {
      throw new PublicWebError('This IP address is not an allowed public address.', 'address-blocked')
    }
    return literal
  }
  const records = await lookup(hostname, signal)
  signal.throwIfAborted()
  const safe = records.flatMap(record => {
    const normalized = normalizeAddress(record.address)
    return normalized !== undefined && isSafeAddress(normalized) ? [normalized] : []
  })
  if (safe.length === 0) {
    throw new PublicWebError('DNS did not return an allowed public address.', 'dns')
  }
  return safe[0]
}

export function isAcceptableContentType(value: string | undefined): boolean {
  const type = (value ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
  return (
    type.startsWith('text/') ||
    type === 'application/json' ||
    type === 'application/xml' ||
    type === 'application/xhtml+xml' ||
    type.endsWith('+json') ||
    type.endsWith('+xml')
  )
}

export function retryAfterDelayMs(header: string | undefined, now: number): number {
  const raw = header?.trim()
  if (raw === undefined || raw === '') return 0
  const seconds = Number(raw)
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(Math.round(seconds * 1_000), MAX_RETRY_AFTER_MS)
  }
  const date = Date.parse(raw)
  if (!Number.isFinite(date)) return 0
  return Math.min(Math.max(date - now, 0), MAX_RETRY_AFTER_MS)
}

export async function readBoundedText(
  response: AttemptResponse,
  maxBytes: number,
  signal: AbortSignal
): Promise<string> {
  if (!isAcceptableContentType(response.headers['content-type'])) {
    response.body.destroy()
    throw new PublicWebError('The response content type is not text-like.', 'response')
  }
  const declared = Number(response.headers['content-length'])
  if (Number.isFinite(declared) && declared > maxBytes) {
    response.body.destroy()
    throw new PublicWebError('The response declared an oversized body.', 'size')
  }
  const chunks: Buffer[] = []
  let total = 0
  const onAbort = (): void => {
    response.body.destroy(abortError(signal))
  }
  signal.addEventListener('abort', onAbort, { once: true })
  try {
    for await (const chunk of response.body) {
      const bytes = Buffer.from(chunk as string | Uint8Array)
      total += bytes.length
      if (total > maxBytes) {
        response.body.destroy()
        throw new PublicWebError('The response body exceeded the size limit.', 'size')
      }
      chunks.push(bytes)
    }
  } finally {
    signal.removeEventListener('abort', onAbort)
  }
  return Buffer.concat(chunks).toString('utf8')
}

function discardResponse(response: AttemptResponse): void {
  response.body.destroy()
}

async function attemptWithTimeout(
  plan: PinnedRequestPlan,
  deps: PublicWebDeps,
  signal: AbortSignal
): Promise<AttemptResponse> {
  const controller = new AbortController()
  let timedOut = false
  const timeoutError = new PublicWebError('The request timed out.', 'timeout')
  const onExternalAbort = (): void => controller.abort(abortError(signal))
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort(timeoutError)
  }, deps.attemptTimeoutMs ?? DEFAULT_ATTEMPT_TIMEOUT_MS)
  signal.addEventListener('abort', onExternalAbort, { once: true })
  try {
    return await deps.request(plan, controller.signal)
  } catch (error) {
    if (timedOut) throw timeoutError
    throw error
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', onExternalAbort)
  }
}

function redirectTarget(current: PublicUrl, response: AttemptResponse): PublicUrl {
  const location = response.headers.location
  if (location === undefined || location.trim() === '') {
    throw new PublicWebError('A redirect response had no Location header.', 'redirect')
  }
  let next: URL
  try {
    next = new URL(location, current.url)
  } catch {
    throw new PublicWebError('The redirect Location could not be parsed.', 'redirect')
  }
  return validatePublicUrl(next.href)
}

/**
 * Dependency-injected core. The production wrapper supplies Node DNS and
 * http/https; synthetic tests supply fakes and never open a socket.
 */
export async function fetchPublicTextWithDeps(
  url: string,
  signal: AbortSignal,
  deps: PublicWebDeps
): Promise<PublicTextResult> {
  signal.throwIfAborted()
  let current = validatePublicUrl(url)
  let redirects = 0
  let attempts = 0
  for (;;) {
    signal.throwIfAborted()
    const pinned = await resolvePinnedAddress(
      current.hostname,
      (hostname, abortSignal) => deps.lookup(hostname, abortSignal),
      signal
    )
    const plan: PinnedRequestPlan = {
      protocol: current.url.protocol as 'http:' | 'https:',
      hostname: current.hostname,
      port: current.port,
      path: current.path,
      address: pinned.address,
      family: pinned.family
    }
    attempts += 1
    const response = await deps.gate.run(current.hostname, signal, () =>
      attemptWithTimeout(plan, deps, signal)
    )
    if (REDIRECT_STATUSES.has(response.statusCode)) {
      discardResponse(response)
      if (redirects >= (deps.maxRedirects ?? DEFAULT_MAX_REDIRECTS)) {
        throw new PublicWebError('Too many redirects.', 'redirect')
      }
      current = redirectTarget(current, response)
      redirects += 1
      continue
    }
    if (response.statusCode === 429 && attempts < (deps.maxAttempts ?? DEFAULT_MAX_ATTEMPTS)) {
      const delay = retryAfterDelayMs(response.headers['retry-after'], Date.now())
      discardResponse(response)
      deps.gate.hold(current.hostname, delay)
      continue
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      discardResponse(response)
      throw new PublicWebError(`The server returned HTTP ${String(response.statusCode)}.`, 'response')
    }
    const text = await readBoundedText(response, deps.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES, signal)
    return { text, url: current.url.href }
  }
}