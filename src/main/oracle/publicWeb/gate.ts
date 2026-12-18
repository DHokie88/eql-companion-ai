/**
 * Bounded per-host pacing for public web attempts.
 *
 * Every attempt to one host is serialized and starts at least `minIntervalMs`
 * after the previous attempt. A global concurrency ceiling bounds work across
 * different hosts. `hold` lets a 429/Retry-After answer reserve a later slot.
 */
export interface GateClock {
  now(): number
  sleep(ms: number, signal: AbortSignal): Promise<void>
}

export interface RequestGateOptions extends Partial<GateClock> {
  minIntervalMs?: number
  maxConcurrent?: number
}

interface SlotWaiter {
  wake(): void
  cancel(): void
}

function abortError(signal: AbortSignal): Error {
  return signal.reason instanceof Error ? signal.reason : new Error('The request was cancelled.')
}

const defaultNow = (): number => Date.now()
const defaultSleep: GateClock['sleep'] = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError(signal))
      return
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = (): void => {
      clearTimeout(timer)
      reject(abortError(signal))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })

export class RequestGate {
  private readonly now: () => number
  private readonly sleep: GateClock['sleep']
  private readonly minIntervalMs: number
  private readonly maxConcurrent: number
  private readonly chains = new Map<string, Promise<void>>()
  private readonly nextAllowed = new Map<string, number>()
  private readonly waiting: SlotWaiter[] = []
  private active = 0

  constructor(options: RequestGateOptions = {}) {
    this.now = options.now ?? defaultNow
    this.sleep = options.sleep ?? defaultSleep
    this.minIntervalMs = options.minIntervalMs ?? 1_050
    this.maxConcurrent = options.maxConcurrent ?? 4
  }

  /** Run one task under the host's pace and the global concurrency ceiling. */
  async run<T>(host: string, signal: AbortSignal, task: () => Promise<T>): Promise<T> {
    const previous = this.chains.get(host) ?? Promise.resolve()
    const result = previous
      .catch(() => undefined)
      .then(async () => {
        await this.acquire(host, signal)
        try {
          return await task()
        } finally {
          this.release(host)
        }
      })
    this.chains.set(
      host,
      result.then(
        () => undefined,
        () => undefined
      )
    )
    return result
  }

  /** Reserve the next attempt for a host at least `ms` from now. */
  hold(host: string, ms: number): void {
    if (!Number.isFinite(ms) || ms <= 0) return
    const until = this.now() + ms
    this.nextAllowed.set(host, Math.max(until, this.nextAllowed.get(host) ?? 0))
  }

  private async acquire(host: string, signal: AbortSignal): Promise<void> {
    signal.throwIfAborted()
    const waitMs = (this.nextAllowed.get(host) ?? 0) - this.now()
    if (waitMs > 0) await this.sleep(waitMs, signal)
    await this.takeSlot(signal)
    this.nextAllowed.set(host, this.now() + this.minIntervalMs)
  }

  private release(_host: string): void {
    this.active -= 1
    this.waiting.shift()?.wake()
  }

  private async takeSlot(signal: AbortSignal): Promise<void> {
    if (this.active < this.maxConcurrent) {
      this.active += 1
      return
    }
    await new Promise<void>((resolve, reject) => {
      let settled = false
      function onAbort(): void {
        waiter.cancel()
      }
      const removeAbortListener = (): void => {
        signal.removeEventListener('abort', onAbort)
      }
      const remove = (): void => {
        const index = this.waiting.indexOf(waiter)
        if (index >= 0) this.waiting.splice(index, 1)
      }
      const waiter: SlotWaiter = {
        wake: () => {
          if (settled) return
          settled = true
          removeAbortListener()
          remove()
          this.active += 1
          resolve()
        },
        cancel: () => {
          if (settled) return
          settled = true
          removeAbortListener()
          remove()
          reject(abortError(signal))
        }
      }
      signal.addEventListener('abort', onAbort, { once: true })
      this.waiting.push(waiter)
      if (signal.aborted) waiter.cancel()
    })
  }
}