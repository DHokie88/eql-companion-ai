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
  help: 'EQ Oracle help',
  character: 'My character', history: 'Log history', client: 'Client data', web: 'Web research', notes: 'Saved notes and reports'
}

/**
 * Compact CLOSED-state labels for the sidebar's "who to ask" picker: the narrow row beside the
 * New chat button cannot fit "All EQL references" (it truncated to "EQL refer..." in the 127px
 * slot), so the default scope shows "ALL" in the pill while the menu keeps the full scopeLabels -
 * the owner's naming (2026-12-17: "name the top/default 'ALL' for base display purpose then it can
 * say 'All EQL references' in the drop down").
 */
export const scopeShortLabels: Record<OracleScope, string> = {
  all: 'ALL',
  discord: 'Discord',
  items: 'Items',
  spells: 'Spells',
  quests: 'Quests',
  mobs: 'Mobs',
  classes: 'Classes',
  help: 'Help',
  character: 'Character', history: 'History', client: 'Client', web: 'Web', notes: 'Notes'
}

export function sourceDate(date: string | null): string {
  return date ? date.slice(0, 10) : 'Date unavailable'
}

/**
 * The faint Chromium scrollbar treatment: a 12px column, a transparent track, and a near-invisible
 * gold-tinted thumb that brightens on hover. The owner, 2026-12-17, holding the Hermes app next to
 * EQO: its conversation scrollbar is "almost invisible and out of the way" while EQO's solid gray
 * pill competed with the tracker rail for the owner's eye. The conversation thread rail and the
 * message list get this treatment, in the owner's color scheme. Verdict after the edge round:
 * "the scroll bar fade - bold on hover is perfect - it needs to be a little wider like yours is
 * though" - hence 12px, the house SCROLLBAR_SIZE, up from the first 8px attempt. Spread into any
 * scroll container's sx.
 */
export const faintScrollbarSx: CSSObject = {
  '&::-webkit-scrollbar': { width: 12 },
  '&::-webkit-scrollbar-track': { background: 'transparent' },
  '&::-webkit-scrollbar-thumb': {
    backgroundColor: (theme: Theme) => alpha(theme.palette.primary.main, 0.18),
    borderRadius: 6,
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

/**
 * The per-answer action bar (owner, 2026-12-17 - "after each answer you have this - I want a
 * similar bar with similar options"): quiet icon buttons in the reference app's idiom - faint at
 * rest, gold on hover.
 */
export const footerIconSx: CSSObject = {
  color: 'text.secondary',
  p: 0.5,
  '&:hover': { color: 'primary.main', bgcolor: 'action.hover' }
}

/** The action bar's timestamp - "4:39 PM", the reference app's own format. */
export function messageTime(createdAt: number): string {
  return new Date(createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

/** The answer as speech: markdown stripped to what a voice should actually say. */
export function speakableText(text: string): string {
  return text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#*_`~>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * The oracle pane's ONE content geometry (owner, 2026-12-17 - "See how your scroll bar is on the
 * OUTSIDE of the ticker near window edge? See how the ticker is out there as well?"): the title,
 * the message column and the composer all ride this centered box so every text edge lines up, and
 * the bars (tracker, scrollbar) live OUTSIDE it at the window edge. The 40px side padding keeps
 * text clear of the edge bars when the window is too narrow for dead space.
 */
export const contentColumnSx: CSSObject = {
  width: '100%',
  maxWidth: 1200,
  mx: 'auto',
  // MUI Stack resets children's margins, which kills mx:auto for FLEX-ITEM children - measured on
  // the owner's machine (2026-12-17): the composer sat 17px off the pane's left with 156px of dead
  // space on the right while the block-context message column centered fine. alignSelf centers
  // flex items deterministically and is ignored harmlessly in block contexts.
  alignSelf: 'center',
  pl: '40px',
  pr: '40px'
}

/** The text column's exact box - for elements whose BORDER must align with the text edges (the
 *  composer Paper): the column minus its side padding on both sides (1200 - 2x40). */
export const contentEdgeColumnSx: CSSObject = {
  width: '100%',
  maxWidth: 1120,
  mx: 'auto',
  alignSelf: 'center'
}
