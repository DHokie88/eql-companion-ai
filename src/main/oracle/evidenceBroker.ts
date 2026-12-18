import type { OracleCitation, OracleScope, OracleSource } from '../../shared/oracle'
import type { OracleChatMessage } from '../../shared/oracleChat'

export interface EvidenceRequest { question: string; scope: OracleScope; signal: AbortSignal }
type Lane = 'character' | 'history' | 'client' | 'web' | 'notes' | 'saved'
export type Readers = Partial<Record<Lane, (request: EvidenceRequest) => Promise<OracleSource[]>>>
const lanes: Lane[] = ['character', 'client', 'history', 'notes', 'web', 'saved']
const laneFor = (scope: OracleScope): Lane => lanes.find(k => k === scope) ?? 'saved'

/** Don't resurrect an earlier subject by skipping across a context boundary. */
export function historyFor(messages: OracleChatMessage[], binding: string): OracleChatMessage[] {
  let start = messages.length
  while (start > 0 && messages[start - 1].binding === binding) start--
  return messages.slice(start)
}

/** One slot per source before anyone gets a second. IDs are assigned after dedupe. */
export function mergeEvidence(groups: OracleSource[][]): OracleCitation[] {
  const queued = groups.map(group => group.slice(0, 40).filter(row => row.text.trim()))
  const seen = new Set<string>()
  const results: OracleCitation[] = []
  for (let i = 0; i < 40; i++) {
    for (const group of queued) {
      const row = group[i]
      if (!row || seen.has(row.id)) continue
      seen.add(row.id)
      results.push({ ...row, title: row.title.slice(0, 240), attribution: row.attribution.slice(0, 500),
        text: row.text.slice(0, 2400), number: results.length + 1 })
      if (results.length === 12) return results
    }
  }
  return results
}

async function readLane(lane: Lane, readers: Readers, request: EvidenceRequest): Promise<OracleSource[]> {
  const reader = readers[lane]
  if (!reader) return []
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(30_000)])
  signal.throwIfAborted()
  let stop: () => void = () => undefined
  const cancelled = new Promise<never>((_, reject) => {
    stop = () => reject(new Error('Read cancelled'))
    signal.addEventListener('abort', stop, { once: true })
  })
  try {
    const rows = await Promise.race([reader({ ...request, signal }), cancelled])
    return rows.filter(row => laneFor(row.kind) === lane && (request.scope === 'all' || request.scope === row.kind))
  } finally { signal.removeEventListener('abort', stop) }
}

export async function gatherEvidence(request: EvidenceRequest, readers: Readers): Promise<{ citations: OracleCitation[]; notice?: string }> {
  const selected = request.scope === 'all' ? lanes : [laneFor(request.scope)]
  const results = await Promise.allSettled(selected.map(lane => readLane(lane, readers, request)))
  request.signal.throwIfAborted()
  const failed = selected.filter((_, i) => results[i].status === 'rejected')
  const citations = mergeEvidence(results.map(r => r.status === 'fulfilled' ? r.value : []))
  const notice = failed.length ? `Unavailable sources: ${failed.join(', ')}.` : undefined
  return { citations, notice }
}
