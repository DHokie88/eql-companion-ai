import type { OracleSource } from '../../shared/oracle'
import { mergeEvidence, type EvidenceRequest, type Readers } from './evidenceBroker'

type Lane = 'personal' | 'gear' | 'files' | 'spells' | 'mcp' | 'archive' | 'notes' | 'web' | 'saved'
type Read = (req: EvidenceRequest) => Promise<OracleSource[]>

// A failure in a specialist must not discard other observations from the same scope.
async function combine(kind: 'client' | 'character' | 'history', reads: Promise<OracleSource[]>[]) {
  const results = await Promise.allSettled(reads)
  const groups = results.map(result => result.status === 'fulfilled' ? result.value : [])
  if (results.some(result => result.status === 'rejected')) {
    groups.push([{ kind, title: 'Partial coverage', attribution: 'Oracle', date: null, url: null,
      id: `partial:${kind}`, text: `Some ${kind} sources could not be read. Missing results are unknown.` }])
  }
  return mergeEvidence(groups.map(rows => rows.map(row => ({ ...row, kind }))))
}

/** Per turn only. The configured folder is walked once, not once per scope. */
export function oracleReaders(sources: Record<Lane, Read>): Readers {
  const walks = new Map<string, Promise<OracleSource[]>>()
  const files = async (req: EvidenceRequest, kind: OracleSource['kind']) => {
    const walk = walks.get(req.question) ?? sources.files(req)
    walks.set(req.question, walk)
    return (await walk).filter(row => row.kind === kind)
  }
  return {
    character: req => combine('character', [sources.personal(req), sources.gear(req), files(req, 'character')]),
    client: req => combine('client', [sources.spells(req), sources.mcp(req), files(req, 'client')]),
    history: req => combine('history', [sources.archive(req), files(req, 'history')]),
    notes: sources.notes, web: sources.web, saved: sources.saved
  }
}
