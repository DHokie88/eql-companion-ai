import type {
  EvidenceRecord, EvidenceOptions, EvidenceBatch, CombatSnapshot, SegmentView,
  CharacterRef,
} from './types'
import type { SkillView, SourceView } from '../../../shared/combat'
import type { ProcLaneView } from '../../../shared/procAnalytics'
import { identity, number, record } from './combatEvidence'

export interface ResistProcsSources {
  serveCombat: () => Promise<CombatSnapshot>
  getActiveCharacter: () => CharacterRef | null
}

const ownKinds = new Set(['you', 'pet'])

function outgoingResistance(selected: SegmentView): EvidenceRecord[] {
  // Source-level rate is the engine's authoritative resistPct (resists over
  // spell+DoT hits + resists); never re-derive it from all hits.
  return selected.entities.filter(e => ownKinds.has(e.kind)).flatMap(e => [
    record(`${e.name} Resist Rate`, sourceResistText(e), `resist:${e.kind}:${identity(e.id)}`),
    ...e.skills.map(skillRecord),
  ])
}

function sourceResistText(e: SourceView): string {
  if (!e.resists) return 'No detrimental spell resists recorded'
  const rate = Number.isFinite(e.resistPct) ? ` (${Math.round(e.resistPct)}%)` : ''
  return `${e.resists} resisted of detrimental spell/DoT attempts${rate}`
}

function skillRecord(skill: SkillView): EvidenceRecord {
  const resists = skill.resists ?? 0
  if (!resists && !skill.lands && !skill.hits) return record(skill.name, 'No landing or resist evidence for this skill', `resist:skill:${identity(skill.name)}`)
  const landed = skill.hits + (skill.lands ?? 0)
  // Skill lanes carry no engine rate; reproduce the renderer's landEvidence formula
  // (resists / (hits + lands + resists)) and decline when no landing was recorded.
  return record(skill.name, `${resists} resisted; ${landed ? `${landed} landed (${resistanceText(resists, landed, false)})` : 'no landing recorded, rate unknown'}`,
    `resist:skill:${identity(skill.name)}`)
}

function resistanceText(resists: number, landed: number, sourceEvidence = true): string {
  const attempts = resists + landed
  const rate = attempts ? `${Math.round(resists / attempts * 100)}%` : 'unknown'
  return sourceEvidence
    ? `${resists} of ${attempts} recorded detrimental spell/DoT attempts (${rate})`
    : `${resists} of ${attempts} attempts (${rate})`
}

function processProcAnalytics(selected: SegmentView): EvidenceRecord[] {
  const lanes: ProcLaneView[] = selected.procs?.lanes ?? []
  if (!lanes.length) return selected.procs?.strikes?.map(l => record(l.name,
    `${l.count} recorded landings; no engine rate; direct damage attribution unavailable`,
    `combat:proc:legacy:${identity(l.name)}`)) ?? []
  return lanes.map(l => {
    const rate = l.rate.ppmWall !== undefined ? `; ${number(l.rate.ppmWall)} procs/minute (${l.rate.count} landings, ${l.rate.swings} swings)` : '; no engine rate available'
    const damage = l.directDamage ? `; ${number(l.directDamage)} directly attributed damage, already included in personal damage` : '; damage attribution unavailable'
    return record(l.name, `${l.name}: ${l.count} recorded landings${rate}${damage}${l.ambiguous ? '; ambiguous proc label' : ''}`,
      `combat:proc:${l.origin}:${identity(l.name)}`)
  })
}

function buildEmptyRecord(): EvidenceRecord {
  return record('Resist/Proc Analytics', 'No resist or proc data for current fight', 'resist-procs:empty')
}

function validateResistCharacter(sources: ResistProcsSources, gaps: string[]): boolean {
  const character = sources.getActiveCharacter()
  if (!character) { gaps.push('No active character'); return false }
  if (!character.name?.trim() || !character.server?.trim()) { gaps.push('Active character missing name or server'); return false }
  return true
}

export async function produceResistProcsEvidence(
  sources: ResistProcsSources,
  options: EvidenceOptions = {}
): Promise<EvidenceBatch> {
  const { signal } = options
  const records: EvidenceRecord[] = []
  const gaps: string[] = []
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  if (!validateResistCharacter(sources, gaps)) return { records, gaps }
  const snap = await sources.serveCombat()
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  if (snap.hydrating) return { records: [], gaps: ['Combat fold is still hydrating; no settled evidence.'] }
  const state = snap
  if (snap.engineFault) return { records: [], gaps: ['Combat evidence unavailable: engine fault.'] }
  if (!state) {
    gaps.push('Combat module snapshot unavailable')
    return { records, gaps }
  }

  const selected = state.selected
  if (!selected) {
    records.push(buildEmptyRecord())
    return { records, gaps }
  }

  records.push(...outgoingResistance(selected))
  records.push(...processProcAnalytics(selected))
  gaps.push('Incoming resist evidence is unavailable in this contract.')

  if (records.length === 0) {
    records.push(buildEmptyRecord())
  }

  return { records, gaps }
}