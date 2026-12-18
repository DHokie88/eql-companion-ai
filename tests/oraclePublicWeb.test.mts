/**
 * Synthetic tests for the defensive public web transport.
 *
 * Every network-shaped dependency is injected. These tests exercise the real
 * validation, pinning, redirect, pacing, size, content-type, timeout and
 * cancellation logic without opening a socket or touching the real network.
 */
import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
import test from 'node:test'
import { Readable } from 'node:stream'
import {
  fetchPublicText,
  fetchPublicTextWithDeps,
  matchesPinnedHost,
  RequestGate,
  resolvePinnedAddress,
  validatePublicUrl,
  type AttemptResponse,
  type PinnedRequestPlan,
  type PublicWebDeps
} from '../src/main/oracle/publicWeb/index'

const PUBLIC_IP = '93.184.216.34'
const PUBLIC_V6 = '2001:4860:4860::8888'

function textResponse(text: string, headers: Record<string, string> = {}): AttemptResponse {
  return {
    statusCode: 200,
    headers: { 'content-type': 'text/plain; charset=utf-8', ...headers },
    body: Readable.from([Buffer.from(text, 'utf8')])
  }
}

function fakeClock(): { now(): number; sleep(ms: number, signal: AbortSignal): Promise<void>; waits: number[] } {
  let current = 0
  const waits: number[] = []
  return {
    now: () => current,
    waits,
    sleep: async (ms, signal) => {
      waits.push(ms)
      current += ms
      signal.throwIfAborted()
    }
  }
}

function depsWith(
  responses: (AttemptResponse | ((plan: PinnedRequestPlan) => AttemptResponse))[],
  overrides: Partial<PublicWebDeps> = {}
): { deps: PublicWebDeps; plans: PinnedRequestPlan[]; lookups: string[] } {
  const plans: PinnedRequestPlan[] = []
  const lookups: string[] = []
  let index = 0
  const deps: PublicWebDeps = {
    gate: new RequestGate({ now: () => 0, sleep: async () => undefined }),
    lookup: async hostname => {
      lookups.push(hostname)
      return [{ address: PUBLIC_IP, family: 4 }]
    },
    request: async plan => {
      plans.push(plan)
      const next = responses[index++]
      if (next === undefined) throw new Error(`Unexpected request ${String(index)}`)
      return typeof next === 'function' ? next(plan) : next
    },
    ...overrides
  }
  return { deps, plans, lookups }
}

test('validatePublicUrl keeps the single ? already in URL.search', () => {
  const parsed = validatePublicUrl('https://example.com/api?a=1&b=2')
  assert.equal(parsed.path, '/api?a=1&b=2')
  assert.equal(parsed.port, '443')
})

test('validatePublicUrl rejects protocols, credentials and non-default ports', () => {
  assert.throws(() => validatePublicUrl('file:///etc/passwd'), { code: 'protocol' })
  assert.throws(() => validatePublicUrl('https://user:pass@example.com/'), { code: 'credentials' })
  assert.throws(() => validatePublicUrl('https://example.com:8443/'), { code: 'port' })
  assert.throws(() => validatePublicUrl('not-a-url'), { code: 'invalid-url' })
})

test('blocked sources cover full hosts and subdomains', () => {
  for (const url of [
    'https://eq2.everquest.com/',
    'https://eq2.com/',
    'https://www.discord.com/',
    'https://discordapp.com/',
    'https://discord.gg/',
    'https://ownedcore.com/',
    'https://forums.ownedcore.com/',
    'https://reddit.com/',
    'https://np.reddit.com/',
    'https://mcpmarket.com/'
  ]) {
    assert.throws(() => validatePublicUrl(url), { code: 'host-blocked' }, url)
  }
  assert.doesNotThrow(() => validatePublicUrl('https://www.example.com/'))
})

test('address policy blocks private, loopback, link-local, metadata and special IPv6', () => {
  for (const address of [
    '10.0.0.1',
    '172.16.0.1',
    '192.168.1.1',
    '127.0.0.1',
    '169.254.169.254',
    '100.64.0.1',
    '224.0.0.1',
    '240.0.0.1',
    '::1',
    'fc00::1',
    'fe80::1',
    'ff00::1',
    '2001:db8::1',
    '2002::1',
    '64:ff9b::169.254.169.254',
    '::ffff:127.0.0.1',
    '::ffff:10.0.0.1',
    '::ffff:169.254.169.254'
  ]) {
    const url = address.includes(':') ? `http://[${address}]/` : `http://${address}/`
    assert.throws(() => validatePublicUrl(url), { code: 'address-blocked' }, address)
  }
  assert.doesNotThrow(() => validatePublicUrl(`https://[${PUBLIC_V6}]/`))
})

test('resolvePinnedAddress ignores unsafe DNS answers and pins the first safe one', async () => {
  const controller = new AbortController()
  const pinned = await resolvePinnedAddress(
    'example.com',
    async () => [
      { address: '127.0.0.1', family: 4 },
      { address: '169.254.169.254', family: 4 },
      { address: PUBLIC_IP, family: 4 }
    ],
    controller.signal
  )
  assert.equal(pinned.address, PUBLIC_IP)
})

test('resolvePinnedAddress rejects when every DNS answer is unsafe', async () => {
  await assert.rejects(
    resolvePinnedAddress('example.com', async () => [{ address: '10.0.0.1', family: 4 }], new AbortController().signal),
    { code: 'dns' }
  )
})

test('pinned host matching tolerates IPv6 bracket spelling', () => {
  const plan: PinnedRequestPlan = {
    protocol: 'https:',
    hostname: '[2001:4860:4860::8888]',
    port: '443',
    path: '/',
    address: PUBLIC_V6,
    family: 6
  }
  assert.equal(matchesPinnedHost(plan, '[2001:4860:4860::8888]'), true)
  assert.equal(matchesPinnedHost(plan, '2001:4860:4860::8888'), true)
  assert.equal(matchesPinnedHost(plan, 'example.com'), false)
})

test('fetchPublicText rejects invalid, blocked and pre-aborted requests before DNS', async () => {
  const controller = new AbortController()
  await assert.rejects(fetchPublicText('not-a-url', controller.signal), { code: 'invalid-url' })
  await assert.rejects(fetchPublicText('https://reddit.com/', controller.signal), { code: 'host-blocked' })
  controller.abort()
  await assert.rejects(fetchPublicText('https://example.com/', controller.signal), { name: 'AbortError' })
})

test('fetchPublicTextWithDeps returns bounded raw text and the validated URL', async () => {
  const { deps } = depsWith([textResponse('spell text')])
  const result = await fetchPublicTextWithDeps('https://example.com/spell?a=1', new AbortController().signal, deps)
  assert.deepEqual(result, { text: 'spell text', url: 'https://example.com/spell?a=1' })
})

test('research transport refuses an unsolicited redirect before a second DNS lookup or request', async () => {
  const { fetchSelectedPage } = await import('../src/main/oracle/publicWeb/fetchPublicText')
  const { deps, lookups, plans } = depsWith([
    { statusCode: 302, headers: { location: 'https://other.com/next' }, body: Readable.from([]) }, textResponse('wrong origin')
  ])
  await assert.rejects(fetchSelectedPage('https://eqlwiki.com/start', new AbortController().signal, deps), { code: 'redirect' })
  assert.deepEqual(lookups, ['eqlwiki.com'])
  assert.deepEqual(plans.map(plan => plan.hostname), ['eqlwiki.com'])
})

test('redirects are revalidated, re-pinned and bounded', async () => {
  const redirect: AttemptResponse = {
    statusCode: 302,
    headers: { location: 'https://other.com/next' },
    body: Readable.from([])
  }
  const redirected = depsWith([redirect, textResponse('final')])
  const result = await fetchPublicTextWithDeps(
    'https://example.com/start',
    new AbortController().signal,
    redirected.deps
  )
  assert.equal(result.text, 'final')
  assert.equal(result.url, 'https://other.com/next')
  assert.deepEqual(redirected.lookups, ['example.com', 'other.com'])
  assert.deepEqual(
    redirected.plans.map(plan => `${plan.hostname}:${plan.address}`),
    ['example.com:93.184.216.34', 'other.com:93.184.216.34']
  )
})

test('redirects to blocked hosts and private addresses are refused', async () => {
  const blocked: AttemptResponse = {
    statusCode: 302,
    headers: { location: 'https://discord.com/next' },
    body: Readable.from([])
  }
  const blockedDeps = depsWith([blocked])
  await assert.rejects(
    fetchPublicTextWithDeps('https://example.com/', new AbortController().signal, blockedDeps.deps),
    { code: 'host-blocked' }
  )
  const privateRedirect: AttemptResponse = {
    statusCode: 301,
    headers: { location: 'http://127.0.0.1/private' },
    body: Readable.from([])
  }
  await assert.rejects(
    fetchPublicTextWithDeps('https://example.com/', new AbortController().signal, depsWith([privateRedirect]).deps),
    { code: 'address-blocked' }
  )
})

test('DNS rebinding across a redirect cannot reach a newly private answer', async () => {
  const redirect: AttemptResponse = {
    statusCode: 302,
    headers: { location: 'https://example.com/next' },
    body: Readable.from([])
  }
  let lookupCount = 0
  const { deps } = depsWith([redirect, textResponse('never')], {
    lookup: async () => {
      lookupCount += 1
      return lookupCount === 1
        ? [{ address: PUBLIC_IP, family: 4 }]
        : [{ address: '169.254.169.254', family: 4 }]
    }
  })
  await assert.rejects(
    fetchPublicTextWithDeps('https://example.com/', new AbortController().signal, deps),
    { code: 'dns' }
  )
  assert.equal(lookupCount, 2)
})

test('oversized and non-text responses are refused', async () => {
  const small = depsWith([textResponse('12345')], { maxBodyBytes: 4 })
  await assert.rejects(
    fetchPublicTextWithDeps('https://example.com/', new AbortController().signal, small.deps),
    { code: 'size' }
  )
  const image: AttemptResponse = {
    statusCode: 200,
    headers: { 'content-type': 'image/png' },
    body: Readable.from([Buffer.from('not-an-image')])
  }
  await assert.rejects(
    fetchPublicTextWithDeps('https://example.com/', new AbortController().signal, depsWith([image]).deps),
    { code: 'response' }
  )
})

test('attempt timeout rejects and does not hang', async () => {
  const { deps } = depsWith([], {
    attemptTimeoutMs: 5,
    request: (_plan, signal) =>
      new Promise<AttemptResponse>((_resolve, reject) => {
        signal.addEventListener(
          'abort',
          () => reject(signal.reason instanceof Error ? signal.reason : new Error('aborted')),
          { once: true }
        )
      })
  })
  await assert.rejects(
    fetchPublicTextWithDeps('https://example.com/', new AbortController().signal, deps),
    { code: 'timeout' }
  )
})

test('cancellation mid-request rejects with AbortError', async () => {
  const controller = new AbortController()
  const { deps } = depsWith([], {
    request: (_plan, signal) =>
      new Promise<AttemptResponse>((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      })
  })
  const pending = fetchPublicTextWithDeps('https://example.com/', controller.signal, deps)
  setTimeout(() => controller.abort(), 1)
  await assert.rejects(pending, { name: 'AbortError' })
})

test('429 Retry-After spaces the next attempt', async () => {
  const clock = fakeClock()
  const limited: AttemptResponse = {
    statusCode: 429,
    headers: { 'retry-after': '2' },
    body: Readable.from([])
  }
  const { deps } = depsWith([limited, textResponse('after wait')], {
    gate: new RequestGate({ now: clock.now, sleep: clock.sleep })
  })
  const result = await fetchPublicTextWithDeps('https://example.com/', new AbortController().signal, deps)
  assert.equal(result.text, 'after wait')
  assert.deepEqual(clock.waits, [2_000])
})

test('same-host attempts are paced at 1.05s', async () => {
  const clock = fakeClock()
  const gate = new RequestGate({ now: clock.now, sleep: clock.sleep })
  const signal = new AbortController().signal
  await gate.run('example.com', signal, async () => 'first')
  await gate.run('example.com', signal, async () => 'second')
  assert.deepEqual(clock.waits, [1_050])
})

test('global concurrency is bounded across hosts', async () => {
  const gate = new RequestGate({ maxConcurrent: 1, sleep: async () => undefined })
  const signal = new AbortController().signal
  let releaseFirst: () => void = () => undefined
  const held = new Promise<void>(resolve => {
    releaseFirst = resolve
  })
  let active = 0
  let secondStarted = false
  const first = gate.run('a.test', signal, async () => {
    active += 1
    await held
    active -= 1
  })
  await new Promise(resolve => setTimeout(resolve, 0))
  const second = gate.run('b.test', signal, async () => {
    secondStarted = true
  })
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(secondStarted, false)
  releaseFirst()
  await Promise.all([first, second])
  assert.equal(secondStarted, true)
  assert.equal(active, 0)
})

test('a woken concurrency waiter removes its abort listener', async () => {
  const gate = new RequestGate({ maxConcurrent: 1, sleep: async () => undefined })
  const controller = new AbortController()
  let releaseFirst: () => void = () => undefined
  const held = new Promise<void>(resolve => {
    releaseFirst = resolve
  })
  const first = gate.run('a.test', controller.signal, async () => {
    await held
  })
  await new Promise(resolve => setTimeout(resolve, 0))
  const second = gate.run('b.test', controller.signal, async () => undefined)
  await new Promise(resolve => setTimeout(resolve, 0))
  releaseFirst()
  await Promise.all([first, second])
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0)
})