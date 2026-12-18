import type { CombatSnapshot, EvidenceBatch, EvidenceOptions, CharacterRef, SegmentSummary } from './types'
import { unavailable, record, number } from './combatEvidence'

interface Sources {
  serveCombat(opts?: { maxSegments?: number; selectedId?: string }): Promise<CombatSnapshot>
  getActiveCharacter(): CharacterRef | null
}
interface Winner { summary: SegmentSummary; damage: number; dps: number; duration: number; skipped: boolean }
interface Scan { best: Winner | null; checked: number; complete: boolean }
const HISTORY_LIMIT = 10_000
const DETAIL_LIMIT = 60

function characterKey(c: CharacterRef | null): string {
  return JSON.stringify([c?.name, c?.server, c?.logPath])
}
function guard(sources: Sources, options: EvidenceOptions, identity: string): void {
  options.signal?.throwIfAborted()
  if (characterKey(sources.getActiveCharacter()) !== identity) throw new Error('Active character changed')
}
function examine(snap: CombatSnapshot, fight: SegmentSummary, scan: Scan): void {
  const view = snap.selected
  if (view?.id !== fight.id || view.kind !== 'fight' || view.active) {
    scan.complete = false
    return
  }
  const player = view.entities.find(row => row.kind === 'you')
  if (!player || !Number.isFinite(player.dps) || !Number.isFinite(player.total)) return
  if (player.dps > (scan.best?.dps ?? -Infinity)) {
    scan.best = { summary: fight, damage: player.total, dps: player.dps, duration: view.durationSec, skipped: !!view.skippedLines }
  }
}
async function scanFights(sources: Sources, options: EvidenceOptions, identity: string, snapshot: CombatSnapshot): Promise<Scan> {
  const fights = snapshot.segments.filter(s => s.kind === 'fight' && !s.active)
  // Encounter outgoing DPS is an upper bound on the player's DPS, not the player's result.
  fights.sort((a, b) => b.dps - a.dps)
  const scan: Scan = { best: null, checked: 0, complete: fights.length < HISTORY_LIMIT && !snapshot.combatSkipped && !snapshot.combatSkippedMessages
    && fights.every(f => Number.isFinite(f.dps) && f.dps >= 0) }
  for (const fight of fights) {
    if (scan.best && Number.isFinite(fight.dps) && fight.dps < scan.best.dps) break
    if (scan.checked >= DETAIL_LIMIT) { scan.complete = false; break }
    scan.checked++
    const snap = await sources.serveCombat({ maxSegments: 0, selectedId: fight.id })
    guard(sources, options, identity)
    const problem = unavailable(snap)
    if (problem) throw new Error(problem)
    examine(snap, fight, scan)
  }
  return scan
}
function report(scan: Scan): EvidenceBatch {
  const best = scan.best
  if (!best) return { records: [], gaps: [scan.complete ? 'No completed fight with personal damage was found in the available combat history.' : 'Could not establish the highest personal DPS from the available combat history.'] }
  const scope = scan.complete ? 'Highest personal fight DPS in the available combat history' : `Highest personal fight DPS among ${scan.checked} fights examined; the history scan was incomplete`
  const text = `${scope}: ${number(Math.round(best.dps))} DPS, ${number(best.damage)} personal damage over ${number(best.duration)} seconds in ${best.summary.name}${best.summary.zone ? `, ${best.summary.zone}` : ''}. Wall-clock fight DPS excludes pet and other players. The fight may include multiple mobs; this is not per-mob damage.${best.skipped ? ' This fight has skipped log lines, so the values may be incomplete.' : ''}`
  return { records: [record('Personal fight DPS', text, `combat:personal-best:${encodeURIComponent(best.summary.id)}`, best.summary.startTs)], gaps: scan.complete ? [] : ['Not all retained fights were checked, so this is not a proven all-history maximum.'] }
}

/** Rank only the player's own damage using the combat engine's existing fight views. */
export async function produceCombatBestEvidence(sources: Sources, options: EvidenceOptions = {}): Promise<EvidenceBatch> {
  const initial = sources.getActiveCharacter()
  if (!initial?.name?.trim() || !initial.server?.trim()) return { records: [], gaps: ['No active character'] }
  const identity = characterKey(initial)
  guard(sources, options, identity)
  const snapshot = await sources.serveCombat({ maxSegments: HISTORY_LIMIT })
  guard(sources, options, identity)
  const error = unavailable(snapshot)
  if (error) return { records: [], gaps: [error] }
  try {
    return report(await scanFights(sources, options, identity, snapshot))
  } catch (e) {
    options.signal?.throwIfAborted()
    if (characterKey(sources.getActiveCharacter()) !== identity) throw e
    return { records: [], gaps: ['Combat evidence became unavailable while reading fight details.'] }
  }
}
