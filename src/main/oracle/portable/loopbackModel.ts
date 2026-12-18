/**
 * The opt-in loopback model transport (Ask data I). Pure Node, no Electron, no packages: it
 * speaks only to http://127.0.0.1:<validated port> - the OpenAI-compatible endpoint the user
 * configured and opted into on their own machine. The URL is built from a validated port
 * NUMBER and two fixed paths, never from user-supplied strings, so no payload can steer a
 * request off loopback. No redirects are followed, no ambient auth or proxy is consulted, and
 * every failure is a fixed string: server bodies, socket diagnostics and rejected input values
 * never leave this module. EQO owns the provider wiring and the opt-in setting; this file is
 * the transport underneath both.
 */
import { request as httpRequest, type ClientRequest, type IncomingMessage } from 'node:http'

export const LOOPBACK_HOST = '127.0.0.1'
/** Cap on any answer: far above a legitimate completion, low enough to bound a hostile server. */
export const MAX_RESPONSE_BYTES = 2_000_000
const REQUEST_TIMEOUT_MS = 60_000

const CANCELLED = 'Question cancelled.'
const UNREADABLE = 'The local model returned an unreadable response.'
const TOO_LARGE = 'The local model response was too large.'
const DROPPED = 'The local model connection dropped mid-response.'
const UNREACHABLE = 'Could not reach the local model. Check that the model service is running on this computer.'
const REDIRECTED = 'The local model tried to redirect this request. Redirects are not followed.'
const TIMED_OUT = 'The local model timed out. Try again, or check the model service on this computer.'
const MALFORMED = 'The local model request is malformed.'
const NO_QUESTION = 'There is no question to ask the local model.'
const UNSERIALIZABLE = 'The local model request could not be prepared.'

const STATUS_MESSAGES: Record<number, string> = {
  400: 'The local model did not understand the request.',
  401: 'The local model refused the request.',
  403: 'The local model refused the request.',
  404: 'No local model service was found on that port.',
  408: TIMED_OUT,
  429: 'The local model is busy. Wait a moment and try again.'
}

/** The port is a number or it is nothing: an integer in 1..65535, and never echoed back. */
export function validateLoopbackPort(port: unknown): number {
  if (typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error('The local model port is not a valid number.')
  }
  return port
}

interface Plan { port: number; method: 'GET' | 'POST'; path: string; body: string | null }

/** probe=true asks for the model list; anything else must carry a body to ask with. */
function planRequest(port: unknown, payload: unknown): Plan {
  const checkedPort = validateLoopbackPort(port)
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) throw new Error(MALFORMED)
  const request = payload as { probe?: unknown; body?: unknown }
  if (request.probe === true) return { port: checkedPort, method: 'GET', path: '/v1/models', body: null }
  if (request.body === undefined || request.body === null) throw new Error(NO_QUESTION)
  let body: string
  try {
    body = JSON.stringify(request.body)
  } catch {
    throw new Error(UNSERIALIZABLE)
  }
  return { port: checkedPort, method: 'POST', path: '/v1/chat/completions', body }
}

/** null means "acceptable"; anything else is a fixed, privacy-preserving failure. */
function statusFailure(status: number): Error | null {
  if (status >= 300 && status < 400) return new Error(REDIRECTED)
  if (status >= 200 && status < 300) return null
  const fixed = STATUS_MESSAGES[status]
    ?? (status >= 500 ? 'The local model returned an error.' : 'The local model returned an unexpected response.')
  return new Error(fixed)
}

function readBoundedResponse(res: IncomingMessage, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    res.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > limit) {
        res.destroy()
        reject(new Error(TOO_LARGE))
        return
      }
      chunks.push(chunk)
    })
    res.on('error', () => {
      res.destroy()
      reject(new Error(DROPPED))
    })
    res.on('end', () => resolve(Buffer.concat(chunks)))
  })
}

/**
 * Ask the user's own local model. `payload.probe === true` fetches the model list; otherwise
 * `payload.body` is POSTed as the chat-completion request. Rejects with fixed, privacy-preserving
 * messages; `signal` cancels in flight or before the request is sent.
 */
export function requestLoopbackModel(port: number, payload: unknown, signal?: AbortSignal): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let plan: Plan
    try {
      plan = planRequest(port, payload)
    } catch (error) {
      reject(error instanceof Error ? error : new Error(MALFORMED))
      return
    }
    if (signal?.aborted) {
      reject(new Error(CANCELLED))
      return
    }
    let settled = false
    // One mutable handle bag: finish() must be able to reach the timer and the request no
    // matter which of the three failure paths (timeout, abort, socket) fires first.
    const state: { timer?: ReturnType<typeof setTimeout>; req?: ClientRequest } = {}
    const finish = (error?: Error, value?: unknown): void => {
      if (settled) return
      settled = true
      if (state.timer !== undefined) clearTimeout(state.timer)
      signal?.removeEventListener('abort', onAbort)
      state.req?.destroy()
      if (error) reject(error)
      else resolve(value)
    }
    function onAbort(): void {
      finish(new Error(CANCELLED))
    }
    state.timer = setTimeout(() => finish(new Error(TIMED_OUT)), REQUEST_TIMEOUT_MS)
    signal?.addEventListener('abort', onAbort, { once: true })
    state.req = httpRequest({
      host: LOOPBACK_HOST,
      port: plan.port,
      method: plan.method,
      path: plan.path,
      headers: plan.body === null
        ? { accept: 'application/json' }
        : { accept: 'application/json', 'content-type': 'application/json' }
    }, (res) => {
      const failure = statusFailure(res.statusCode ?? 0)
      if (failure) {
        res.destroy()
        finish(failure)
        return
      }
      readBoundedResponse(res, MAX_RESPONSE_BYTES).then((buf) => {
        try {
          finish(undefined, JSON.parse(buf.toString('utf8')))
        } catch {
          finish(new Error(UNREADABLE))
        }
      }, (error: unknown) => finish(error instanceof Error ? error : new Error(DROPPED)))
    })
    state.req.on('error', () => finish(new Error(UNREACHABLE)))
    state.req.end(plan.body ?? undefined)
  })
}