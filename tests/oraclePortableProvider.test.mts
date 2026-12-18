import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once, once as eventOnce } from 'node:events'
import { test } from 'node:test'
import { createServer } from 'node:http'
import { providerArgs, requestLocalModel } from '../src/main/oracle/provider.ts'

const ssh = { host: 'box', address: '', model: 'synthetic' }

// Real SSH and the production Python program, with a reserved TEST-NET address and no route to it.
// The local listener is a tripwire against fallback. No keys or private data are read; BatchMode
// and the one-second connection timeout keep this bounded even if an alias unexpectedly exists.
test('running SSH fails closed before any local model request', async t => {
  let requests = 0
  const server = createServer((_req, res) => { requests += 1; res.end('{}') })
  server.listen(0, '127.0.0.1')
  await eventOnce(server, 'listening')
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())))
  const { port } = server.address()
  if (typeof port !== 'number') throw new Error('Expected an ephemeral loopback port')
  const connection = { ...ssh, address: '192.0.2.1' }
  const child = spawn('ssh', providerArgs(connection), { windowsHide: true, stdio: 'pipe' })
  child.stdout.resume()
  child.stderr.resume()
  child.stdin.end(JSON.stringify({ probe: true, body: {} }))
  const [code, signal] = await once(child, 'close')
  assert.ok(code !== 0 || signal !== null, 'the real SSH process must fail')
  await assert.rejects(requestLocalModel(connection, { body: { messages: [] } }), /SSH|connection|model/i)
  assert.equal(requests, 0)
})

test('a real loopback service receives the completion request', async t => {
  const server = createServer((_req, res) => { res.end(JSON.stringify({ choices: [{ message: { content: 'synthetic' } }] })) })
  server.listen(0, '127.0.0.1')
  await eventOnce(server, 'listening')
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())))
  const { port } = server.address()
  if (typeof port !== 'number') throw new Error('Expected an ephemeral loopback port')
  const result = await requestLocalModel({ ...ssh, host: '127.0.0.1', loopbackPort: port },
    { body: { model: 'synthetic', messages: [{ role: 'user', content: 'test' }] } }, AbortSignal.timeout(5000))
  assert.deepEqual(result, { choices: [{ message: { content: 'synthetic' } }] })
})