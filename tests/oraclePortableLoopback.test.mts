/**
 * Ask data I: the opt-in loopback model transport, proven against REAL ephemeral loopback
 * servers on 127.0.0.1 (port 0, closed after every test) - no mocks, no network, no fixtures.
 * Synthetic payloads only; nothing here reads a user file or a real model.
 *
 * The claims under test, all of them structural:
 *  1. the URL is built from a VALIDATED port number and two fixed paths - probe=true is
 *     GET /v1/models, everything else is POST /v1/chat/completions with payload.body;
 *  2. no ambient auth, no cookies, no proxy: the server sees exactly the headers we send;
 *  3. redirects are refused, never followed (the server counts its own requests);
 *  4. responses are bounded, and errors are privacy-preserving: a server's error body,
 *     socket diagnostics and rejected input values never appear in a client-side message;
 *  5. cancellation works mid-flight and before the request is even sent.
 */
import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { once } from 'node:events'
import { test } from 'node:test'
import { harness } from './oraclePortableHarness.mts'
import type { AddressInfo, Socket } from 'node:net'
import {
  MAX_RESPONSE_BYTES, requestLoopbackModel, validateLoopbackPort
} from '../src/main/oracle/portable/loopbackModel.ts'

interface SeenRequest { method: string; url: string; headers: IncomingMessage['headers']; body: string }
type Responder = (req: IncomingMessage, res: ServerResponse) => void

/** A real server on an ephemeral loopback port that records every request it receives. */
async function startServer(responder: Responder): Promise<{
  port: number
  seen: SeenRequest[]
  close: () => Promise<void>
}> {
  const seen: SeenRequest[] = []
  const sockets = new Set<Socket>()
  const server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      seen.push({ method: req.method ?? '', url: req.url ?? '', headers: req.headers, body: Buffer.concat(chunks).toString('utf8') })
      responder(req, res)
    })
  })
  server.on('connection', (socket: Socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })
  server.on('clientError', (_err, socket: Socket) => socket.destroy())
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address() as AddressInfo
  return {
    port,
    seen,
    close: () => {
      for (const socket of sockets) socket.destroy()
      return new Promise<void>((resolve) => server.close(() => resolve()))
    }
  }
}

function jsonResponder(payload: unknown): Responder {
  return (_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify(payload))
  }
}

/** Condition wait, not a clock: poll until `ok`, with a hard deadline so a hang is a failure. */
async function waitFor<T>(read: () => T, ok: (value: T) => boolean, what: string): Promise<T> {
  const deadline = Date.now() + 5_000
  for (;;) {
    const value = read()
    if (ok(value)) return value
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

// ---- 1. the port is validated, and validation never echoes input --------------------------------

test('validateLoopbackPort accepts only integers in 1..65535', () => {
  assert.equal(validateLoopbackPort(1), 1)
  assert.equal(validateLoopbackPort(8002), 8002)
  assert.equal(validateLoopbackPort(65_535), 65_535)
  for (const bad of [0, -1, 1.5, 65_536, NaN, Infinity, '8002', null, undefined, {}, []]) {
    assert.throws(() => validateLoopbackPort(bad), /port is not a valid number/i, `accepted ${String(bad)}`)
  }
})

test('an invalid port rejects without echoing the rejected value', async () => {
  const error = await requestLoopbackModel(99_999, { probe: true }).catch((e: unknown) => e)
  assert.ok(error instanceof Error)
  assert.match(error.message, /port is not a valid number/i)
  assert.doesNotMatch(error.message, /99999/)
})

// ---- 2. probe = GET /v1/models; a body = POST /v1/chat/completions ------------------------------

test('probe=true asks GET /v1/models with no body and returns the parsed JSON', async (t) => {
  const server = await startServer(jsonResponder({ data: [{ id: 'synthetic-model' }] }))
  t.after(server.close)
  const result = await requestLoopbackModel(server.port, { probe: true })
  assert.deepEqual(result, { data: [{ id: 'synthetic-model' }] })
  assert.equal(server.seen.length, 1)
  assert.equal(server.seen[0].method, 'GET')
  assert.equal(server.seen[0].url, '/v1/models')
  assert.equal(server.seen[0].body, '')
})

test('probe=true wins over a body that is also present', async (t) => {
  const server = await startServer(jsonResponder({ data: [] }))
  t.after(server.close)
  await requestLoopbackModel(server.port, { probe: true, body: { messages: [] } })
  assert.equal(server.seen[0].method, 'GET')
  assert.equal(server.seen[0].url, '/v1/models')
})

test('a body is POSTed as JSON to /v1/chat/completions and the answer is parsed', async (t) => {
  const echo = await startServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ echo: 'ok' }))
  })
  t.after(echo.close)
  const question = { messages: [{ role: 'user', content: 'synthetic question' }], model: 'synthetic-model' }
  const result = await requestLoopbackModel(echo.port, { body: question })
  assert.deepEqual(result, { echo: 'ok' })
  assert.equal(echo.seen[0].method, 'POST')
  assert.equal(echo.seen[0].url, '/v1/chat/completions')
  assert.equal(echo.seen[0].headers['content-type'], 'application/json')
  assert.deepEqual(JSON.parse(echo.seen[0].body), question)
})

// ---- 3. no ambient auth, no cookies, loopback-only ----------------------------------------------

test('the request carries no auth, no cookies, and names only the loopback host', async (t) => {
  const server = await startServer(jsonResponder({ data: [] }))
  t.after(server.close)
  await requestLoopbackModel(server.port, { probe: true })
  const headers = server.seen[0].headers
  assert.equal(headers.authorization, undefined)
  assert.equal(headers.cookie, undefined)
  assert.equal(headers.host, `127.0.0.1:${server.port}`)
})

// ---- 4. malformed payloads are rejected before anything is sent ---------------------------------

test('malformed payloads reject without touching the server', async (t) => {
  const server = await startServer(jsonResponder({}))
  t.after(server.close)
  await assert.rejects(requestLoopbackModel(server.port, null), /malformed/i)
  await assert.rejects(requestLoopbackModel(server.port, 'text'), /malformed/i)
  await assert.rejects(requestLoopbackModel(server.port, [1, 2]), /malformed/i)
  await assert.rejects(requestLoopbackModel(server.port, {}), /no question/i)
  await assert.rejects(requestLoopbackModel(server.port, { body: null }), /no question/i)
  assert.equal(server.seen.length, 0, 'a rejected payload must not produce a request')
})

test('an unserializable body rejects with a fixed message', async (t) => {
  const server = await startServer(jsonResponder({}))
  t.after(server.close)
  const cyclic: Record<string, unknown> = {}
  cyclic.self = cyclic
  const error = await requestLoopbackModel(server.port, { body: cyclic }).catch((e: unknown) => e)
  assert.ok(error instanceof Error)
  assert.match(error.message, /could not be prepared/i)
  assert.equal(server.seen.length, 0)
})

// ---- 5. redirects are refused, never followed ----------------------------------------------------

test('a 3xx response is refused and the server sees exactly one request', async (t) => {
  const server = await startServer((_req, res) => {
    res.writeHead(302, { location: '/v1/models' })
    res.end('go elsewhere')
  })
  t.after(server.close)
  await assert.rejects(requestLoopbackModel(server.port, { probe: true }), /redirects are not followed/i)
  // Grace period for a hypothetical follow-through request to land, then count.
  await new Promise((resolve) => setTimeout(resolve, 50))
  assert.equal(server.seen.length, 1)
})

// ---- 6. server failures are privacy-preserving --------------------------------------------------

test('a 500 rejects with a fixed message that never carries the server error body', async (t) => {
  const server = await startServer((_req, res) => {
    res.writeHead(500, { 'content-type': 'text/plain' })
    res.end('server-internal-detail that must not leak')
  })
  t.after(server.close)
  const error = await requestLoopbackModel(server.port, { probe: true }).catch((e: unknown) => e)
  assert.ok(error instanceof Error)
  assert.match(error.message, /returned an error/i)
  assert.doesNotMatch(error.message, /server-internal-detail/)
})

test('404 and 401 each reject with their own fixed message', async (t) => {
  const notFound = await startServer((_req, res) => { res.writeHead(404); res.end() })
  const refused = await startServer((_req, res) => { res.writeHead(401); res.end() })
  t.after(notFound.close)
  t.after(refused.close)
  await assert.rejects(requestLoopbackModel(notFound.port, { probe: true }), /no local model service/i)
  await assert.rejects(requestLoopbackModel(refused.port, { probe: true }), /refused the request/i)
})

// ---- 7. responses are bounded -------------------------------------------------------------------

test('a response over the cap rejects with "too large" and stops the stream', async (t) => {
  const server = await startServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.on('error', () => { /* the client destroys the socket at the cap; that is the test */ })
    for (let i = 0; i < 5; i += 1) res.write('x'.repeat(600_000))
    res.end()
  })
  t.after(server.close)
  const error = await requestLoopbackModel(server.port, { probe: true }).catch((e: unknown) => e)
  assert.ok(error instanceof Error)
  assert.match(error.message, /too large/i)
  assert.ok(MAX_RESPONSE_BYTES > 1_000_000, 'the cap stays far above any legitimate answer')
})

test('a 200 that is not JSON rejects as unreadable', async (t) => {
  const server = await startServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/plain' })
    res.end('not json at all')
  })
  t.after(server.close)
  await assert.rejects(requestLoopbackModel(server.port, { probe: true }), /unreadable response/i)
})

// ---- 8. cancellation -----------------------------------------------------------------------------

test('aborting mid-request rejects with "cancelled" and frees the connection', async (t) => {
  const server = await startServer((_req, _res) => { /* hold the response open; never answer */ })
  t.after(server.close)
  const controller = new AbortController()
  const pending = requestLoopbackModel(server.port, { body: { messages: [] } }, controller.signal)
  await waitFor(() => server.seen.length, (n) => n >= 1, 'the request to reach the server')
  controller.abort()
  await assert.rejects(pending, /cancelled/i)
})

test('an already-aborted signal rejects before any request is sent', async (t) => {
  const server = await startServer(jsonResponder({ data: [] }))
  t.after(server.close)
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(requestLoopbackModel(server.port, { probe: true }, controller.signal), /cancelled/i)
  assert.equal(server.seen.length, 0)
})

// ---- 9. an unreachable port is a result, not a crash ---------------------------------------------

test('a closed loopback port rejects with the unreachable message', async () => {
  const server = createServer(() => { /* nothing */ })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address() as AddressInfo
  await new Promise<void>((resolve) => server.close(() => resolve()))
  await assert.rejects(requestLoopbackModel(port, { probe: true }), /could not reach the local model/i)
})

test('a saved on-device selection survives restart and handles Test, chat and titles without SSH', async t => {
  const server = await startServer((req, res) => {
    const response = req.method === 'GET' ? { data: [{ id: 'fixture' }] } : { choices: [{ message: { content: 'Test answer' } }] }
    res.end(JSON.stringify(response))
  })
  t.after(server.close)
  const { launch, calls } = harness()
  const first = launch()
  assert.equal(first.connection(), null)
  const form = { label: 'Local', host: '127.0.0.1', address: '', model: 'fixture', loopbackPort: server.port }
  const { activeId } = first.saveModel(form)
  const app = launch()
  const selected = app.connection()
  assert.ok(selected)
  assert.deepEqual(selected, { host: '127.0.0.1', address: '', model: 'fixture', loopbackPort: server.port })
  const probe = await app.testModel(activeId)
  assert.equal(probe.available, true, probe.message)
  const body = { model: 'fixture', messages: [{ role: 'user', content: 'test' }] }
  assert.equal(app.completionText(await app.requestLocalModel(selected, { body })), 'Test answer')
  assert.equal(await app.generateTitle([{ role: 'user', id: '1', text: 'test', citations: [], createdAt: 1 }], selected), 'Test answer')
  assert.deepEqual(server.seen.map(r => r.url), ['/v1/models', '/v1/chat/completions', '/v1/chat/completions'])
  assert.deepEqual(JSON.parse(server.seen[1].body), body)
  assert.deepEqual(calls, [])
})