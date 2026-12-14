import { equipSlotOf, type PlanSlotId } from '../planner/types'
import { isTwoHander, type BuildSet } from './optimizer'
import type { GearRow } from '../planner/gear'

function fits(row: GearRow, cell: PlanSlotId): boolean {
  const slot = equipSlotOf(cell)
  return slot === null ? row.slots.length > 0 : row.slots.includes(slot)
}

/** A swap cannot silently discard a third item in the off hand. */
export function canExchange(set: BuildSet, a: PlanSlotId, b: PlanSlotId): boolean {
  const left = set.get(a), right = set.get(b)
  if (!left || !right || a === b || !fits(left, b) || !fits(right, a)) return false
  const after = (slot: PlanSlotId): GearRow | null | undefined => {
    if (slot === a) return right
    if (slot === b) return left
    return set.get(slot)
  }
  const main = after('PRIMARY')
  return !(main && isTwoHander(main) && after('SECONDARY'))
}

export function combatSkillPoints(flags: readonly string[]): number {
  let points = 0
  for (const flag of flags) {
    const match = /^Skill Mod:? (?:Offense|Block|Channeling):? \+?(\d+)%/i.exec(flag)
    if (match) points += Number(match[1])
  }
  return points
}
