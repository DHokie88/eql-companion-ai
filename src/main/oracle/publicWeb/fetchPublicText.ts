/**
 * Production wrapper for the defensive public web transport.
 *
 * It supplies Node DNS and http/https to the dependency-injected core, with a
 * process-wide per-host pace. No cookies, credentials, forwarded headers, or
 * automatic redirect following are used; redirects are revalidated and
 * re-pinned by the core.
 */
import { lookup as dnsLookup } from 'node:dns/promises'
import {
  request as httpRequest,
  type OutgoingHttpHeaders,
  type RequestOptions
} from 'node:http'
import { request as httpsRequest } from 'node:https'
import type { LookupFunction } from 'node:net'
import { RequestGate } from './gate'
import {
  fetchPublicTextWithDeps,
  matchesPinnedHost,
  type AttemptResponse,
  type PinnedRequestPlan,
  type PublicTextResult,
  type PublicWebDeps
} from './transport'

const USER_AGENT = 'EQ-Oracle/0.38 (+https://github.com/DHokie88/eqo; public-data research)'
const productionGate = new RequestGate()

function safeHeaders(): OutgoingHttpHeaders {
  return {
    accept: 'text/plain, application/json, application/xml, text/html;q=0.8, */*;q=0.2',
    'accept-encoding': 'identity',
    connection: 'close',
    'user-agent': USER_AGENT
  }
}

function pinnedLookup(plan: PinnedRequestPlan): LookupFunction {
  return (hostname, options, callback) => {
    if (!matchesPinnedHost(plan, hostname)) {
      const error = new Error('The connection lookup did not match the validated host.')
      Object.assign(error, { code: 'ENOTFOUND' })
      callback(error, '', 0)
      return
    }
    if (options.all === true) {
      callback(null, [{ address: plan.address, family: plan.family }])
      return
    }
    callback(null, plan.address, plan.family)
  }
}

function nodeRequest(plan: PinnedRequestPlan, signal: AbortSignal): Promise<AttemptResponse> {
  const options: RequestOptions = {
    agent: false,
    headers: safeHeaders(),
    hostname: plan.hostname,
    lookup: pinnedLookup(plan),
    method: 'GET',
    path: plan.path,
    port: Number(plan.port),
    protocol: plan.protocol,
    signal,
    timeout: 15_000
  }
  const request = plan.protocol === 'https:' ? httpsRequest : httpRequest
  return new Promise((resolve, reject) => {
    const pending = request(options, response => {
      response.on('error', reject)
      resolve({
        statusCode: response.statusCode ?? 0,
        headers: response.headers,
        body: response
      })
    })
    pending.once('error', reject)
    pending.on('timeout', () => pending.destroy(new Error('The request timed out.')))
    pending.end()
  })
}

const productionDeps: PublicWebDeps = {
  gate: productionGate,
  lookup: async hostname => {
    const records = await dnsLookup(hostname, { all: true })
    return records.map(record => ({
      address: record.address,
      family: record.family === 6 ? 6 : 4
    }))
  },
  request: nodeRequest
}

/** Ask approves a specific page, not a chain. Refuse even the first hop before DNS. */
export function fetchSelectedPage(url: string, signal: AbortSignal, deps = productionDeps): Promise<PublicTextResult> {
  return fetchPublicTextWithDeps(url, signal, { ...deps, maxRedirects: 0 })
}

/**
 * Fetch bounded raw text from a validated public HTTP(S) destination.
 *
 * The returned URL is the final validated URL after any allowed redirects.
 * The text is data for the Oracle, not UI HTML: it is never parsed, executed,
 * or injected into a document by this module.
 */
export async function fetchPublicText(url: string, signal: AbortSignal): Promise<PublicTextResult> {
  if (!(signal instanceof AbortSignal)) throw new TypeError('An AbortSignal is required.')
  return fetchPublicTextWithDeps(url, signal, productionDeps)
}