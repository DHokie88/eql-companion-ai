import { ERA_LABEL, ERA_ORDER, type Era } from './planner/era'

export const CURRENT_SPELL_EXPANSION: Era = 'kunark'
export const SPELL_EXPANSION_OPTIONS = ['current', 'classic', 'kunark', 'velious', 'luclin', 'all'] as const
export type SpellExpansionFilter = (typeof SPELL_EXPANSION_OPTIONS)[number]

export const SPELL_EXPANSION_LABELS: Record<SpellExpansionFilter, string> = {
  current: `Current (${ERA_ORDER.slice(0, ERA_ORDER.indexOf(CURRENT_SPELL_EXPANSION) + 1).map((era) => ERA_LABEL[era]).join(' + ')})`,
  classic: 'Classic only',
  kunark: 'Through Kunark',
  velious: 'Through Velious',
  luclin: 'Through Luclin',
  all: 'All client spells'
}

export function spellExpansionCutoff(filter: SpellExpansionFilter | undefined): number | null {
  if (filter === undefined || filter === 'all') return null
  return ERA_ORDER.indexOf(filter === 'current' ? CURRENT_SPELL_EXPANSION : filter)
}
