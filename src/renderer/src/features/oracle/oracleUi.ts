import { alpha, type CSSObject, type Theme } from '@mui/material/styles'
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

/**
 * The faint Chromium scrollbar treatment: an 8px column, a transparent track, and a near-invisible
 * gold-tinted thumb that brightens on hover. The owner, 2026-12-17, holding the Hermes app next to
 * EQO: its conversation scrollbar is "almost invisible and out of the way" while EQO's solid gray
 * pill competed with the tracker rail for the owner's eye. The conversation thread rail gets this
 * treatment, in the owner's color scheme. (The MESSAGE list hides its scrollbar outright - the
 * thread tracker is its scroll UI - so text and composer share one right edge.) Spread into any
 * scroll container's sx.
 */
export const faintScrollbarSx: CSSObject = {
  '&::-webkit-scrollbar': { width: 8 },
  '&::-webkit-scrollbar-track': { background: 'transparent' },
  '&::-webkit-scrollbar-thumb': {
    backgroundColor: (theme: Theme) => alpha(theme.palette.primary.main, 0.18),
    borderRadius: 4,
    '&:hover': { backgroundColor: (theme: Theme) => alpha(theme.palette.primary.main, 0.35) }
  }
}

/**
 * The quiet pill treatment for the composer's selects (owner's side-by-side review, 2026-12-17:
 * "raw bordered selects" versus the reference app's "quiet text-pills - low chrome, confident").
 * Soft rounded fill, no border, brightens on hover - a designed chip, not a widget.
 */
export const quietPillSx: CSSObject = {
  '& .MuiOutlinedInput-notchedOutline': { border: 'none' },
  '& .MuiOutlinedInput-root': {
    bgcolor: 'action.hover',
    borderRadius: '999px',
    transition: 'background-color 120ms ease',
    '&:hover': { bgcolor: 'action.selected' }
  }
}
