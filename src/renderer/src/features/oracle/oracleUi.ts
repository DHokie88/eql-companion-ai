import type { OracleScope } from '@shared/oracle'

/**
 * Human labels for each reference scope, and the date formatter for a citation. Shared by the
 * one-shot question box, the chat scope picker and the citation list so all three name a source
 * identically. Lives apart from AskOracle.tsx so the chat parts can import it without a cycle.
 */
export const scopeLabels: Record<OracleScope, string> = {
  all: 'All EQL references',
  discord: 'Discord',
  items: 'Items',
  spells: 'Spells',
  quests: 'Quests',
  mobs: 'Mobs',
  classes: 'Classes',
  help: 'EQ Oracle help'
}

export function sourceDate(date: string | null): string {
  return date ? date.slice(0, 10) : 'Date unavailable'
}
