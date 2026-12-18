import type { OracleSource } from '../../shared/oracle'
import { dataOptions, type DataOptions } from '../../shared/oracleData'
import { webEvidence as openResearch, type ResearchDeps } from './openResearch'
import { fetchSelectedPage } from './publicWeb/fetchPublicText'
import { researchEvidence, type ResearchEvidence } from './research'
import { searchAw } from './researchAw'
import type { OracleWorkspace } from './workspace'

export interface ResearchHost extends Pick<ResearchDeps, 'get' | 'plan' | 'discover'> {
  names(): Promise<string[]>
}

// Adapter kinds describe content, not access permissions. All network evidence belongs
// to the web lane, including forum posts and developer announcements.
export function webRow(row: ResearchEvidence): OracleSource {
  const retrieved = new Date().toISOString()
  return { ...row, kind: 'web', date: row.date ?? retrieved,
    attribution: `${row.attribution}. Retrieved ${retrieved}.` }
}

// Race non-cancellable worker, DNS and queue waits too. The broker cuts off the whole
// lane at 30s; leave time to return cached rows after the network budget expires.
export async function bounded<T>(parent: AbortSignal, ms: number, read: (signal: AbortSignal) => Promise<T>): Promise<T> {
  parent.throwIfAborted()
  const timer = new AbortController()
  const signal = AbortSignal.any([parent, timer.signal])
  const timeout = setTimeout(() => timer.abort(), ms)
  let stop: () => void = () => undefined
  const cancelled = new Promise<never>((_, reject) => {
    stop = () => reject(new Error('Research timed out.'))
    signal.addEventListener('abort', stop, { once: true })
  })
  try { return await Promise.race([read(signal), cancelled]) }
  catch (err) { signal.throwIfAborted(); throw err }
  finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', stop)
  }
}

export function readers(host: ResearchHost, signal: AbortSignal, ms: number): Pick<ResearchDeps, 'get' | 'specialist' | 'discover'> {
  const network = AbortSignal.any([signal, AbortSignal.timeout(Math.floor(ms * 0.9))])
  const get = (url: string, abort: AbortSignal) => bounded(AbortSignal.any([network, abort]), 4500, async s => {
    const page = await host.get(url, s)
    // The selected page stays selected; an approved URL cannot become another origin
    // and lend its trust to the result.
    if (page.url !== url) throw new Error('Public source changed origin.')
    return page
  })
  return {
    get,
    discover: query => bounded(network, 5500, s => host.discover(query, s)),
    async specialist(plan, abort) {
      let unavailable = false
      const stop = AbortSignal.any([abort, network, AbortSignal.timeout(Math.floor(ms * 0.55))])
      const rows = await researchEvidence(plan, {
        get: async (url, request) => {
          try { return await get(url, request) }
          catch (err) { unavailable = true; throw err }
        }
      }, stop)
      if ((unavailable || stop.aborted) && !rows.length) throw new Error('Preferred sites unavailable.')
      return rows.map(webRow)
    }
  }
}

export function createWebEvidence(host: ResearchHost, ms = 27_000) {
  return async (question: string, signal: AbortSignal, options: DataOptions, workspace: OracleWorkspace): Promise<OracleSource[]> => {
    signal.throwIfAborted()
    if (options.mode === 'off') return []
    const settings = dataOptions(options)
    try {
      return await bounded(signal, ms, async abort => {
        const names = await host.names()
        abort.throwIfAborted()
        return openResearch({ question, signal: abort, scope: 'web' }, {
          options: settings, names, plan: host.plan, ...readers(host, abort, ms),
          cached: key => workspace.getCache(key),
          store: (key, rows) => workspace.putCache(key, rows.map(row => ({ ...row, kind: 'web' })))
        })
      })
    } catch {
      signal.throwIfAborted()
      throw new Error('Web research unavailable.')
    }
  }
}

const research = createWebEvidence({
  async names() {
    const [{ getActiveCharacter }, { listCharacters }] = await Promise.all([import('../session'), import('../log/config')])
    const active = getActiveCharacter()
    const known = listCharacters()
    if (active) known.push(active)
    return [...new Set(known.flatMap(c => [c.name, c.server]))]
  },
  plan: async (question, names) => (await import('./client')).planResearch(question, names),
  get: fetchSelectedPage,
  discover: async (query, signal) => searchAw((await import('./connection')).connection(), query, signal)
})

export async function webEvidence(question: string, signal: AbortSignal, options: DataOptions, workspace: OracleWorkspace): Promise<OracleSource[]> {
  return research(question, signal, options, workspace)
}
